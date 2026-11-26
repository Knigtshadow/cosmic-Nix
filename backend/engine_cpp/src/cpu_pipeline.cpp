// CPU reference implementation of the Cosmic Nix frame pipeline. It is used as
// the runtime fallback when no CUDA device is available and as the oracle the
// CUDA kernels are tested against.
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <new>
#include <thread>
#include <vector>

#include "color_ops.h"
#include "pipeline.h"

namespace cosmic {

void setError(char* err, size_t errCap, const char* msg) {
  if (err == nullptr || errCap == 0) return;
  std::snprintf(err, errCap, "%s", msg);
}

namespace {

// Splits [0, rows) across hardware threads; small frames run inline.
template <typename Fn>
void parallelRows(int rows, size_t pixelCount, Fn fn) {
  unsigned threads = std::thread::hardware_concurrency();
  if (threads == 0) threads = 1;
  if (pixelCount < 65536 || threads == 1 || rows < 2) {
    fn(0, rows);
    return;
  }
  threads = std::min<unsigned>(threads, static_cast<unsigned>(rows));
  std::vector<std::thread> pool;
  pool.reserve(threads);
  const int chunk = (rows + static_cast<int>(threads) - 1) / static_cast<int>(threads);
  for (unsigned t = 0; t < threads; ++t) {
    const int begin = static_cast<int>(t) * chunk;
    const int end = std::min(rows, begin + chunk);
    if (begin >= end) break;
    pool.emplace_back([=]() { fn(begin, end); });
  }
  for (std::thread& th : pool) th.join();
}

void blurHorizontal(const uint8_t* src, float* dst, int w, int h, const float* k, int r,
                    size_t pixelCount) {
  parallelRows(h, pixelCount, [=](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      const uint8_t* row = src + static_cast<size_t>(y) * w * 4;
      float* out = dst + static_cast<size_t>(y) * w * 4;
      for (int x = 0; x < w; ++x) {
        float acc[4] = {0.0f, 0.0f, 0.0f, 0.0f};
        for (int i = -r; i <= r; ++i) {
          const int xx = std::min(std::max(x + i, 0), w - 1);
          const uint8_t* s = row + static_cast<size_t>(xx) * 4;
          const float wgt = k[i + r];
          acc[0] += s[0] * wgt;
          acc[1] += s[1] * wgt;
          acc[2] += s[2] * wgt;
          acc[3] += s[3] * wgt;
        }
        float* o = out + static_cast<size_t>(x) * 4;
        o[0] = acc[0];
        o[1] = acc[1];
        o[2] = acc[2];
        o[3] = acc[3];
      }
    }
  });
}

void blurVertical(const float* src, uint8_t* dst, int w, int h, const float* k, int r,
                  size_t pixelCount) {
  parallelRows(h, pixelCount, [=](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      uint8_t* out = dst + static_cast<size_t>(y) * w * 4;
      for (int x = 0; x < w; ++x) {
        float acc[4] = {0.0f, 0.0f, 0.0f, 0.0f};
        for (int i = -r; i <= r; ++i) {
          const int yy = std::min(std::max(y + i, 0), h - 1);
          const float* s = src + (static_cast<size_t>(yy) * w + x) * 4;
          const float wgt = k[i + r];
          acc[0] += s[0] * wgt;
          acc[1] += s[1] * wgt;
          acc[2] += s[2] * wgt;
          acc[3] += s[3] * wgt;
        }
        uint8_t* o = out + static_cast<size_t>(x) * 4;
        o[0] = static_cast<uint8_t>(std::min(255.0f, acc[0] + 0.5f));
        o[1] = static_cast<uint8_t>(std::min(255.0f, acc[1] + 0.5f));
        o[2] = static_cast<uint8_t>(std::min(255.0f, acc[2] + 0.5f));
        o[3] = static_cast<uint8_t>(std::min(255.0f, acc[3] + 0.5f));
      }
    }
  });
}

inline bool isSpatialEffectOp(EffectOpType op) {
  return op == EffectOpType::SeparableGaussianBlur ||
         op == EffectOpType::DirectionalBlur ||
         op == EffectOpType::GlowBloom;
}

