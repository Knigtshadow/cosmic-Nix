// CUDA backend of the Cosmic Nix frame pipeline.
//
// One process-wide context owns a non-blocking stream plus device buffers that
// grow on demand, so steady-state frame processing performs no cudaMalloc.
// Calls are serialised with a mutex: the engine drives a single GPU stream.
#include <cuda_runtime.h>

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <mutex>

#include "color_ops.h"
#include "pipeline.h"

namespace cosmic {
namespace {

__constant__ float c_kernel[kMaxBlurTaps];

__global__ void blurHorizontalKernel(const uchar4* __restrict__ src, float4* __restrict__ dst,
                                     int w, int h, int radius) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const size_t rowBase = static_cast<size_t>(y) * w;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  for (int i = -radius; i <= radius; ++i) {
    const int xx = min(max(x + i, 0), w - 1);
    const uchar4 s = src[rowBase + xx];
    const float k = c_kernel[i + radius];
    acc.x += s.x * k;
    acc.y += s.y * k;
    acc.z += s.z * k;
    acc.w += s.w * k;
  }
  dst[rowBase + x] = acc;
}

__global__ void blurVerticalKernel(const float4* __restrict__ src, uchar4* __restrict__ dst,
                                   int w, int h, int radius) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  for (int i = -radius; i <= radius; ++i) {
    const int yy = min(max(y + i, 0), h - 1);
    const float4 s = src[static_cast<size_t>(yy) * w + x];
    const float k = c_kernel[i + radius];
    acc.x += s.x * k;
    acc.y += s.y * k;
    acc.z += s.z * k;
    acc.w += s.w * k;
  }
  uchar4 out;
  out.x = static_cast<unsigned char>(fminf(255.0f, acc.x + 0.5f));
  out.y = static_cast<unsigned char>(fminf(255.0f, acc.y + 0.5f));
  out.z = static_cast<unsigned char>(fminf(255.0f, acc.z + 0.5f));
  out.w = static_cast<unsigned char>(fminf(255.0f, acc.w + 0.5f));
  dst[static_cast<size_t>(y) * w + x] = out;
}

__global__ void gradeKernel(uchar4* __restrict__ buf, FrameParams params, float expGain,
                            float invGamma) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= params.width || y >= params.height) return;
  const size_t idx = static_cast<size_t>(y) * params.width + x;
  const uchar4 in = buf[idx];
  uint8_t px[4] = {in.x, in.y, in.z, in.w};
  gradeRgba(px, x, y, params, expGain, invGamma);
  buf[idx] = make_uchar4(px[0], px[1], px[2], px[3]);
}

__global__ void rgba8ToFloatKernel(const uchar4* __restrict__ src, float4* __restrict__ dst,
                                   int w, int h) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const size_t idx = static_cast<size_t>(y) * w + x;
  const uchar4 s = src[idx];
  dst[idx] = make_float4(srgbToLinear(static_cast<float>(s.x) * (1.0f / 255.0f)),
                         srgbToLinear(static_cast<float>(s.y) * (1.0f / 255.0f)),
                         srgbToLinear(static_cast<float>(s.z) * (1.0f / 255.0f)),
                         static_cast<float>(s.w) * (1.0f / 255.0f));
}

__global__ void floatToRgba8Kernel(const float4* __restrict__ src, uchar4* __restrict__ dst,
                                   int w, int h) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const size_t idx = static_cast<size_t>(y) * w + x;
  const float4 s = src[idx];
  dst[idx] = make_uchar4(toByte(linearToSrgb(clamp01(s.x))),
                         toByte(linearToSrgb(clamp01(s.y))),
                         toByte(linearToSrgb(clamp01(s.z))),
                         toByte(s.w));
}

__global__ void pixelOpFloatKernel(float4* __restrict__ buf, int w, int h, int frameNumber,
                                   EffectNodeCmd cmd) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const size_t idx = static_cast<size_t>(y) * w + x;
  float4 p = buf[idx];
  float r = p.x, g = p.y, b = p.z, a = p.w;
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
  buf[idx] = make_float4(r, g, b, a);
}

