// Per-pixel colour maths shared verbatim by the CPU reference path and the
// CUDA kernels, so both backends produce matching output.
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

COSMIC_HD float srgbToLinear(float c) {
  return c <= 0.04045f ? c * (1.0f / 12.92f) : powf((c + 0.055f) * (1.0f / 1.055f), 2.4f);
}

COSMIC_HD float linearToSrgb(float c) {
  return c <= 0.0031308f ? c * 12.92f : 1.055f * powf(c, 1.0f / 2.4f) - 0.055f;
}

COSMIC_HD float smoothstep01(float edge0, float edge1, float x) {
  const float t = clamp01((x - edge0) / (edge1 - edge0));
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

// Applies the colour grade to one RGBA8 pixel in place.
// `expGain` is 2^exposure and `invGamma` is 1/gamma, precomputed per frame.
COSMIC_HD void gradeRgba(uint8_t* px, int x, int y, const FrameParams& p, float expGain,
                         float invGamma) {
  float r = static_cast<float>(px[0]) * (1.0f / 255.0f);
  float g = static_cast<float>(px[1]) * (1.0f / 255.0f);
  float b = static_cast<float>(px[2]) * (1.0f / 255.0f);

  // Exposure in linear light.
  if (p.exposure != 0.0f) {
    r = linearToSrgb(clamp01(srgbToLinear(r) * expGain));
    g = linearToSrgb(clamp01(srgbToLinear(g) * expGain));
    b = linearToSrgb(clamp01(srgbToLinear(b) * expGain));
  }

  // Brightness, contrast around mid-grey.
  r = (r + p.brightness - 0.5f) * p.contrast + 0.5f;
  g = (g + p.brightness - 0.5f) * p.contrast + 0.5f;
  b = (b + p.brightness - 0.5f) * p.contrast + 0.5f;

  // Saturation relative to Rec.709 luma.
  const float luma = 0.2126f * r + 0.7152f * g + 0.0722f * b;
  r = luma + (r - luma) * p.saturation;
  g = luma + (g - luma) * p.saturation;
  b = luma + (b - luma) * p.saturation;

  r = clamp01(r);
  g = clamp01(g);
  b = clamp01(b);

  // Gamma.
  if (p.gamma != 1.0f) {
    r = powf(r, invGamma);
    g = powf(g, invGamma);
    b = powf(b, invGamma);
  }

  // Vignette: 0 at the centre, 1 at the frame corners.
  if (p.vignette > 0.0f) {
    const float nx = ((static_cast<float>(x) + 0.5f) / static_cast<float>(p.width)) * 2.0f - 1.0f;
    const float ny = ((static_cast<float>(y) + 0.5f) / static_cast<float>(p.height)) * 2.0f - 1.0f;
    const float dist = sqrtf((nx * nx + ny * ny) * 0.5f);
    const float v = 1.0f - p.vignette * smoothstep01(0.3f, 1.0f, dist);
    r *= v;
    g *= v;
    b *= v;
  }

  // Film grain (luma-coherent, re-seeded every frame).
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

}  // namespace cosmic