void blurHorizontalFloat(const float* src, float* dst, int w, int h, const float* k, int r,
                         size_t pixelCount) {
  parallelRows(h, pixelCount, [=](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      const float* row = src + static_cast<size_t>(y) * w * 4;
      float* out = dst + static_cast<size_t>(y) * w * 4;
      for (int x = 0; x < w; ++x) {
        float acc[4] = {0.0f, 0.0f, 0.0f, 0.0f};
        for (int i = -r; i <= r; ++i) {
          const int xx = std::min(std::max(x + i, 0), w - 1);
          const float* s = row + static_cast<size_t>(xx) * 4;
          const float wgt = k[i + r];
          acc[0] += s[0] * wgt;
          acc[1] += s[1] * wgt;
          acc[2] += s[2] * wgt;
          acc[3] += s[3] * wgt;
        }
        float* o = out + static_cast<size_t>(x) * 4;
        o[0] = acc[0];
        o[1] = acc[1];
        o[2] = acc[2];
        o[3] = acc[3];
      }
    }
  });
}

void blurVerticalFloat(const float* src, float* dst, const float* alphaSrc, int w, int h,
                       const float* k, int r, bool preserveAlpha, size_t pixelCount) {
  parallelRows(h, pixelCount, [=](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      float* out = dst + static_cast<size_t>(y) * w * 4;
      const float* origRow = alphaSrc ? (alphaSrc + static_cast<size_t>(y) * w * 4) : nullptr;
      for (int x = 0; x < w; ++x) {
        float acc[4] = {0.0f, 0.0f, 0.0f, 0.0f};
        for (int i = -r; i <= r; ++i) {
          const int yy = std::min(std::max(y + i, 0), h - 1);
          const float* s = src + (static_cast<size_t>(yy) * w + x) * 4;
          const float wgt = k[i + r];
          acc[0] += s[0] * wgt;
          acc[1] += s[1] * wgt;
          acc[2] += s[2] * wgt;
          acc[3] += s[3] * wgt;
        }
        float* o = out + static_cast<size_t>(x) * 4;
        o[0] = acc[0];
        o[1] = acc[1];
        o[2] = acc[2];
        o[3] = (preserveAlpha && origRow) ? origRow[static_cast<size_t>(x) * 4 + 3] : acc[3];
      }
    }
  });
}

inline void sampleBilinearFloat(const float* src, int w, int h, float fx, float fy, float* out) {
  const float cx = clampRange(fx, 0.0f, static_cast<float>(w - 1));
  const float cy = clampRange(fy, 0.0f, static_cast<float>(h - 1));
  const int x0 = static_cast<int>(std::floor(cx));
  const int y0 = static_cast<int>(std::floor(cy));
  const int x1 = std::min(x0 + 1, w - 1);
  const int y1 = std::min(y0 + 1, h - 1);
  const float tx = cx - static_cast<float>(x0);
  const float ty = cy - static_cast<float>(y0);

  const float* p00 = src + (static_cast<size_t>(y0) * w + x0) * 4;
  const float* p10 = src + (static_cast<size_t>(y0) * w + x1) * 4;
  const float* p01 = src + (static_cast<size_t>(y1) * w + x0) * 4;
  const float* p11 = src + (static_cast<size_t>(y1) * w + x1) * 4;

  const float w00 = (1.0f - tx) * (1.0f - ty);
  const float w10 = tx * (1.0f - ty);
  const float w01 = (1.0f - tx) * ty;
  const float w11 = tx * ty;
  for (int c = 0; c < 4; ++c) {
    out[c] = p00[c] * w00 + p10[c] * w10 + p01[c] * w01 + p11[c] * w11;
  }
}