__global__ void blurHorizontalFloatKernel(const float4* __restrict__ src,
                                          float4* __restrict__ dst, int w, int h, int radius) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const size_t rowBase = static_cast<size_t>(y) * w;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  for (int i = -radius; i <= radius; ++i) {
    const int xx = min(max(x + i, 0), w - 1);
    const float4 s = src[rowBase + xx];
    const float k = c_kernel[i + radius];
    acc.x += s.x * k;
    acc.y += s.y * k;
    acc.z += s.z * k;
    acc.w += s.w * k;
  }
  dst[rowBase + x] = acc;
}

__global__ void blurVerticalFloatKernel(const float4* __restrict__ src, float4* __restrict__ dst,
                                        const float4* __restrict__ alphaSrc, int w, int h,
                                        int radius, int preserveAlpha) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const size_t idx = static_cast<size_t>(y) * w + x;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  for (int i = -radius; i <= radius; ++i) {
    const int yy = min(max(y + i, 0), h - 1);
    const float4 s = src[static_cast<size_t>(yy) * w + x];
    const float k = c_kernel[i + radius];
    acc.x += s.x * k;
    acc.y += s.y * k;
    acc.z += s.z * k;
    acc.w += s.w * k;
  }
  if (preserveAlpha && alphaSrc != nullptr) acc.w = alphaSrc[idx].w;
  dst[idx] = acc;
}

__global__ void directionalBlurFloatKernel(const float4* __restrict__ src,
                                           float4* __restrict__ dst, int w, int h, float dx,
                                           float dy, int steps) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  const float invSteps = 1.0f / static_cast<float>(steps);
  for (int s = 0; s < steps; ++s) {
    const float t = (static_cast<float>(s) / static_cast<float>(steps - 1)) * 2.0f - 1.0f;
    const float fx = clampRange(static_cast<float>(x) + dx * t, 0.0f, static_cast<float>(w - 1));
    const float fy = clampRange(static_cast<float>(y) + dy * t, 0.0f, static_cast<float>(h - 1));
    const int x0 = static_cast<int>(floorf(fx));
    const int y0 = static_cast<int>(floorf(fy));
    const int x1 = min(x0 + 1, w - 1);
    const int y1 = min(y0 + 1, h - 1);
    const float tx = fx - static_cast<float>(x0);
    const float ty = fy - static_cast<float>(y0);
    const float4 p00 = src[static_cast<size_t>(y0) * w + x0];
    const float4 p10 = src[static_cast<size_t>(y0) * w + x1];
    const float4 p01 = src[static_cast<size_t>(y1) * w + x0];
    const float4 p11 = src[static_cast<size_t>(y1) * w + x1];
    const float w00 = (1.0f - tx) * (1.0f - ty);
    const float w10 = tx * (1.0f - ty);
    const float w01 = (1.0f - tx) * ty;
    const float w11 = tx * ty;
    acc.x += p00.x * w00 + p10.x * w10 + p01.x * w01 + p11.x * w11;
    acc.y += p00.y * w00 + p10.y * w10 + p01.y * w01 + p11.y * w11;
    acc.z += p00.z * w00 + p10.z * w10 + p01.z * w01 + p11.z * w11;
    acc.w += p00.w * w00 + p10.w * w10 + p01.w * w01 + p11.w * w11;
  }
  dst[static_cast<size_t>(y) * w + x] =
      make_float4(acc.x * invSteps, acc.y * invSteps, acc.z * invSteps, acc.w * invSteps);
}

__global__ void glowExtractKernel(const float4* __restrict__ src, float4* __restrict__ ext, int w,
                                  int h, float threshold) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const size_t idx = static_cast<size_t>(y) * w + x;
  const float4 p = src[idx];
  const float luma = 0.2126f * p.x + 0.7152f * p.y + 0.0722f * p.z;
  const float scale = luma > threshold ? (luma - threshold) / fmaxf(luma, 1e-5f) : 0.0f;
  ext[idx] = make_float4(p.x * scale, p.y * scale, p.z * scale, 0.0f);
}

__global__ void glowCompositeKernel(float4* __restrict__ dst, const float4* __restrict__ glow,
                                    int w, int h, float intensity) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const size_t idx = static_cast<size_t>(y) * w + x;
  float4 p = dst[idx];
  const float4 g = glow[idx];
  p.x += g.x * intensity;
  p.y += g.y * intensity;
  p.z += g.z * intensity;
  dst[idx] = p;
}

