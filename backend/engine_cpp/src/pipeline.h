// Cosmic Nix native engine - shared frame pipeline definitions.
//
// This header is deliberately free of C++ standard-library types in every
// signature that crosses the nvcc / MSVC translation-unit boundary, so the
// CUDA static library and the Node-API module can be built with different
// STL debug settings without ABI mismatches.
#pragma once

#include <cmath>
#include <cstddef>
#include <cstdint>

namespace cosmic {

constexpr int kMaxDimension = 16384;  // per-axis limit for a frame
constexpr int kMaxBlurRadius = 64;    // Gaussian taps on each side of the centre
constexpr int kMaxBlurTaps = 2 * kMaxBlurRadius + 1;

// Per-frame processing parameters. Plain-old-data: it is passed by value to
// CUDA kernels.
struct FrameParams {
  int32_t width = 0;
  int32_t height = 0;
  int32_t frameNumber = 0;   // drives temporal noise (film grain)
  float exposure = 0.0f;     // stops (EV), applied in linear light
  float brightness = 0.0f;   // additive offset in display space, -1..1
  float contrast = 1.0f;     // scale around mid-grey 0.5
  float saturation = 1.0f;   // 0 = Rec.709 luma only, 1 = unchanged
  float gamma = 1.0f;        // output gamma, >1 brightens mid-tones
  float vignette = 0.0f;     // 0..1 corner darkening
  float grain = 0.0f;        // 0..1 film-grain amplitude
  float opacity = 1.0f;      // multiplies the alpha channel
  float blurSigma = 0.0f;    // Gaussian blur sigma in pixels (0 = off)
  uint32_t seed = 0x9E3779B9u;
};

// Snapshot of the CUDA device the engine is bound to.
struct DeviceInfo {
  int32_t available;  // 1 when a CUDA device was initialised successfully
  char name[256];
  int32_t major;
  int32_t minor;
  int32_t multiprocessors;
  int32_t driverVersion;
  int32_t runtimeVersion;
  uint64_t totalMemory;
  uint64_t freeMemory;
};

// Number of taps on each side of the kernel centre for a given sigma
// (0 means "no blur").
inline int gaussianRadius(float sigma) {
  if (!(sigma > 0.05f)) return 0;
  int r = static_cast<int>(std::ceil(3.0f * sigma));
  if (r < 1) r = 1;
  if (r > kMaxBlurRadius) r = kMaxBlurRadius;
  return r;
}

// Fills weights[0 .. 2*radius] with a normalised Gaussian and returns the
// radius. `weights` must hold at least kMaxBlurTaps floats.
inline int buildGaussianKernel(float sigma, float* weights) {
  const int radius = gaussianRadius(sigma);
  if (radius == 0) {
    weights[0] = 1.0f;
    return 0;
  }
  const float inv2s2 = 1.0f / (2.0f * sigma * sigma);
  double sum = 0.0;
  for (int i = -radius; i <= radius; ++i) {
    const float w = std::exp(-static_cast<float>(i * i) * inv2s2);
    weights[i + radius] = w;
    sum += w;
  }
  const float inv = static_cast<float>(1.0 / sum);
  for (int i = 0; i < 2 * radius + 1; ++i) weights[i] *= inv;
  return radius;
}

// True when the colour/alpha grade would leave every pixel untouched.
inline bool isGradeIdentity(const FrameParams& p) {
  return p.exposure == 0.0f && p.brightness == 0.0f && p.contrast == 1.0f &&
         p.saturation == 1.0f && p.gamma == 1.0f && p.vignette == 0.0f &&
         p.grain == 0.0f && p.opacity == 1.0f;
}

// Copies `msg` into the caller supplied error buffer (always NUL terminated).
void setError(char* err, size_t errCap, const char* msg);

// Reference CPU implementation - identical maths to the CUDA kernels.
// `rgba` holds width*height*4 bytes, processed in place.
bool cpuProcessFrame(uint8_t* rgba, const FrameParams& params, char* err,
                     size_t errCap);

#ifdef COSMIC_HAS_CUDA
// CUDA backend (src/cuda_pipeline.cu). All entry points are thread-safe.
bool gpuInit(int deviceOrdinal, char* err, size_t errCap);
bool gpuProcessFrame(uint8_t* rgba, size_t byteLength, const FrameParams& params,
                     char* err, size_t errCap);
bool gpuQueryDevice(DeviceInfo* out, char* err, size_t errCap);
void gpuShutdown();
#endif

}  // namespace cosmic