void directionalBlurFloat(const float* src, float* dst, int w, int h, float angleDeg,
                          float lengthPx, int sampleCount, size_t pixelCount) {
  const float rad = angleDeg * 0.017453292519943295f;
  const float halfLen = std::max(0.0f, lengthPx) * 0.5f;
  const float dx = std::cos(rad) * halfLen;
  const float dy = std::sin(rad) * halfLen;
  const int steps = std::max(3, std::min(65, sampleCount));
  const float invSteps = 1.0f / static_cast<float>(steps);

  parallelRows(h, pixelCount, [=](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      float* outRow = dst + static_cast<size_t>(y) * w * 4;
      for (int x = 0; x < w; ++x) {
        float acc[4] = {0.0f, 0.0f, 0.0f, 0.0f};
        for (int s = 0; s < steps; ++s) {
          const float t = (static_cast<float>(s) / static_cast<float>(steps - 1)) * 2.0f - 1.0f;
          float sample[4];
          sampleBilinearFloat(src, w, h, static_cast<float>(x) + dx * t,
                              static_cast<float>(y) + dy * t, sample);
          acc[0] += sample[0];
          acc[1] += sample[1];
          acc[2] += sample[2];
          acc[3] += sample[3];
        }
        float* o = outRow + static_cast<size_t>(x) * 4;
        o[0] = acc[0] * invSteps;
        o[1] = acc[1] * invSteps;
        o[2] = acc[2] * invSteps;
        o[3] = acc[3] * invSteps;
      }
    }
  });
}

void applyPixelOpsSpanRGBA32F(float* buf, int w, int h, int frameNumber,
                              const EffectNodeCmd* nodes, size_t startIdx, size_t endIdx,
                              size_t pixelCount) {
  parallelRows(h, pixelCount, [=](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      float* row = buf + static_cast<size_t>(y) * w * 4;
      for (int x = 0; x < w; ++x) {
        float* px = row + static_cast<size_t>(x) * 4;
        float r = px[0], g = px[1], b = px[2], a = px[3];
        for (size_t i = startIdx; i < endIdx; ++i) {
          const EffectNodeCmd& cmd = nodes[i];
          if ((cmd.flags & kEffectFlagEnabled) == 0u) continue;
          switch (cmd.op) {
            case EffectOpType::ExposureContrastSat:
              applyExposureContrastSatFloat(r, g, b, a, cmd);
              break;
            case EffectOpType::ColorMatrix3x3:
              applyColorMatrix3x3Float(r, g, b, cmd.params);
              break;
            case EffectOpType::Lut3DTetrahedral:
              applyLut3DTetrahedralFloat(r, g, b, cmd);
              break;
            case EffectOpType::ChromaKeyDespill:
              applyChromaKeyDespillFloat(r, g, b, a, cmd);
              break;
            case EffectOpType::VignetteGrain:
              applyVignetteGrainFloat(r, g, b, a, x, y, w, h, frameNumber, cmd);
              break;
            case EffectOpType::ToneMapACES:
              applyToneMapACESFloat(r, g, b, cmd.params[0]);
              break;
            default:
              break;
          }
        }
        px[0] = r;
        px[1] = g;
        px[2] = b;
        px[3] = a;
      }
    }
  });
}

}  // namespace

bool cpuProcessFrame(uint8_t* rgba, const FrameParams& p, char* err, size_t errCap) {
  if (rgba == nullptr || p.width <= 0 || p.height <= 0 || p.width > kMaxDimension ||
      p.height > kMaxDimension) {
    setError(err, errCap, "cpuProcessFrame: invalid frame geometry");
    return false;
  }
  const size_t pixelCount = static_cast<size_t>(p.width) * static_cast<size_t>(p.height);

  float kernel[kMaxBlurTaps];
  const int radius = buildGaussianKernel(p.blurSigma, kernel);
  if (radius > 0) {
    std::vector<float> scratch;
    try {
      scratch.resize(pixelCount * 4);
    } catch (const std::bad_alloc&) {
      setError(err, errCap, "cpuProcessFrame: out of memory allocating blur scratch buffer");
      return false;
    }
    blurHorizontal(rgba, scratch.data(), p.width, p.height, kernel, radius, pixelCount);
    blurVertical(scratch.data(), rgba, p.width, p.height, kernel, radius, pixelCount);
  }

  if (!isGradeIdentity(p)) {
    const float expGain = std::exp2(p.exposure);
    const float invGamma = 1.0f / std::max(p.gamma, 0.01f);
    const int w = p.width;
    parallelRows(p.height, pixelCount, [=, &p](int y0, int y1) {
      for (int y = y0; y < y1; ++y) {
        uint8_t* row = rgba + static_cast<size_t>(y) * w * 4;
        for (int x = 0; x < w; ++x) gradeRgba(row + static_cast<size_t>(x) * 4, x, y, p, expGain, invGamma);
      }
    });
  }
  return true;
}