struct Context {
  std::mutex mutex;
  bool initialised = false;
  int device = 0;
  cudaStream_t stream = nullptr;
  uint8_t* frameBuf = nullptr;
  size_t frameCap = 0;
  float* scratchBuf = nullptr;
  size_t scratchCap = 0;
  float* floatBuf = nullptr;
  size_t floatCap = 0;
  float* auxBuf = nullptr;
  size_t auxCap = 0;
  float* lutBuf = nullptr;
  size_t lutCap = 0;
  cudaDeviceProp prop{};
};

// Intentionally leaked: tearing CUDA state down from a static destructor at
// process exit races with driver shutdown. gpuShutdown() releases resources
// explicitly from the Node environment cleanup hook.
Context& ctx() {
  static Context* c = new Context();
  return *c;
}

void formatCudaError(char* err, size_t cap, const char* what, cudaError_t e) {
  if (err == nullptr || cap == 0) return;
  std::snprintf(err, cap, "%s failed: %s (code %d)", what, cudaGetErrorString(e), static_cast<int>(e));
}

#define GPU_CHECK(call)                                  \
  do {                                                   \
    const cudaError_t gpuErr_ = (call);                  \
    if (gpuErr_ != cudaSuccess) {                        \
      formatCudaError(err, errCap, #call, gpuErr_);      \
      return false;                                      \
    }                                                    \
  } while (0)

bool initLocked(Context& c, int ordinal, char* err, size_t errCap) {
  if (c.initialised) return true;

  int count = 0;
  GPU_CHECK(cudaGetDeviceCount(&count));
  if (count <= 0) {
    setError(err, errCap, "no CUDA-capable device found");
    return false;
  }

  if (ordinal < 0) {
    const char* env = std::getenv("COSMIC_CUDA_DEVICE");
    ordinal = (env != nullptr && *env != '\0') ? std::atoi(env) : 0;
  }
  if (ordinal < 0 || ordinal >= count) {
    char msg[128];
    std::snprintf(msg, sizeof(msg), "CUDA device ordinal %d out of range (0..%d)", ordinal, count - 1);
    setError(err, errCap, msg);
    return false;
  }

  GPU_CHECK(cudaSetDevice(ordinal));
  GPU_CHECK(cudaGetDeviceProperties(&c.prop, ordinal));
  GPU_CHECK(cudaFree(nullptr));  // force primary-context creation now
  GPU_CHECK(cudaStreamCreateWithFlags(&c.stream, cudaStreamNonBlocking));
  c.device = ordinal;
  c.initialised = true;
  return true;
}

template <typename T>
bool ensureDeviceBuffer(T*& ptr, size_t& capBytes, size_t neededBytes, char* err, size_t errCap) {
  if (neededBytes <= capBytes) return true;
  if (ptr != nullptr) {
    cudaFree(ptr);
    ptr = nullptr;
    capBytes = 0;
  }
  GPU_CHECK(cudaMalloc(reinterpret_cast<void**>(&ptr), neededBytes));
  capBytes = neededBytes;
  return true;
}

bool ensureFrameBuffer(Context& c, size_t bytes, char* err, size_t errCap) {
  return ensureDeviceBuffer(c.frameBuf, c.frameCap, bytes, err, errCap);
}

bool ensureScratchBuffer(Context& c, size_t bytes, char* err, size_t errCap) {
  return ensureDeviceBuffer(c.scratchBuf, c.scratchCap, bytes, err, errCap);
}

bool runEffectGraphFloatDevice(Context& c, float4* devFloat, int32_t width, int32_t height,
                               int32_t frameNumber, const EffectNodeCmd* nodes, size_t nodeCount,
                               char* err, size_t errCap) {
  if (nodeCount == 0 || nodes == nullptr) return true;
  const size_t pixelCount = static_cast<size_t>(width) * static_cast<size_t>(height);
  const size_t floatBytes = pixelCount * sizeof(float4);
  const dim3 block(32, 8);
  const dim3 grid(static_cast<unsigned>((width + block.x - 1) / block.x),
                  static_cast<unsigned>((height + block.y - 1) / block.y));

  for (size_t i = 0; i < nodeCount; ++i) {
    EffectNodeCmd cmd = nodes[i];
    if ((cmd.flags & kEffectFlagEnabled) == 0u) continue;

    if (cmd.op == EffectOpType::Lut3DTetrahedral) {
      if (cmd.lutData == nullptr || cmd.lutSize < 2u || cmd.lutCount == 0u) continue;
      const size_t lutBytes = static_cast<size_t>(cmd.lutCount) * sizeof(float);
      if (!ensureDeviceBuffer(c.lutBuf, c.lutCap, lutBytes, err, errCap)) return false;
      GPU_CHECK(cudaMemcpyAsync(c.lutBuf, cmd.lutData, lutBytes, cudaMemcpyHostToDevice, c.stream));
      cmd.lutData = c.lutBuf;
      pixelOpFloatKernel<<<grid, block, 0, c.stream>>>(devFloat, width, height, frameNumber, cmd);
      GPU_CHECK(cudaGetLastError());
    } else if (cmd.op == EffectOpType::SeparableGaussianBlur) {
      const float sigmaX = cmd.params[0];
      const float sigmaY = cmd.params[1] > 0.0f ? cmd.params[1] : sigmaX;
      const int preserveAlpha = cmd.params[2] >= 0.5f ? 1 : 0;
      float kx[kMaxBlurTaps], ky[kMaxBlurTaps];
      const int rx = buildGaussianKernel(sigmaX, kx);
      const int ry = buildGaussianKernel(sigmaY, ky);
      if (rx == 0 && ry == 0) continue;
      if (!ensureScratchBuffer(c, floatBytes, err, errCap)) return false;
      if (preserveAlpha && !ensureDeviceBuffer(c.auxBuf, c.auxCap, floatBytes, err, errCap)) {
        return false;
      }
      if (preserveAlpha) {
        GPU_CHECK(cudaMemcpyAsync(c.auxBuf, devFloat, floatBytes, cudaMemcpyDeviceToDevice, c.stream));
      }
      if (rx > 0 && ry > 0) {
        GPU_CHECK(cudaMemcpyToSymbolAsync(c_kernel, kx, sizeof(float) * (2 * rx + 1), 0,
                                          cudaMemcpyHostToDevice, c.stream));
        blurHorizontalFloatKernel<<<grid, block, 0, c.stream>>>(
            devFloat, reinterpret_cast<float4*>(c.scratchBuf), width, height, rx);
        GPU_CHECK(cudaGetLastError());
        GPU_CHECK(cudaMemcpyToSymbolAsync(c_kernel, ky, sizeof(float) * (2 * ry + 1), 0,
                                          cudaMemcpyHostToDevice, c.stream));
        blurVerticalFloatKernel<<<grid, block, 0, c.stream>>>(
            reinterpret_cast<const float4*>(c.scratchBuf), devFloat,
            preserveAlpha ? reinterpret_cast<const float4*>(c.auxBuf) : nullptr,
            width, height, ry, preserveAlpha);
        GPU_CHECK(cudaGetLastError());
      } else if (rx > 0) {
        GPU_CHECK(cudaMemcpyToSymbolAsync(c_kernel, kx, sizeof(float) * (2 * rx + 1), 0,
                                          cudaMemcpyHostToDevice, c.stream));
        blurHorizontalFloatKernel<<<grid, block, 0, c.stream>>>(
            devFloat, reinterpret_cast<float4*>(c.scratchBuf), width, height, rx);
        GPU_CHECK(cudaGetLastError());
        GPU_CHECK(cudaMemcpyAsync(devFloat, c.scratchBuf, floatBytes, cudaMemcpyDeviceToDevice,
                                  c.stream));
      } else {
        GPU_CHECK(cudaMemcpyAsync(c.scratchBuf, devFloat, floatBytes, cudaMemcpyDeviceToDevice,
                                  c.stream));
        GPU_CHECK(cudaMemcpyToSymbolAsync(c_kernel, ky, sizeof(float) * (2 * ry + 1), 0,
                                          cudaMemcpyHostToDevice, c.stream));
        blurVerticalFloatKernel<<<grid, block, 0, c.stream>>>(
            reinterpret_cast<const float4*>(c.scratchBuf), devFloat,
            preserveAlpha ? reinterpret_cast<const float4*>(c.auxBuf) : nullptr,
            width, height, ry, preserveAlpha);
        GPU_CHECK(cudaGetLastError());
      }
    } else if (cmd.op == EffectOpType::DirectionalBlur) {
      const float angleDeg = cmd.params[0];
      const float lengthPx = cmd.params[1];
      const int steps = std::max(3, std::min(65, cmd.params[2] >= 3.0f ? static_cast<int>(cmd.params[2]) : 15));
      if (lengthPx <= 0.25f) continue;
      if (!ensureScratchBuffer(c, floatBytes, err, errCap)) return false;
      GPU_CHECK(cudaMemcpyAsync(c.scratchBuf, devFloat, floatBytes, cudaMemcpyDeviceToDevice, c.stream));
      const float rad = angleDeg * 0.017453292519943295f;
      const float halfLen = lengthPx * 0.5f;
      directionalBlurFloatKernel<<<grid, block, 0, c.stream>>>(
          reinterpret_cast<const float4*>(c.scratchBuf), devFloat, width, height,
          cosf(rad) * halfLen, sinf(rad) * halfLen, steps);
      GPU_CHECK(cudaGetLastError());
    } else if (cmd.op == EffectOpType::GlowBloom) {
      const float threshold = cmd.params[0];
      const float sigma = cmd.params[1] > 0.05f ? cmd.params[1] : 6.0f;
      const float intensity = std::max(0.0f, cmd.params[2]);
      float kernel[kMaxBlurTaps];
      const int radius = buildGaussianKernel(sigma, kernel);
      if (intensity <= 0.0f || radius <= 0) continue;
      if (!ensureScratchBuffer(c, floatBytes, err, errCap) ||
          !ensureDeviceBuffer(c.auxBuf, c.auxCap, floatBytes, err, errCap)) {
        return false;
      }
      glowExtractKernel<<<grid, block, 0, c.stream>>>(
          devFloat, reinterpret_cast<float4*>(c.auxBuf), width, height, threshold);
      GPU_CHECK(cudaGetLastError());
      GPU_CHECK(cudaMemcpyToSymbolAsync(c_kernel, kernel, sizeof(float) * (2 * radius + 1), 0,
                                        cudaMemcpyHostToDevice, c.stream));
      blurHorizontalFloatKernel<<<grid, block, 0, c.stream>>>(
          reinterpret_cast<const float4*>(c.auxBuf), reinterpret_cast<float4*>(c.scratchBuf),
          width, height, radius);
      GPU_CHECK(cudaGetLastError());
      blurVerticalFloatKernel<<<grid, block, 0, c.stream>>>(
          reinterpret_cast<const float4*>(c.scratchBuf), reinterpret_cast<float4*>(c.auxBuf),
          nullptr, width, height, radius, 0);
      GPU_CHECK(cudaGetLastError());
      glowCompositeKernel<<<grid, block, 0, c.stream>>>(
          devFloat, reinterpret_cast<const float4*>(c.auxBuf), width, height, intensity);
      GPU_CHECK(cudaGetLastError());
    } else {
      pixelOpFloatKernel<<<grid, block, 0, c.stream>>>(devFloat, width, height, frameNumber, cmd);
      GPU_CHECK(cudaGetLastError());
    }
  }
  return true;
}

}  // namespace

