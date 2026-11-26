// Per-pixel colour and linear-light VFX maths shared verbatim by the CPU
// reference path and CUDA kernels, so both backends produce matching output.
#pragma once

#include <cmath>
#include <cstdint>

#include "pipeline.h"

#if defined(__CUDACC__)
#define COSMIC_HD __host__ __device__ __forceinline__
#else
#define COSMIC_HD inline
#endif

namespace cosmic {

COSMIC_HD float clamp01(float v) { return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v); }

COSMIC_HD float clampRange(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

COSMIC_HD float srgbToLinear(float c) {
  if (c <= 0.0f) return 0.0f;
  return c <= 0.04045f ? c * (1.0f / 12.92f)
                       : powf((c + 0.055f) * (1.0f / 1.055f), 2.4f);
}

COSMIC_HD float linearToSrgb(float c) {
  if (c <= 0.0f) return 0.0f;
  return c <= 0.0031308f ? c * 12.92f : 1.055f * powf(c, 1.0f / 2.4f) - 0.055f;
}

COSMIC_HD float smoothstep01(float edge0, float edge1, float x) {
  const float span = edge1 - edge0;
  if (fabsf(span) < 1e-6f) return x >= edge1 ? 1.0f : 0.0f;
  const float t = clamp01((x - edge0) / span);
  return t * t * (3.0f - 2.0f * t);
}

COSMIC_HD uint32_t hash32(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7FEB352Du;
  x ^= x >> 15;
  x *= 0x846CA68Bu;
  x ^= x >> 16;
  return x;
}

// Deterministic noise in [-1, 1) keyed on pixel position, frame and seed.
COSMIC_HD float pixelNoise(uint32_t x, uint32_t y, uint32_t frame, uint32_t seed) {
  const uint32_t h = hash32((x * 0x1B873593u) ^ hash32(y + 0x9E3779B9u) ^
                            hash32(frame * 0x85EBCA6Bu + seed));
  return static_cast<float>(h >> 8) * (1.0f / 8388608.0f) - 1.0f;
}

COSMIC_HD uint8_t toByte(float v) {
  return static_cast<uint8_t>(clamp01(v) * 255.0f + 0.5f);
}

// Legacy RGBA8 single-pass grade preserved for strict 100% API compatibility.
COSMIC_HD void gradeRgba(uint8_t* px, int x, int y, const FrameParams& p, float expGain,
                         float invGamma) {
  float r = static_cast<float>(px[0]) * (1.0f / 255.0f);
  float g = static_cast<float>(px[1]) * (1.0f / 255.0f);
  float b = static_cast<float>(px[2]) * (1.0f / 255.0f);

  if (p.exposure != 0.0f) {
    r = linearToSrgb(clamp01(srgbToLinear(r) * expGain));
    g = linearToSrgb(clamp01(srgbToLinear(g) * expGain));
    b = linearToSrgb(clamp01(srgbToLinear(b) * expGain));
  }

  r = (r + p.brightness - 0.5f) * p.contrast + 0.5f;
  g = (g + p.brightness - 0.5f) * p.contrast + 0.5f;
  b = (b + p.brightness - 0.5f) * p.contrast + 0.5f;

  const float luma = 0.2126f * r + 0.7152f * g + 0.0722f * b;
  r = luma + (r - luma) * p.saturation;
  g = luma + (g - luma) * p.saturation;
  b = luma + (b - luma) * p.saturation;

  r = clamp01(r);
  g = clamp01(g);
  b = clamp01(b);

  if (p.gamma != 1.0f) {
    r = powf(r, invGamma);
    g = powf(g, invGamma);
    b = powf(b, invGamma);
  }

  if (p.vignette > 0.0f) {
    const float nx = ((static_cast<float>(x) + 0.5f) / static_cast<float>(p.width)) * 2.0f - 1.0f;
    const float ny = ((static_cast<float>(y) + 0.5f) / static_cast<float>(p.height)) * 2.0f - 1.0f;
    const float dist = sqrtf((nx * nx + ny * ny) * 0.5f);
    const float v = 1.0f - p.vignette * smoothstep01(0.3f, 1.0f, dist);
    r *= v;
    g *= v;
    b *= v;
  }

  if (p.grain > 0.0f) {
    const float n = pixelNoise(static_cast<uint32_t>(x), static_cast<uint32_t>(y),
                               static_cast<uint32_t>(p.frameNumber), p.seed) *
                    p.grain * 0.1f;
    r += n;
    g += n;
    b += n;
  }

  px[0] = toByte(r);
  px[1] = toByte(g);
  px[2] = toByte(b);
  if (p.opacity != 1.0f) px[3] = toByte(static_cast<float>(px[3]) * (1.0f / 255.0f) * p.opacity);
}

// ---------------------------------------------------------------------------
// Linear-Light RGBA32F Effect Graph Ops (Clean-Room Mathematical Parity)
// ---------------------------------------------------------------------------

// params[0]=exposureEV, [1]=brightness, [2]=contrast, [3]=saturation, [4]=gamma,
// params[5]=temperature(-1..1), [6]=tint(-1..1), [7]=highlights(-1..1),
// params[8]=shadows(-1..1), [9]=opacity(0..1)
COSMIC_HD void applyExposureContrastSatFloat(float& r, float& g, float& b, float& a,
                                             const EffectNodeCmd& cmd) {
  const float exposureEv = cmd.params[0];
  const float brightness = cmd.params[1];
  const float contrast = cmd.params[2];
  const float saturation = cmd.params[3];
  const float gamma = cmd.params[4] > 0.01f ? cmd.params[4] : 1.0f;
  const float temp = cmd.params[5];
  const float tint = cmd.params[6];
  const float highlights = cmd.params[7];
  const float shadows = cmd.params[8];
  const float opacity = cmd.params[9];

  if (exposureEv != 0.0f) {
    const float gain = exp2f(exposureEv);
    r *= gain;
    g *= gain;
    b *= gain;
  }

  // White balance chromatic scaling in linear space
  if (temp != 0.0f || tint != 0.0f) {
    const float rGain = 1.0f + temp * 0.25f + tint * 0.10f;
    const float gGain = 1.0f - tint * 0.20f;
    const float bGain = 1.0f - temp * 0.25f + tint * 0.10f;
    r *= rGain;
    g *= gGain;
    b *= bGain;
  }

  // Highlights / shadows tone lift & compression (smooth luma-weighted gain)
  if (highlights != 0.0f || shadows != 0.0f) {
    const float l = clamp01(0.2126f * r + 0.7152f * g + 0.0722f * b);
    const float shadowMask = (1.0f - l) * (1.0f - l);
    const float highMask = l * l;
    const float lift = 1.0f + shadows * 0.5f * shadowMask + highlights * 0.5f * highMask;
    r *= lift;
    g *= lift;
    b *= lift;
  }

  // Contrast & brightness around linear 0.18 mid-grey (or clamped positive before gamma)
  r = (r + brightness - 0.18f) * contrast + 0.18f;
  g = (g + brightness - 0.18f) * contrast + 0.18f;
  b = (b + brightness - 0.18f) * contrast + 0.18f;

  // Saturation relative to Rec.709 luminance
  if (saturation != 1.0f) {
    const float luma = 0.2126f * r + 0.7152f * g + 0.0722f * b;
    r = luma + (r - luma) * saturation;
    g = luma + (g - luma) * saturation;
    b = luma + (b - luma) * saturation;
  }

  if (gamma != 1.0f) {
    const float invGamma = 1.0f / gamma;
    r = r > 0.0f ? powf(r, invGamma) : 0.0f;
    g = g > 0.0f ? powf(g, invGamma) : 0.0f;
    b = b > 0.0f ? powf(b, invGamma) : 0.0f;
  }

  if ((cmd.flags & kEffectFlagClamp01) != 0u) {
    r = clamp01(r);
    g = clamp01(g);
    b = clamp01(b);
  }
  a = clamp01(a * opacity);
}

// params[0..8] = row-major 3x3 matrix
COSMIC_HD void applyColorMatrix3x3Float(float& r, float& g, float& b, const float* m) {
  const float nr = m[0] * r + m[1] * g + m[2] * b;
  const float ng = m[3] * r + m[4] * g + m[5] * b;
  const float nb = m[6] * r + m[7] * g + m[8] * b;
  r = nr;
  g = ng;
  b = nb;
}

COSMIC_HD void readLutSample(const float* lut, int N, int ix, int iy, int iz, float* out) {
  // Standard .cube order: Red varies fastest, then Green, then Blue
  const size_t idx = (static_cast<size_t>(iz) * static_cast<size_t>(N) * static_cast<size_t>(N) +
                      static_cast<size_t>(iy) * static_cast<size_t>(N) +
                      static_cast<size_t>(ix)) *
                     3u;
  out[0] = lut[idx + 0u];
  out[1] = lut[idx + 1u];
  out[2] = lut[idx + 2u];
}

// C0 continuous 6-tetrahedra barycentric 3D LUT interpolation.
// params[0]=intensity, [1..3]=domainMin RGB, [4..6]=domainMax RGB
COSMIC_HD void applyLut3DTetrahedralFloat(float& r, float& g, float& b,
                                          const EffectNodeCmd& cmd) {
  if (cmd.lutData == nullptr || cmd.lutSize < 2u ||
      cmd.lutCount < 3u * cmd.lutSize * cmd.lutSize * cmd.lutSize) {
    return;
  }
  const int N = static_cast<int>(cmd.lutSize);
  const float intensity = clamp01(cmd.params[0]);
  if (intensity <= 0.0f) return;

  const float minR = cmd.params[1], minG = cmd.params[2], minB = cmd.params[3];
  const float maxR = cmd.params[4] > minR ? cmd.params[4] : 1.0f;
  const float maxG = cmd.params[5] > minG ? cmd.params[5] : 1.0f;
  const float maxB = cmd.params[6] > minB ? cmd.params[6] : 1.0f;

  const float nr = clamp01((r - minR) / (maxR - minR)) * static_cast<float>(N - 1);
  const float ng = clamp01((g - minG) / (maxG - minG)) * static_cast<float>(N - 1);
  const float nb = clamp01((b - minB) / (maxB - minB)) * static_cast<float>(N - 1);

  int x0 = static_cast<int>(floorf(nr));
  int y0 = static_cast<int>(floorf(ng));
  int z0 = static_cast<int>(floorf(nb));
  if (x0 >= N - 1) x0 = N - 2;
  if (y0 >= N - 1) y0 = N - 2;
  if (z0 >= N - 1) z0 = N - 2;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (z0 < 0) z0 = 0;

  const int x1 = x0 + 1;
  const int y1 = y0 + 1;
  const int z1 = z0 + 1;
  const float fx = nr - static_cast<float>(x0);
  const float fy = ng - static_cast<float>(y0);
  const float fz = nb - static_cast<float>(z0);

  float c000[3], c111[3], ca[3], cb[3];
  readLutSample(cmd.lutData, N, x0, y0, z0, c000);
  readLutSample(cmd.lutData, N, x1, y1, z1, c111);

  float w0 = 0.0f, w1 = 0.0f, w2 = 0.0f, w3 = 0.0f;
  if (fx >= fy) {
    if (fy >= fz) {
      readLutSample(cmd.lutData, N, x1, y0, z0, ca);
      readLutSample(cmd.lutData, N, x1, y1, z0, cb);
      w0 = 1.0f - fx;
      w1 = fx - fy;
      w2 = fy - fz;
      w3 = fz;
    } else if (fx >= fz) {
      readLutSample(cmd.lutData, N, x1, y0, z0, ca);
      readLutSample(cmd.lutData, N, x1, y0, z1, cb);
      w0 = 1.0f - fx;
      w1 = fx - fz;
      w2 = fz - fy;
      w3 = fy;
    } else {
      readLutSample(cmd.lutData, N, x0, y0, z1, ca);
      readLutSample(cmd.lutData, N, x1, y0, z1, cb);
      w0 = 1.0f - fz;
      w1 = fz - fx;
      w2 = fx - fy;
      w3 = fy;
    }
  } else {
    if (fz > fy) {
      readLutSample(cmd.lutData, N, x0, y0, z1, ca);
      readLutSample(cmd.lutData, N, x0, y1, z1, cb);
      w0 = 1.0f - fz;
      w1 = fz - fy;
      w2 = fy - fx;
      w3 = fx;
    } else if (fz > fx) {
      readLutSample(cmd.lutData, N, x0, y1, z0, ca);
      readLutSample(cmd.lutData, N, x0, y1, z1, cb);
      w0 = 1.0f - fy;
      w1 = fy - fz;
      w2 = fz - fx;
      w3 = fx;
    } else {
      readLutSample(cmd.lutData, N, x0, y1, z0, ca);
      readLutSample(cmd.lutData, N, x1, y1, z0, cb);
      w0 = 1.0f - fy;
      w1 = fy - fx;
      w2 = fx - fz;
      w3 = fz;
    }
  }

  const float lr = w0 * c000[0] + w1 * ca[0] + w2 * cb[0] + w3 * c111[0];
  const float lg = w0 * c000[1] + w1 * ca[1] + w2 * cb[1] + w3 * c111[1];
  const float lb = w0 * c000[2] + w1 * ca[2] + w2 * cb[2] + w3 * c111[2];

  r = r + (lr - r) * intensity;
  g = g + (lg - g) * intensity;
  b = b + (lb - b) * intensity;
}

// params[0..2]=keyColor RGB, [3]=similarity(0.01..1), [4]=smoothness(0.01..1), [5]=spillSuppress(0..1)
COSMIC_HD void applyChromaKeyDespillFloat(float& r, float& g, float& b, float& a,
                                          const EffectNodeCmd& cmd) {
  const float kr = cmd.params[0];
  const float kg = cmd.params[1];
  const float kb = cmd.params[2];
  const float similarity = cmd.params[3] > 0.005f ? cmd.params[3] : 0.005f;
  const float smoothness = cmd.params[4] > 0.005f ? cmd.params[4] : 0.005f;
  const float despill = clamp01(cmd.params[5]);

  // Chrominance distance in YCbCr-inspired opponent space
  const float dr = r - kr;
  const float dg = g - kg;
  const float db = b - kb;
  const float dist = sqrtf(dr * dr + dg * dg + db * db);
  const float matte = smoothstep01(similarity, similarity + smoothness, dist);
  a *= matte;

  if (despill > 0.0f) {
    if (kg >= kr && kg >= kb) {
      const float avgRB = 0.5f * (r + b);
      if (g > avgRB) {
        g = g - (g - avgRB) * despill;
      }
    } else if (kb >= kr && kb >= kg) {
      const float avgRG = 0.5f * (r + g);
      if (b > avgRG) {
        b = b - (b - avgRG) * despill;
      }
    }
  }
}

// Narkowicz ACES Filmic RRT+ODT curve mapping [0, inf) linear HDR -> [0, 1] display linear.
// params[0]=exposureScale (default 1.0)
COSMIC_HD float acesCurveScalar(float x) {
  if (x <= 0.0f) return 0.0f;
  const float a = 2.51f;
  const float b = 0.03f;
  const float c = 2.43f;
  const float d = 0.59f;
  const float e = 0.14f;
  return clamp01((x * (a * x + b)) / (x * (c * x + d) + e));
}

COSMIC_HD void applyToneMapACESFloat(float& r, float& g, float& b, float exposureScale) {
  const float s = exposureScale > 0.0f ? exposureScale : 1.0f;
  r = acesCurveScalar(r * s);
  g = acesCurveScalar(g * s);
  b = acesCurveScalar(b * s);
}

// params[0]=vignette, [1]=grain, [2]=opacity, [3]=seed(as float bits or int)
COSMIC_HD void applyVignetteGrainFloat(float& r, float& g, float& b, float& a, int x, int y,
                                       int w, int h, int frameNumber,
                                       const EffectNodeCmd& cmd) {
  const float vignette = clamp01(cmd.params[0]);
  const float grain = cmd.params[1];
  const float opacity = cmd.params[2] > 0.0f ? cmd.params[2] : 1.0f;
  const uint32_t seed = static_cast<uint32_t>(cmd.params[3]) ^ 0x9E3779B9u;

  if (vignette > 0.0f) {
    const float nx = ((static_cast<float>(x) + 0.5f) / static_cast<float>(w)) * 2.0f - 1.0f;
    const float ny = ((static_cast<float>(y) + 0.5f) / static_cast<float>(h)) * 2.0f - 1.0f;
    const float dist = sqrtf((nx * nx + ny * ny) * 0.5f);
    const float v = 1.0f - vignette * smoothstep01(0.3f, 1.0f, dist);
    r *= v;
    g *= v;
    b *= v;
  }

  if (grain > 0.0f) {
    const float n = pixelNoise(static_cast<uint32_t>(x), static_cast<uint32_t>(y),
                               static_cast<uint32_t>(frameNumber), seed) *
                    grain * 0.06f;
    r += n;
    g += n;
    b += n;
  }

  a = clamp01(a * opacity);
}

}  // namespace cosmic