bool cpuProcessEffectGraphRGBA32F(float* rgba32f, int32_t width, int32_t height,
                                  int32_t frameNumber, const EffectNodeCmd* nodes,
                                  size_t nodeCount, char* err, size_t errCap) {
  if (rgba32f == nullptr || width <= 0 || height <= 0 || width > kMaxDimension ||
      height > kMaxDimension) {
    setError(err, errCap, "cpuProcessEffectGraphRGBA32F: invalid frame geometry");
    return false;
  }
  if (nodeCount == 0 || nodes == nullptr) return true;

  const size_t pixelCount = static_cast<size_t>(width) * static_cast<size_t>(height);
  std::vector<float> scratch;
  std::vector<float> aux;

  auto ensureScratch = [&](std::vector<float>& vec) -> bool {
    if (vec.size() == pixelCount * 4) return true;
    try {
      vec.resize(pixelCount * 4);
      return true;
    } catch (const std::bad_alloc&) {
      setError(err, errCap, "cpuProcessEffectGraphRGBA32F: out of memory allocating buffer");
      return false;
    }
  };

  size_t i = 0;
  while (i < nodeCount) {
    const EffectNodeCmd& cmd = nodes[i];
    if ((cmd.flags & kEffectFlagEnabled) == 0u) {
      ++i;
      continue;
    }

    if (!isSpatialEffectOp(cmd.op)) {
      size_t spanEnd = i + 1;
      while (spanEnd < nodeCount) {
        if ((nodes[spanEnd].flags & kEffectFlagEnabled) != 0u &&
            isSpatialEffectOp(nodes[spanEnd].op)) {
          break;
        }
        ++spanEnd;
      }
      applyPixelOpsSpanRGBA32F(rgba32f, width, height, frameNumber, nodes, i, spanEnd,
                               pixelCount);
      i = spanEnd;
      continue;
    }

    if (cmd.op == EffectOpType::SeparableGaussianBlur) {
      const float sigmaX = cmd.params[0];
      const float sigmaY = cmd.params[1] > 0.0f ? cmd.params[1] : sigmaX;
      const bool preserveAlpha = cmd.params[2] >= 0.5f;
      float kx[kMaxBlurTaps], ky[kMaxBlurTaps];
      const int rx = buildGaussianKernel(sigmaX, kx);
      const int ry = buildGaussianKernel(sigmaY, ky);
      if (rx > 0 || ry > 0) {
        if (!ensureScratch(scratch)) return false;
        if (rx > 0 && ry > 0) {
          if (preserveAlpha && !ensureScratch(aux)) return false;
          if (preserveAlpha) {
            std::memcpy(aux.data(), rgba32f, pixelCount * 4 * sizeof(float));
          }
          blurHorizontalFloat(rgba32f, scratch.data(), width, height, kx, rx, pixelCount);
          blurVerticalFloat(scratch.data(), rgba32f, preserveAlpha ? aux.data() : nullptr,
                            width, height, ky, ry, preserveAlpha, pixelCount);
        } else if (rx > 0) {
          blurHorizontalFloat(rgba32f, scratch.data(), width, height, kx, rx, pixelCount);
          if (preserveAlpha) {
            parallelRows(height, pixelCount, [&](int y0, int y1) {
              for (int y = y0; y < y1; ++y) {
                float* dstRow = rgba32f + static_cast<size_t>(y) * width * 4;
                const float* srcRow = scratch.data() + static_cast<size_t>(y) * width * 4;
                for (int x = 0; x < width; ++x) {
                  dstRow[x * 4 + 0] = srcRow[x * 4 + 0];
                  dstRow[x * 4 + 1] = srcRow[x * 4 + 1];
                  dstRow[x * 4 + 2] = srcRow[x * 4 + 2];
                }
              }
            });
          } else {
            std::memcpy(rgba32f, scratch.data(), pixelCount * 4 * sizeof(float));
          }
        } else {
          std::memcpy(scratch.data(), rgba32f, pixelCount * 4 * sizeof(float));
          blurVerticalFloat(scratch.data(), rgba32f, preserveAlpha ? scratch.data() : nullptr,
                            width, height, ky, ry, preserveAlpha, pixelCount);
        }
      }
    } else if (cmd.op == EffectOpType::DirectionalBlur) {
      const float angleDeg = cmd.params[0];
      const float lengthPx = cmd.params[1];
      const int samples = cmd.params[2] >= 3.0f ? static_cast<int>(cmd.params[2]) : 15;
      if (lengthPx > 0.25f) {
        if (!ensureScratch(scratch)) return false;
        std::memcpy(scratch.data(), rgba32f, pixelCount * 4 * sizeof(float));
        directionalBlurFloat(scratch.data(), rgba32f, width, height, angleDeg, lengthPx,
                             samples, pixelCount);
      }
    } else if (cmd.op == EffectOpType::GlowBloom) {
      const float threshold = cmd.params[0];
      const float sigma = cmd.params[1] > 0.05f ? cmd.params[1] : 6.0f;
      const float intensity = std::max(0.0f, cmd.params[2]);
      float kernel[kMaxBlurTaps];
      const int radius = buildGaussianKernel(sigma, kernel);
      if (intensity > 0.0f && radius > 0) {
        if (!ensureScratch(scratch) || !ensureScratch(aux)) return false;
        // Extract bright highlights into aux
        parallelRows(height, pixelCount, [&](int y0, int y1) {
          for (int y = y0; y < y1; ++y) {
            const float* srcRow = rgba32f + static_cast<size_t>(y) * width * 4;
            float* extRow = aux.data() + static_cast<size_t>(y) * width * 4;
            for (int x = 0; x < width; ++x) {
              const float r = srcRow[x * 4 + 0];
              const float g = srcRow[x * 4 + 1];
              const float b = srcRow[x * 4 + 2];
              const float luma = 0.2126f * r + 0.7152f * g + 0.0722f * b;
              const float scale = luma > threshold ? (luma - threshold) / std::max(luma, 1e-5f) : 0.0f;
              extRow[x * 4 + 0] = r * scale;
              extRow[x * 4 + 1] = g * scale;
              extRow[x * 4 + 2] = b * scale;
              extRow[x * 4 + 3] = 0.0f;
            }
          }
        });
        blurHorizontalFloat(aux.data(), scratch.data(), width, height, kernel, radius, pixelCount);
        blurVerticalFloat(scratch.data(), aux.data(), nullptr, width, height, kernel, radius,
                          false, pixelCount);
        // Additive composite back onto rgba32f
        parallelRows(height, pixelCount, [&](int y0, int y1) {
          for (int y = y0; y < y1; ++y) {
            float* dstRow = rgba32f + static_cast<size_t>(y) * width * 4;
            const float* glowRow = aux.data() + static_cast<size_t>(y) * width * 4;
            for (int x = 0; x < width; ++x) {
              dstRow[x * 4 + 0] += glowRow[x * 4 + 0] * intensity;
              dstRow[x * 4 + 1] += glowRow[x * 4 + 1] * intensity;
              dstRow[x * 4 + 2] += glowRow[x * 4 + 2] * intensity;
            }
          }
        });
      }
    }
    ++i;
  }

  return true;
}