bool gpuInit(int deviceOrdinal, char* err, size_t errCap) {
  Context& c = ctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  return initLocked(c, deviceOrdinal, err, errCap);
}

bool gpuProcessFrame(uint8_t* rgba, size_t byteLength, const FrameParams& p, char* err,
                     size_t errCap) {
  if (rgba == nullptr || p.width <= 0 || p.height <= 0 || p.width > kMaxDimension ||
      p.height > kMaxDimension) {
    setError(err, errCap, "gpuProcessFrame: invalid frame geometry");
    return false;
  }
  const size_t pixelCount = static_cast<size_t>(p.width) * static_cast<size_t>(p.height);
  const size_t frameBytes = pixelCount * 4;
  if (byteLength != frameBytes) {
    setError(err, errCap, "gpuProcessFrame: buffer length does not equal width*height*4");
    return false;
  }

  Context& c = ctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!initLocked(c, -1, err, errCap)) return false;

  // Worker-pool threads differ between calls; bind this one to our device.
  GPU_CHECK(cudaSetDevice(c.device));
  if (!ensureFrameBuffer(c, frameBytes, err, errCap)) return false;

  float kernel[kMaxBlurTaps];
  const int radius = buildGaussianKernel(p.blurSigma, kernel);
  if (radius > 0 && !ensureScratchBuffer(c, frameBytes * sizeof(float), err, errCap)) return false;

  const dim3 block(32, 8);
  const dim3 grid(static_cast<unsigned>((p.width + block.x - 1) / block.x),
                  static_cast<unsigned>((p.height + block.y - 1) / block.y));

  GPU_CHECK(cudaMemcpyAsync(c.frameBuf, rgba, frameBytes, cudaMemcpyHostToDevice, c.stream));

  if (radius > 0) {
    GPU_CHECK(cudaMemcpyToSymbolAsync(c_kernel, kernel, sizeof(float) * (2 * radius + 1), 0,
                                      cudaMemcpyHostToDevice, c.stream));
    blurHorizontalKernel<<<grid, block, 0, c.stream>>>(reinterpret_cast<const uchar4*>(c.frameBuf),
                                                       reinterpret_cast<float4*>(c.scratchBuf),
                                                       p.width, p.height, radius);
    GPU_CHECK(cudaGetLastError());
    blurVerticalKernel<<<grid, block, 0, c.stream>>>(reinterpret_cast<const float4*>(c.scratchBuf),
                                                     reinterpret_cast<uchar4*>(c.frameBuf),
                                                     p.width, p.height, radius);
    GPU_CHECK(cudaGetLastError());
  }

  if (!isGradeIdentity(p)) {
    const float expGain = exp2f(p.exposure);
    const float invGamma = 1.0f / std::max(p.gamma, 0.01f);
    gradeKernel<<<grid, block, 0, c.stream>>>(reinterpret_cast<uchar4*>(c.frameBuf), p, expGain, invGamma);
    GPU_CHECK(cudaGetLastError());
  }

  GPU_CHECK(cudaMemcpyAsync(rgba, c.frameBuf, frameBytes, cudaMemcpyDeviceToHost, c.stream));
  GPU_CHECK(cudaStreamSynchronize(c.stream));
  return true;
}

