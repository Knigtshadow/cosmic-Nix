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

struct Context {
  std::mutex mutex;
  bool initialised = false;
  int device = 0;
  cudaStream_t stream = nullptr;
  uint8_t* frameBuf = nullptr;
  size_t frameCap = 0;
  float* scratchBuf = nullptr;
  size_t scratchCap = 0;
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

bool ensureFrameBuffer(Context& c, size_t bytes, char* err, size_t errCap) {
  if (bytes <= c.frameCap) return true;
  if (c.frameBuf != nullptr) {
    cudaFree(c.frameBuf);
    c.frameBuf = nullptr;
    c.frameCap = 0;
  }
  GPU_CHECK(cudaMalloc(reinterpret_cast<void**>(&c.frameBuf), bytes));
  c.frameCap = bytes;
  return true;
}

bool ensureScratchBuffer(Context& c, size_t bytes, char* err, size_t errCap) {
  if (bytes <= c.scratchCap) return true;
  if (c.scratchBuf != nullptr) {
    cudaFree(c.scratchBuf);
    c.scratchBuf = nullptr;
    c.scratchCap = 0;
  }
  GPU_CHECK(cudaMalloc(reinterpret_cast<void**>(&c.scratchBuf), bytes));
  c.scratchCap = bytes;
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
  c.frameBuf = nullptr;
  c.scratchBuf = nullptr;
  c.frameCap = 0;
  c.scratchCap = 0;
  c.initialised = false;
}

}  // namespace cosmic