bool cpuProcessEffectGraphRGBA8(uint8_t* rgba8, int32_t width, int32_t height,
                                int32_t frameNumber, const EffectNodeCmd* nodes,
                                size_t nodeCount, char* err, size_t errCap) {
  if (rgba8 == nullptr || width <= 0 || height <= 0 || width > kMaxDimension ||
      height > kMaxDimension) {
    setError(err, errCap, "cpuProcessEffectGraphRGBA8: invalid frame geometry");
    return false;
  }
  if (nodeCount == 0 || nodes == nullptr) return true;

  const size_t pixelCount = static_cast<size_t>(width) * static_cast<size_t>(height);
  std::vector<float> linear;
  try {
    linear.resize(pixelCount * 4);
  } catch (const std::bad_alloc&) {
    setError(err, errCap, "cpuProcessEffectGraphRGBA8: out of memory");
    return false;
  }

  parallelRows(height, pixelCount, [&](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      const uint8_t* srcRow = rgba8 + static_cast<size_t>(y) * width * 4;
      float* dstRow = linear.data() + static_cast<size_t>(y) * width * 4;
      for (int x = 0; x < width; ++x) {
        const uint8_t* s = srcRow + static_cast<size_t>(x) * 4;
        float* d = dstRow + static_cast<size_t>(x) * 4;
        d[0] = srgbToLinear(static_cast<float>(s[0]) * (1.0f / 255.0f));
        d[1] = srgbToLinear(static_cast<float>(s[1]) * (1.0f / 255.0f));
        d[2] = srgbToLinear(static_cast<float>(s[2]) * (1.0f / 255.0f));
        d[3] = static_cast<float>(s[3]) * (1.0f / 255.0f);
      }
    }
  });

  if (!cpuProcessEffectGraphRGBA32F(linear.data(), width, height, frameNumber, nodes,
                                    nodeCount, err, errCap)) {
    return false;
  }

  parallelRows(height, pixelCount, [&](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      const float* srcRow = linear.data() + static_cast<size_t>(y) * width * 4;
      uint8_t* dstRow = rgba8 + static_cast<size_t>(y) * width * 4;
      for (int x = 0; x < width; ++x) {
        const float* s = srcRow + static_cast<size_t>(x) * 4;
        uint8_t* d = dstRow + static_cast<size_t>(x) * 4;
        d[0] = toByte(linearToSrgb(clamp01(s[0])));
        d[1] = toByte(linearToSrgb(clamp01(s[1])));
        d[2] = toByte(linearToSrgb(clamp01(s[2])));
        d[3] = toByte(s[3]);
      }
    }
  });

  return true;
}