bool gpuProcessEffectGraphRGBA8(uint8_t* rgba8, size_t byteLength, int32_t width,
                                int32_t height, int32_t frameNumber,
                                const EffectNodeCmd* nodes, size_t nodeCount, char* err,
                                size_t errCap) {
  if (rgba8 == nullptr || width <= 0 || height <= 0 || width > kMaxDimension ||
      height > kMaxDimension) {
    setError(err, errCap, "gpuProcessEffectGraphRGBA8: invalid frame geometry");
    return false;
  }
  if (nodeCount == 0 || nodes == nullptr) return true;
  const size_t pixelCount = static_cast<size_t>(width) * static_cast<size_t>(height);
  const size_t frameBytes = pixelCount * 4;
  if (byteLength != frameBytes) {
    setError(err, errCap, "gpuProcessEffectGraphRGBA8: buffer length mismatch");
    return false;
  }

  Context& c = ctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!initLocked(c, -1, err, errCap)) return false;
  GPU_CHECK(cudaSetDevice(c.device));
  if (!ensureFrameBuffer(c, frameBytes, err, errCap)) return false;
  if (!ensureDeviceBuffer(c.floatBuf, c.floatCap, pixelCount * sizeof(float4), err, errCap)) {
    return false;
  }

  const dim3 block(32, 8);
  const dim3 grid(static_cast<unsigned>((width + block.x - 1) / block.x),
                  static_cast<unsigned>((height + block.y - 1) / block.y));

  GPU_CHECK(cudaMemcpyAsync(c.frameBuf, rgba8, frameBytes, cudaMemcpyHostToDevice, c.stream));
  rgba8ToFloatKernel<<<grid, block, 0, c.stream>>>(
      reinterpret_cast<const uchar4*>(c.frameBuf), reinterpret_cast<float4*>(c.floatBuf), width,
      height);
  GPU_CHECK(cudaGetLastError());

  if (!runEffectGraphFloatDevice(c, reinterpret_cast<float4*>(c.floatBuf), width, height,
                                 frameNumber, nodes, nodeCount, err, errCap)) {
    return false;
  }

  floatToRgba8Kernel<<<grid, block, 0, c.stream>>>(
      reinterpret_cast<const float4*>(c.floatBuf), reinterpret_cast<uchar4*>(c.frameBuf), width,
      height);
  GPU_CHECK(cudaGetLastError());
  GPU_CHECK(cudaMemcpyAsync(rgba8, c.frameBuf, frameBytes, cudaMemcpyDeviceToHost, c.stream));
  GPU_CHECK(cudaStreamSynchronize(c.stream));
  return true;
}

