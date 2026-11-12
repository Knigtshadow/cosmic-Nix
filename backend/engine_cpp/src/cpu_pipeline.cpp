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

}  // namespace cosmic