bool cpuComputeVideoScopes(const uint8_t* rgba8, const float* rgba32f, int32_t width,
                           int32_t height, int32_t bins, uint32_t* outWaveform,
                           uint32_t* outParadeRgb, uint32_t* outVectorscope) {
  if ((rgba8 == nullptr && rgba32f == nullptr) || width <= 0 || height <= 0 ||
      bins < 8 || bins > 256) {
    return false;
  }

  const size_t planeSize = static_cast<size_t>(bins) * static_cast<size_t>(bins);
  if (outWaveform) std::memset(outWaveform, 0, planeSize * sizeof(uint32_t));
  if (outParadeRgb) std::memset(outParadeRgb, 0, planeSize * 3u * sizeof(uint32_t));
  if (outVectorscope) std::memset(outVectorscope, 0, planeSize * sizeof(uint32_t));

  const float fBinsMinus1 = static_cast<float>(bins - 1);
  auto quantBin = [&](float v) -> int {
    const int b = static_cast<int>(clamp01(v) * fBinsMinus1 + 0.5f);
    return std::min(std::max(b, 0), bins - 1);
  };

  for (int y = 0; y < height; ++y) {
    for (int x = 0; x < width; ++x) {
      const size_t idx = (static_cast<size_t>(y) * width + x) * 4u;
      float r, g, b;
      if (rgba32f != nullptr) {
        r = linearToSrgb(clamp01(rgba32f[idx + 0]));
        g = linearToSrgb(clamp01(rgba32f[idx + 1]));
        b = linearToSrgb(clamp01(rgba32f[idx + 2]));
      } else {
        r = static_cast<float>(rgba8[idx + 0]) * (1.0f / 255.0f);
        g = static_cast<float>(rgba8[idx + 1]) * (1.0f / 255.0f);
        b = static_cast<float>(rgba8[idx + 2]) * (1.0f / 255.0f);
      }

      const int xBin = std::min((x * bins) / width, bins - 1);
      const float luma = 0.2126f * r + 0.7152f * g + 0.0722f * b;

      if (outWaveform) {
        const int yBin = quantBin(luma);
        ++outWaveform[static_cast<size_t>(yBin) * bins + xBin];
      }
      if (outParadeRgb) {
        const int rBin = quantBin(r);
        const int gBin = quantBin(g);
        const int bBin = quantBin(b);
        ++outParadeRgb[0 * planeSize + static_cast<size_t>(rBin) * bins + xBin];
        ++outParadeRgb[1 * planeSize + static_cast<size_t>(gBin) * bins + xBin];
        ++outParadeRgb[2 * planeSize + static_cast<size_t>(bBin) * bins + xBin];
      }
      if (outVectorscope) {
        const float cb = (b - luma) / 1.8556f + 0.5f;
        const float cr = (r - luma) / 1.5748f + 0.5f;
        const int uBin = quantBin(cb);
        const int vBin = quantBin(cr);
        ++outVectorscope[static_cast<size_t>(vBin) * bins + uBin];
      }
    }
  }
  return true;
}