bool gpuProcessEffectGraphRGBA32F(float* rgba32f, size_t floatCount, int32_t width,
                                  int32_t height, int32_t frameNumber,
                                  const EffectNodeCmd* nodes, size_t nodeCount, char* err,
                                  size_t errCap) {
  if (rgba32f == nullptr || width <= 0 || height <= 0 || width > kMaxDimension ||
      height > kMaxDimension) {
    setError(err, errCap, "gpuProcessEffectGraphRGBA32F: invalid frame geometry");
    return false;
  }
  if (nodeCount == 0 || nodes == nullptr) return true;
  const size_t pixelCount = static_cast<size_t>(width) * static_cast<size_t>(height);
  if (floatCount != pixelCount * 4) {
    setError(err, errCap, "gpuProcessEffectGraphRGBA32F: buffer length mismatch");
    return false;
  }

  Context& c = ctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!initLocked(c, -1, err, errCap)) return false;
  GPU_CHECK(cudaSetDevice(c.device));
  const size_t floatBytes = floatCount * sizeof(float);
  if (!ensureDeviceBuffer(c.floatBuf, c.floatCap, floatBytes, err, errCap)) return false;

  GPU_CHECK(cudaMemcpyAsync(c.floatBuf, rgba32f, floatBytes, cudaMemcpyHostToDevice, c.stream));
  if (!runEffectGraphFloatDevice(c, reinterpret_cast<float4*>(c.floatBuf), width, height,
                                 frameNumber, nodes, nodeCount, err, errCap)) {
    return false;
  }
  GPU_CHECK(cudaMemcpyAsync(rgba32f, c.floatBuf, floatBytes, cudaMemcpyDeviceToHost, c.stream));
  GPU_CHECK(cudaStreamSynchronize(c.stream));
  return true;
}

bool gpuQueryDevice(DeviceInfo* out, char* err, size_t errCap) {
  if (out == nullptr) {
    setError(err, errCap, "gpuQueryDevice: null output");
    return false;
  }
  Context& c = ctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!initLocked(c, -1, err, errCap)) return false;
  GPU_CHECK(cudaSetDevice(c.device));

  size_t freeBytes = 0;
  size_t totalBytes = 0;
  GPU_CHECK(cudaMemGetInfo(&freeBytes, &totalBytes));

  int driver = 0;
  int runtime = 0;
  GPU_CHECK(cudaDriverGetVersion(&driver));
  GPU_CHECK(cudaRuntimeGetVersion(&runtime));

  std::snprintf(out->name, sizeof(out->name), "%s", c.prop.name);
  out->available = 1;
  out->major = c.prop.major;
  out->minor = c.prop.minor;
  out->multiprocessors = c.prop.multiProcessorCount;
  out->driverVersion = driver;
  out->runtimeVersion = runtime;
  out->totalMemory = static_cast<uint64_t>(totalBytes);
  out->freeMemory = static_cast<uint64_t>(freeBytes);
  return true;
}

void gpuShutdown() {
  Context& c = ctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!c.initialised) return;
  cudaSetDevice(c.device);
  if (c.stream != nullptr) {
    cudaStreamSynchronize(c.stream);
    cudaStreamDestroy(c.stream);
    c.stream = nullptr;
  }
  if (c.frameBuf != nullptr) cudaFree(c.frameBuf);
  if (c.scratchBuf != nullptr) cudaFree(c.scratchBuf);
  if (c.floatBuf != nullptr) cudaFree(c.floatBuf);
  if (c.auxBuf != nullptr) cudaFree(c.auxBuf);
  if (c.lutBuf != nullptr) cudaFree(c.lutBuf);
  c.frameBuf = nullptr;
  c.scratchBuf = nullptr;
  c.floatBuf = nullptr;
  c.auxBuf = nullptr;
  c.lutBuf = nullptr;
  c.frameCap = 0;
  c.scratchCap = 0;
  c.floatCap = 0;
  c.auxCap = 0;
  c.lutCap = 0;
  c.initialised = false;
}

}  // namespace cosmic