namespace {

inline float applyBlendChannel(float b, float s, BlendMode mode) {
  switch (mode) {
    case BlendMode::Multiply:
      return b * s;
    case BlendMode::Screen:
      return 1.0f - (1.0f - b) * (1.0f - s);
    case BlendMode::Add:
      return std::min(1.0f, b + s);
    case BlendMode::Overlay:
      return b < 0.5f ? (2.0f * b * s) : (1.0f - 2.0f * (1.0f - b) * (1.0f - s));
    case BlendMode::Normal:
    default:
      return s;
  }
}

}  // namespace

bool cpuCompositeLayersRGBA8(uint8_t* dstRgba8, int32_t width, int32_t height,
                             const CompositeLayerCmd* layers, size_t layerCount,
                             char* err, size_t errCap) {
  if (dstRgba8 == nullptr || width <= 0 || height <= 0 ||
      width > kMaxDimension || height > kMaxDimension) {
    setError(err, errCap, "invalid destination buffer or dimensions");
    return false;
  }
  const size_t pixelCount = static_cast<size_t>(width) * static_cast<size_t>(height);
  if (layerCount == 0 || layers == nullptr) {
    return true;
  }

  parallelRows(height, pixelCount, [&](int y0, int y1) {
    for (int y = y0; y < y1; ++y) {
      const size_t rowStart = static_cast<size_t>(y) * static_cast<size_t>(width) * 4u;
      const size_t rowEnd = rowStart + static_cast<size_t>(width) * 4u;
      for (size_t li = 0; li < layerCount; ++li) {
        const CompositeLayerCmd& layer = layers[li];
        if (layer.rgba8 == nullptr || layer.opacity <= 0.0f) continue;
        const float layerOp = std::max(0.0f, std::min(1.0f, layer.opacity));
        const uint8_t* src = layer.rgba8;
        const BlendMode mode = layer.blendMode;

        for (size_t idx = rowStart; idx < rowEnd; idx += 4u) {
          const float sa = (src[idx + 3] / 255.0f) * layerOp;
          if (sa <= 0.0f) continue;

          const float sr = src[idx] / 255.0f;
          const float sg = src[idx + 1] / 255.0f;
          const float sb = src[idx + 2] / 255.0f;

          const float da = dstRgba8[idx + 3] / 255.0f;
          const float dr = dstRgba8[idx] / 255.0f;
          const float dg = dstRgba8[idx + 1] / 255.0f;
          const float db = dstRgba8[idx + 2] / 255.0f;

          const float br = applyBlendChannel(dr, sr, mode);
          const float bg = applyBlendChannel(dg, sg, mode);
          const float bb = applyBlendChannel(db, sb, mode);

          const float outA = sa + da * (1.0f - sa);
          if (outA <= 1e-6f) {
            dstRgba8[idx] = 0;
            dstRgba8[idx + 1] = 0;
            dstRgba8[idx + 2] = 0;
            dstRgba8[idx + 3] = 0;
            continue;
          }

          // Porter-Duff Over in straight alpha with blended RGB over destination
          const float outR = da > 0.0f ? (br * sa + dr * da * (1.0f - sa)) / outA : br;
          const float outG = da > 0.0f ? (bg * sa + dg * da * (1.0f - sa)) / outA : bg;
          const float outB = da > 0.0f ? (bb * sa + db * da * (1.0f - sa)) / outA : bb;

          dstRgba8[idx] = static_cast<uint8_t>(std::max(0.0f, std::min(1.0f, outR)) * 255.0f + 0.5f);
          dstRgba8[idx + 1] = static_cast<uint8_t>(std::max(0.0f, std::min(1.0f, outG)) * 255.0f + 0.5f);
          dstRgba8[idx + 2] = static_cast<uint8_t>(std::max(0.0f, std::min(1.0f, outB)) * 255.0f + 0.5f);
          dstRgba8[idx + 3] = static_cast<uint8_t>(std::max(0.0f, std::min(1.0f, outA)) * 255.0f + 0.5f);
        }
      }
    }
  });
  return true;
}

}  // namespace cosmic
