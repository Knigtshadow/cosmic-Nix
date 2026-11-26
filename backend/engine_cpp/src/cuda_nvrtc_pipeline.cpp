// Dynamic CUDA Driver + NVRTC JIT backend for Cosmic Nix (zero MSVC / compile-time SDK dependency).
// Loads nvcuda.dll + nvrtc64_*.dll at runtime, JIT-compiles CUDA kernels to PTX for any GPU
// (including Blackwell RTX 5050 SM 12.0 via forward PTX JIT), and executes all Frame & EffectGraph pipelines.
#ifdef COSMIC_CUDA_DYNAMIC

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <string>
#include <vector>

#include "pipeline.h"

namespace cosmic {
namespace {

using CUresult = int;
using CUdevice = int;
using CUcontext = void*;
using CUmodule = void*;
using CUfunction = void*;
using CUstream = void*;
using CUdeviceptr = unsigned long long;

constexpr CUresult CUDA_SUCCESS = 0;
constexpr unsigned int CU_STREAM_NON_BLOCKING = 0x1;
constexpr int CU_DEVICE_ATTRIBUTE_MULTIPROCESSOR_COUNT = 16;
constexpr int CU_DEVICE_ATTRIBUTE_COMPUTE_CAPABILITY_MAJOR = 75;
constexpr int CU_DEVICE_ATTRIBUTE_COMPUTE_CAPABILITY_MINOR = 76;

using nvrtcResult = int;
using nvrtcProgram = void*;
constexpr nvrtcResult NVRTC_SUCCESS = 0;

struct CudaApi {
  HMODULE nvcuda = nullptr;
  HMODULE nvrtc = nullptr;
  bool loaded = false;
  std::string loadError;

  // Driver API
  CUresult (*cuInit)(unsigned int) = nullptr;
  CUresult (*cuDriverGetVersion)(int*) = nullptr;
  CUresult (*cuDeviceGetCount)(int*) = nullptr;
  CUresult (*cuDeviceGet)(CUdevice*, int) = nullptr;
  CUresult (*cuDeviceGetName)(char*, int, CUdevice) = nullptr;
  CUresult (*cuDeviceTotalMem)(size_t*, CUdevice) = nullptr;
  CUresult (*cuDeviceGetAttribute)(int*, int, CUdevice) = nullptr;
  CUresult (*cuCtxCreate)(CUcontext*, unsigned int, CUdevice) = nullptr;
  CUresult (*cuCtxSetCurrent)(CUcontext) = nullptr;
  CUresult (*cuMemGetInfo)(size_t*, size_t*) = nullptr;
  CUresult (*cuMemAlloc)(CUdeviceptr*, size_t) = nullptr;
  CUresult (*cuMemFree)(CUdeviceptr) = nullptr;
  CUresult (*cuMemcpyHtoDAsync)(CUdeviceptr, const void*, size_t, CUstream) = nullptr;
  CUresult (*cuMemcpyDtoHAsync)(void*, CUdeviceptr, size_t, CUstream) = nullptr;
  CUresult (*cuMemcpyDtoDAsync)(CUdeviceptr, CUdeviceptr, size_t, CUstream) = nullptr;
  CUresult (*cuStreamCreate)(CUstream*, unsigned int) = nullptr;
  CUresult (*cuStreamDestroy)(CUstream) = nullptr;
  CUresult (*cuStreamSynchronize)(CUstream) = nullptr;
  CUresult (*cuModuleLoadDataEx)(CUmodule*, const void*, unsigned int, int*, void**) = nullptr;
  CUresult (*cuModuleUnload)(CUmodule) = nullptr;
  CUresult (*cuModuleGetFunction)(CUfunction*, CUmodule, const char*) = nullptr;
  CUresult (*cuModuleGetGlobal)(CUdeviceptr*, size_t*, CUmodule, const char*) = nullptr;
  CUresult (*cuLaunchKernel)(CUfunction, unsigned int, unsigned int, unsigned int,
                             unsigned int, unsigned int, unsigned int, unsigned int,
                             CUstream, void**, void**) = nullptr;
  CUresult (*cuGetErrorString)(CUresult, const char**) = nullptr;

  // NVRTC API
  nvrtcResult (*nvrtcCreateProgram)(nvrtcProgram*, const char*, const char*, int, const char* const*, const char* const*) = nullptr;
  nvrtcResult (*nvrtcDestroyProgram)(nvrtcProgram*) = nullptr;
  nvrtcResult (*nvrtcCompileProgram)(nvrtcProgram, int, const char* const*) = nullptr;
  nvrtcResult (*nvrtcGetPTXSize)(nvrtcProgram, size_t*) = nullptr;
  nvrtcResult (*nvrtcGetPTX)(nvrtcProgram, char*) = nullptr;
  nvrtcResult (*nvrtcGetProgramLogSize)(nvrtcProgram, size_t*) = nullptr;
  nvrtcResult (*nvrtcGetProgramLog)(nvrtcProgram, char*) = nullptr;
  const char* (*nvrtcGetErrorString)(nvrtcResult) = nullptr;
};

static std::string GetThisModuleDir() {
  HMODULE hm = nullptr;
  MEMORY_BASIC_INFORMATION mbi{};
  if (VirtualQuery(reinterpret_cast<LPCVOID>(&GetThisModuleDir), &mbi, sizeof(mbi)) != 0 && mbi.AllocationBase) {
    hm = reinterpret_cast<HMODULE>(mbi.AllocationBase);
  } else {
    GetModuleHandleExA(
        GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
        reinterpret_cast<LPCSTR>(&GetThisModuleDir),
        &hm);
  }
  char path[MAX_PATH] = {0};
  DWORD len = hm ? GetModuleFileNameA(hm, path, MAX_PATH) : 0;
  if (len == 0 || len >= MAX_PATH) {
    len = GetCurrentDirectoryA(MAX_PATH, path);
    if (len == 0 || len >= MAX_PATH) return "";
    return std::string(path, len);
  }
  std::string s(path, len);
  size_t pos = s.find_last_of("\\/");
  return pos == std::string::npos ? "" : s.substr(0, pos);
}

static HMODULE LoadFromCanonicalPath(const std::string& rawPath) {
  char canon[MAX_PATH] = {0};
  DWORD len = GetFullPathNameA(rawPath.c_str(), MAX_PATH, canon, nullptr);
  const char* target = (len > 0 && len < MAX_PATH) ? canon : rawPath.c_str();
  std::string pathStr(target);
  size_t sep = pathStr.find_last_of("\\/");
  if (sep != std::string::npos) {
    std::string dir = pathStr.substr(0, sep);
    SetDllDirectoryA(dir.c_str());
    const char* builtins[] = {"nvrtc-builtins64_129.dll", "nvrtc-builtins64_128.dll"};
    for (const char* b : builtins) {
      std::string bp = dir + "\\" + b;
      if (GetFileAttributesA(bp.c_str()) != INVALID_FILE_ATTRIBUTES) {
        LoadLibraryExA(bp.c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
      }
    }
  }
  return LoadLibraryExA(pathStr.c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
}

static HMODULE LoadNvrtcDll() {
  const char* envPath = std::getenv("COSMIC_NVRTC_DLL");
  if (envPath && *envPath) {
    HMODULE h = LoadFromCanonicalPath(envPath);
    if (h) return h;
  }

  const char* names[] = {
      "nvrtc64_120_0.dll",
      "nvrtc64_128_0.dll",
      "nvrtc64_124_0.dll",
      "nvrtc64_120_1.dll",
  };

  std::vector<std::string> prefixes;
  const std::string base = GetThisModuleDir();
  if (!base.empty()) {
    prefixes.push_back(base);
    prefixes.push_back(base + "\\..\\..");
    prefixes.push_back(base + "\\..\\..\\..");
    prefixes.push_back(base + "\\..\\..\\..\\..");
    prefixes.push_back(base + "\\..");
  }
  char cwdBuf[MAX_PATH] = {0};
  DWORD cwdLen = GetCurrentDirectoryA(MAX_PATH, cwdBuf);
  if (cwdLen > 0 && cwdLen < MAX_PATH) {
    prefixes.emplace_back(cwdBuf, cwdLen);
  }
  if (!prefixes.empty()) {
    const char* subdirs[] = {
        "",
        "\\cuda_nvrtc",
        "\\nvidia\\cuda_nvrtc\\bin",
        "\\resources\\cuda_nvrtc",
        "\\venv\\Lib\\site-packages\\nvidia\\cuda_nvrtc\\bin",
        "\\venv\\Lib\\site-packages\\torch\\lib",
        "\\backend\\venv\\Lib\\site-packages\\nvidia\\cuda_nvrtc\\bin",
        "\\backend\\venv\\Lib\\site-packages\\torch\\lib",
        "\\backend\\engine_cpp\\cuda_nvrtc",
    };
    for (const std::string& pfx : prefixes) {
      for (const char* sub : subdirs) {
        for (const char* n : names) {
          std::string full = pfx + sub + "\\" + n;
          if (GetFileAttributesA(full.c_str()) != INVALID_FILE_ATTRIBUTES) {
            HMODULE h = LoadFromCanonicalPath(full);
            if (h) return h;
          }
        }
      }
    }
  }

  for (const char* n : names) {
    HMODULE h = LoadLibraryA(n);
    if (h) return h;
  }
  return nullptr;
}

template <typename Fn>
static bool LoadSym(HMODULE mod, const char* name, Fn& out) {
  FARPROC p = GetProcAddress(mod, name);
  if (!p) return false;
  out = reinterpret_cast<Fn>(p);
  return true;
}

static const char* kCosmicKernelSource = R"CUDA(
typedef unsigned char uint8_t;
typedef unsigned int uint32_t;
typedef int int32_t;

struct FrameParamsPod {
  int32_t width;
  int32_t height;
  int32_t frameNumber;
  float exposure;
  float brightness;
  float contrast;
  float saturation;
  float gamma;
  float vignette;
  float grain;
  float opacity;
  float blurSigma;
  uint32_t seed;
};

struct EffectNodeCmdPod {
  uint32_t op;
  uint32_t flags;
  float params[16];
  const float* lutData;
  uint32_t lutSize;
  uint32_t lutCount;
};

__constant__ float c_kernel[129];

__device__ __forceinline__ float clamp01(float v) { return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v); }
__device__ __forceinline__ float clampRange(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
__device__ __forceinline__ unsigned char toByte(float v) { return (unsigned char)(clamp01(v) * 255.0f + 0.5f); }

__device__ __forceinline__ float srgbToLinear(float c) {
  if (c <= 0.0f) return 0.0f;
  return c <= 0.04045f ? c * (1.0f / 12.92f) : powf((c + 0.055f) * (1.0f / 1.055f), 2.4f);
}

__device__ __forceinline__ float linearToSrgb(float c) {
  if (c <= 0.0f) return 0.0f;
  return c <= 0.0031308f ? c * 12.92f : 1.055f * powf(c, 1.0f / 2.4f) - 0.055f;
}

__device__ __forceinline__ float smoothstep01(float edge0, float edge1, float x) {
  const float span = edge1 - edge0;
  if (fabsf(span) < 1e-6f) return x >= edge1 ? 1.0f : 0.0f;
  const float t = clamp01((x - edge0) / span);
  return t * t * (3.0f - 2.0f * t);
}

__device__ __forceinline__ uint32_t hash32(uint32_t x) {
  x ^= x >> 16; x *= 0x7FEB352Du;
  x ^= x >> 15; x *= 0x846CA68Bu;
  x ^= x >> 16; return x;
}

__device__ __forceinline__ float pixelNoise(uint32_t x, uint32_t y, uint32_t frame, uint32_t seed) {
  uint32_t h = hash32((x * 0x1B873593u) ^ hash32(y + 0x9E3779B9u) ^ hash32(frame * 0x85EBCA6Bu + seed));
  return (float)(h >> 8) * (1.0f / 8388608.0f) - 1.0f;
}

extern "C" __global__ void blurHorizontalKernel(const uchar4* __restrict__ src, float4* __restrict__ dst, int w, int h, int radius) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const unsigned long long rowBase = (unsigned long long)y * w;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  for (int i = -radius; i <= radius; ++i) {
    const int xx = min(max(x + i, 0), w - 1);
    const uchar4 s = src[rowBase + xx];
    const float k = c_kernel[i + radius];
    acc.x += s.x * k; acc.y += s.y * k; acc.z += s.z * k; acc.w += s.w * k;
  }
  dst[rowBase + x] = acc;
}

extern "C" __global__ void blurVerticalKernel(const float4* __restrict__ src, uchar4* __restrict__ dst, int w, int h, int radius) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  for (int i = -radius; i <= radius; ++i) {
    const int yy = min(max(y + i, 0), h - 1);
    const float4 s = src[(unsigned long long)yy * w + x];
    const float k = c_kernel[i + radius];
    acc.x += s.x * k; acc.y += s.y * k; acc.z += s.z * k; acc.w += s.w * k;
  }
  dst[(unsigned long long)y * w + x] = make_uchar4(
      (unsigned char)fminf(255.0f, acc.x + 0.5f),
      (unsigned char)fminf(255.0f, acc.y + 0.5f),
      (unsigned char)fminf(255.0f, acc.z + 0.5f),
      (unsigned char)fminf(255.0f, acc.w + 0.5f));
}

extern "C" __global__ void gradeKernel(uchar4* __restrict__ buf, FrameParamsPod p, float expGain, float invGamma) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= p.width || y >= p.height) return;
  const unsigned long long idx = (unsigned long long)y * p.width + x;
  const uchar4 in = buf[idx];
  float r = in.x * (1.0f / 255.0f);
  float g = in.y * (1.0f / 255.0f);
  float b = in.z * (1.0f / 255.0f);
  float a = in.w * (1.0f / 255.0f);

  if (p.exposure != 0.0f) {
    r = linearToSrgb(clamp01(srgbToLinear(r) * expGain));
    g = linearToSrgb(clamp01(srgbToLinear(g) * expGain));
    b = linearToSrgb(clamp01(srgbToLinear(b) * expGain));
  }
  r = (r + p.brightness - 0.5f) * p.contrast + 0.5f;
  g = (g + p.brightness - 0.5f) * p.contrast + 0.5f;
  b = (b + p.brightness - 0.5f) * p.contrast + 0.5f;
  const float luma = 0.2126f * r + 0.7152f * g + 0.0722f * b;
  r = clamp01(luma + (r - luma) * p.saturation);
  g = clamp01(luma + (g - luma) * p.saturation);
  b = clamp01(luma + (b - luma) * p.saturation);
  if (p.gamma != 1.0f) {
    r = powf(r, invGamma); g = powf(g, invGamma); b = powf(b, invGamma);
  }
  if (p.vignette > 0.0f) {
    const float nx = (((float)x + 0.5f) / (float)p.width) * 2.0f - 1.0f;
    const float ny = (((float)y + 0.5f) / (float)p.height) * 2.0f - 1.0f;
    const float dist = sqrtf((nx * nx + ny * ny) * 0.5f);
    const float v = 1.0f - p.vignette * smoothstep01(0.3f, 1.0f, dist);
    r *= v; g *= v; b *= v;
  }
  if (p.grain > 0.0f) {
    const float n = pixelNoise((uint32_t)x, (uint32_t)y, (uint32_t)p.frameNumber, p.seed) * p.grain * 0.1f;
    r += n; g += n; b += n;
  }
  if (p.opacity != 1.0f) a = clamp01(a * p.opacity);
  buf[idx] = make_uchar4(toByte(r), toByte(g), toByte(b), (unsigned char)(clamp01(a) * 255.0f + 0.5f));
}

extern "C" __global__ void rgba8ToFloatKernel(const uchar4* __restrict__ src, float4* __restrict__ dst, int w, int h) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const unsigned long long idx = (unsigned long long)y * w + x;
  const uchar4 s = src[idx];
  dst[idx] = make_float4(srgbToLinear(s.x * (1.0f / 255.0f)), srgbToLinear(s.y * (1.0f / 255.0f)), srgbToLinear(s.z * (1.0f / 255.0f)), s.w * (1.0f / 255.0f));
}

extern "C" __global__ void floatToRgba8Kernel(const float4* __restrict__ src, uchar4* __restrict__ dst, int w, int h) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const unsigned long long idx = (unsigned long long)y * w + x;
  const float4 s = src[idx];
  dst[idx] = make_uchar4(toByte(linearToSrgb(clamp01(s.x))), toByte(linearToSrgb(clamp01(s.y))), toByte(linearToSrgb(clamp01(s.z))), toByte(s.w));
}

__device__ __forceinline__ void readLutSample(const float* lut, int N, int ix, int iy, int iz, float* out) {
  const unsigned long long idx = ((unsigned long long)iz * N * N + (unsigned long long)iy * N + (unsigned long long)ix) * 3ULL;
  out[0] = lut[idx]; out[1] = lut[idx + 1ULL]; out[2] = lut[idx + 2ULL];
}

extern "C" __global__ void pixelOpFloatKernel(float4* __restrict__ buf, int w, int h, int frameNumber, EffectNodeCmdPod cmd) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const unsigned long long idx = (unsigned long long)y * w + x;
  float4 p = buf[idx];
  float r = p.x, g = p.y, b = p.z, a = p.w;

  if (cmd.op == 1u) {
    const float exposureEv = cmd.params[0], brightness = cmd.params[1], contrast = cmd.params[2], saturation = cmd.params[3];
    const float gamma = cmd.params[4] > 0.01f ? cmd.params[4] : 1.0f;
    const float temp = cmd.params[5], tint = cmd.params[6], highlights = cmd.params[7], shadows = cmd.params[8], opacity = cmd.params[9];
    if (exposureEv != 0.0f) { float gn = exp2f(exposureEv); r *= gn; g *= gn; b *= gn; }
    if (temp != 0.0f || tint != 0.0f) { r *= (1.0f + temp * 0.25f + tint * 0.10f); g *= (1.0f - tint * 0.20f); b *= (1.0f - temp * 0.25f + tint * 0.10f); }
    if (highlights != 0.0f || shadows != 0.0f) {
      float l = clamp01(0.2126f * r + 0.7152f * g + 0.0722f * b);
      float lift = 1.0f + shadows * 0.5f * (1.0f - l) * (1.0f - l) + highlights * 0.5f * l * l;
      r *= lift; g *= lift; b *= lift;
    }
    r = (r + brightness - 0.18f) * contrast + 0.18f;
    g = (g + brightness - 0.18f) * contrast + 0.18f;
    b = (b + brightness - 0.18f) * contrast + 0.18f;
    if (saturation != 1.0f) {
      float luma = 0.2126f * r + 0.7152f * g + 0.0722f * b;
      r = luma + (r - luma) * saturation; g = luma + (g - luma) * saturation; b = luma + (b - luma) * saturation;
    }
    if (gamma != 1.0f) {
      float ig = 1.0f / gamma;
      r = r > 0.0f ? powf(r, ig) : 0.0f; g = g > 0.0f ? powf(g, ig) : 0.0f; b = b > 0.0f ? powf(b, ig) : 0.0f;
    }
    if ((cmd.flags & 2u) != 0u) { r = clamp01(r); g = clamp01(g); b = clamp01(b); }
    a = clamp01(a * opacity);
  } else if (cmd.op == 2u) {
    const float nr = cmd.params[0]*r + cmd.params[1]*g + cmd.params[2]*b;
    const float ng = cmd.params[3]*r + cmd.params[4]*g + cmd.params[5]*b;
    const float nb = cmd.params[6]*r + cmd.params[7]*g + cmd.params[8]*b;
    r = nr; g = ng; b = nb;
  } else if (cmd.op == 3u) {
    if (cmd.lutData != 0 && cmd.lutSize >= 2u && cmd.lutCount >= 3u * cmd.lutSize * cmd.lutSize * cmd.lutSize) {
      int N = (int)cmd.lutSize;
      float intensity = clamp01(cmd.params[0]);
      if (intensity > 0.0f) {
        float minR = cmd.params[1], minG = cmd.params[2], minB = cmd.params[3];
        float maxR = cmd.params[4] > minR ? cmd.params[4] : 1.0f;
        float maxG = cmd.params[5] > minG ? cmd.params[5] : 1.0f;
        float maxB = cmd.params[6] > minB ? cmd.params[6] : 1.0f;
        float nr = clamp01((r - minR) / (maxR - minR)) * (float)(N - 1);
        float ng = clamp01((g - minG) / (maxG - minG)) * (float)(N - 1);
        float nb = clamp01((b - minB) / (maxB - minB)) * (float)(N - 1);
        int x0 = min(max((int)floorf(nr), 0), N - 2), y0 = min(max((int)floorf(ng), 0), N - 2), z0 = min(max((int)floorf(nb), 0), N - 2);
        int x1 = x0 + 1, y1 = y0 + 1, z1 = z0 + 1;
        float fx = nr - x0, fy = ng - y0, fz = nb - z0;
        float c000[3], c111[3], ca[3], cb[3];
        readLutSample(cmd.lutData, N, x0, y0, z0, c000);
        readLutSample(cmd.lutData, N, x1, y1, z1, c111);
        float w0=0,w1=0,w2=0,w3=0;
        if (fx >= fy) {
          if (fy >= fz) { readLutSample(cmd.lutData,N,x1,y0,z0,ca); readLutSample(cmd.lutData,N,x1,y1,z0,cb); w0=1-fx;w1=fx-fy;w2=fy-fz;w3=fz; }
          else if (fx >= fz) { readLutSample(cmd.lutData,N,x1,y0,z0,ca); readLutSample(cmd.lutData,N,x1,y0,z1,cb); w0=1-fx;w1=fx-fz;w2=fz-fy;w3=fy; }
          else { readLutSample(cmd.lutData,N,x0,y0,z1,ca); readLutSample(cmd.lutData,N,x1,y0,z1,cb); w0=1-fz;w1=fz-fx;w2=fx-fy;w3=fy; }
        } else {
          if (fz > fy) { readLutSample(cmd.lutData,N,x0,y0,z1,ca); readLutSample(cmd.lutData,N,x0,y1,z1,cb); w0=1-fz;w1=fz-fy;w2=fy-fx;w3=fx; }
          else if (fz > fx) { readLutSample(cmd.lutData,N,x0,y1,z0,ca); readLutSample(cmd.lutData,N,x0,y1,z1,cb); w0=1-fy;w1=fy-fz;w2=fz-fx;w3=fx; }
          else { readLutSample(cmd.lutData,N,x0,y1,z0,ca); readLutSample(cmd.lutData,N,x1,y1,z0,cb); w0=1-fy;w1=fy-fx;w2=fx-fz;w3=fz; }
        }
        r += (w0*c000[0] + w1*ca[0] + w2*cb[0] + w3*c111[0] - r) * intensity;
        g += (w0*c000[1] + w1*ca[1] + w2*cb[1] + w3*c111[1] - g) * intensity;
        b += (w0*c000[2] + w1*ca[2] + w2*cb[2] + w3*c111[2] - b) * intensity;
      }
    }
  } else if (cmd.op == 7u) {
    float kr=cmd.params[0], kg=cmd.params[1], kb=cmd.params[2];
    float sim = cmd.params[3] > 0.005f ? cmd.params[3] : 0.005f;
    float sm = cmd.params[4] > 0.005f ? cmd.params[4] : 0.005f;
    float despill = clamp01(cmd.params[5]);
    float dist = sqrtf((r-kr)*(r-kr) + (g-kg)*(g-kg) + (b-kb)*(b-kb));
    a *= smoothstep01(sim, sim + sm, dist);
    if (despill > 0.0f) {
      if (kg >= kr && kg >= kb) { float m = 0.5f*(r+b); if (g > m) g -= (g - m)*despill; }
      else if (kb >= kr && kb >= kg) { float m = 0.5f*(r+g); if (b > m) b -= (b - m)*despill; }
    }
  } else if (cmd.op == 8u) {
    float vig = clamp01(cmd.params[0]), gr = cmd.params[1], op = cmd.params[2] > 0.0f ? cmd.params[2] : 1.0f;
    uint32_t seed = (uint32_t)cmd.params[3] ^ 0x9E3779B9u;
    if (vig > 0.0f) {
      float nx = (((float)x + 0.5f) / (float)w) * 2.0f - 1.0f;
      float ny = (((float)y + 0.5f) / (float)h) * 2.0f - 1.0f;
      float v = 1.0f - vig * smoothstep01(0.3f, 1.0f, sqrtf((nx*nx + ny*ny)*0.5f));
      r *= v; g *= v; b *= v;
    }
    if (gr > 0.0f) {
      float n = pixelNoise((uint32_t)x, (uint32_t)y, (uint32_t)frameNumber, seed) * gr * 0.06f;
      r += n; g += n; b += n;
    }
    a = clamp01(a * op);
  } else if (cmd.op == 9u) {
    float s = cmd.params[0] > 0.0f ? cmd.params[0] : 1.0f;
    float xr = max(r * s, 0.0f), xg = max(g * s, 0.0f), xb = max(b * s, 0.0f);
    r = clamp01((xr * (2.51f * xr + 0.03f)) / (xr * (2.43f * xr + 0.59f) + 0.14f));
    g = clamp01((xg * (2.51f * xg + 0.03f)) / (xg * (2.43f * xg + 0.59f) + 0.14f));
    b = clamp01((xb * (2.51f * xb + 0.03f)) / (xb * (2.43f * xb + 0.59f) + 0.14f));
  }

  buf[idx] = make_float4(r, g, b, a);
}

extern "C" __global__ void blurHorizontalFloatKernel(const float4* __restrict__ src, float4* __restrict__ dst, int w, int h, int radius) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const unsigned long long rowBase = (unsigned long long)y * w;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  for (int i = -radius; i <= radius; ++i) {
    const int xx = min(max(x + i, 0), w - 1);
    const float4 s = src[rowBase + xx];
    const float k = c_kernel[i + radius];
    acc.x += s.x * k; acc.y += s.y * k; acc.z += s.z * k; acc.w += s.w * k;
  }
  dst[rowBase + x] = acc;
}

extern "C" __global__ void blurVerticalFloatKernel(const float4* __restrict__ src, float4* __restrict__ dst, const float4* __restrict__ alphaSrc, int w, int h, int radius, int preserveAlpha) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const unsigned long long idx = (unsigned long long)y * w + x;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  for (int i = -radius; i <= radius; ++i) {
    const int yy = min(max(y + i, 0), h - 1);
    const float4 s = src[(unsigned long long)yy * w + x];
    const float k = c_kernel[i + radius];
    acc.x += s.x * k; acc.y += s.y * k; acc.z += s.z * k; acc.w += s.w * k;
  }
  if (preserveAlpha && alphaSrc != 0) acc.w = alphaSrc[idx].w;
  dst[idx] = acc;
}

extern "C" __global__ void directionalBlurFloatKernel(const float4* __restrict__ src, float4* __restrict__ dst, int w, int h, float dx, float dy, int steps) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  float4 acc = make_float4(0.0f, 0.0f, 0.0f, 0.0f);
  const float invSteps = 1.0f / (float)steps;
  for (int s = 0; s < steps; ++s) {
    const float t = ((float)s / (float)(steps - 1)) * 2.0f - 1.0f;
    const float fx = clampRange((float)x + dx * t, 0.0f, (float)(w - 1));
    const float fy = clampRange((float)y + dy * t, 0.0f, (float)(h - 1));
    const int x0 = (int)floorf(fx), y0 = (int)floorf(fy);
    const int x1 = min(x0 + 1, w - 1), y1 = min(y0 + 1, h - 1);
    const float tx = fx - (float)x0, ty = fy - (float)y0;
    const float4 p00 = src[(unsigned long long)y0 * w + x0];
    const float4 p10 = src[(unsigned long long)y0 * w + x1];
    const float4 p01 = src[(unsigned long long)y1 * w + x0];
    const float4 p11 = src[(unsigned long long)y1 * w + x1];
    const float w00 = (1.0f - tx) * (1.0f - ty), w10 = tx * (1.0f - ty), w01 = (1.0f - tx) * ty, w11 = tx * ty;
    acc.x += p00.x*w00 + p10.x*w10 + p01.x*w01 + p11.x*w11;
    acc.y += p00.y*w00 + p10.y*w10 + p01.y*w01 + p11.y*w11;
    acc.z += p00.z*w00 + p10.z*w10 + p01.z*w01 + p11.z*w11;
    acc.w += p00.w*w00 + p10.w*w10 + p01.w*w01 + p11.w*w11;
  }
  dst[(unsigned long long)y * w + x] = make_float4(acc.x*invSteps, acc.y*invSteps, acc.z*invSteps, acc.w*invSteps);
}

extern "C" __global__ void glowExtractKernel(const float4* __restrict__ src, float4* __restrict__ ext, int w, int h, float threshold) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const unsigned long long idx = (unsigned long long)y * w + x;
  const float4 p = src[idx];
  const float luma = 0.2126f * p.x + 0.7152f * p.y + 0.0722f * p.z;
  const float scale = luma > threshold ? (luma - threshold) / fmaxf(luma, 1e-5f) : 0.0f;
  ext[idx] = make_float4(p.x * scale, p.y * scale, p.z * scale, 0.0f);
}

extern "C" __global__ void glowCompositeKernel(float4* __restrict__ dst, const float4* __restrict__ glow, int w, int h, float intensity) {
  const int x = blockIdx.x * blockDim.x + threadIdx.x;
  const int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x >= w || y >= h) return;
  const unsigned long long idx = (unsigned long long)y * w + x;
  float4 p = dst[idx];
  const float4 g = glow[idx];
  p.x += g.x * intensity; p.y += g.y * intensity; p.z += g.z * intensity;
  dst[idx] = p;
}
)CUDA";

struct DynContext {
  std::mutex mutex;
  CudaApi api;
  bool initialised = false;
  CUdevice device = 0;
  CUcontext context = nullptr;
  CUstream stream = nullptr;
  CUmodule module = nullptr;
  CUdeviceptr kernelConst = 0;

  CUfunction fnBlurH = nullptr;
  CUfunction fnBlurV = nullptr;
  CUfunction fnGrade = nullptr;
  CUfunction fnRgba8ToF = nullptr;
  CUfunction fnFToRgba8 = nullptr;
  CUfunction fnPixelOpF = nullptr;
  CUfunction fnBlurHF = nullptr;
  CUfunction fnBlurVF = nullptr;
  CUfunction fnDirBlurF = nullptr;
  CUfunction fnGlowExt = nullptr;
  CUfunction fnGlowComp = nullptr;

  CUdeviceptr frameBuf = 0; size_t frameCap = 0;
  CUdeviceptr scratchBuf = 0; size_t scratchCap = 0;
  CUdeviceptr floatBuf = 0; size_t floatCap = 0;
  CUdeviceptr auxBuf = 0; size_t auxCap = 0;
  CUdeviceptr lutBuf = 0; size_t lutCap = 0;

  char devName[256] = {0};
  int major = 0;
  int minor = 0;
  int mp = 0;
  int driverVer = 0;
};

DynContext& dctx() {
  static DynContext* instance = new DynContext();
  return *instance;
}

bool EnsureApiLoaded(DynContext& c, char* err, size_t cap) {
  if (c.api.loaded) return true;
  c.api.nvcuda = LoadLibraryA("nvcuda.dll");
  if (!c.api.nvcuda) {
    setError(err, cap, "nvcuda.dll not found on host");
    return false;
  }
  c.api.nvrtc = LoadNvrtcDll();
  if (!c.api.nvrtc) {
    setError(err, cap, "nvrtc64_120_0.dll not found (install torch+cu128 or nvidia-cuda-nvrtc-cu12)");
    return false;
  }

  HMODULE n = c.api.nvcuda;
  HMODULE r = c.api.nvrtc;
  bool ok = true;
  ok &= LoadSym(n, "cuInit", c.api.cuInit);
  ok &= LoadSym(n, "cuDriverGetVersion", c.api.cuDriverGetVersion);
  ok &= LoadSym(n, "cuDeviceGetCount", c.api.cuDeviceGetCount);
  ok &= LoadSym(n, "cuDeviceGet", c.api.cuDeviceGet);
  ok &= LoadSym(n, "cuDeviceGetName", c.api.cuDeviceGetName);
  ok &= LoadSym(n, "cuDeviceTotalMem_v2", c.api.cuDeviceTotalMem);
  ok &= LoadSym(n, "cuDeviceGetAttribute", c.api.cuDeviceGetAttribute);
  ok &= LoadSym(n, "cuCtxCreate_v2", c.api.cuCtxCreate);
  ok &= LoadSym(n, "cuCtxSetCurrent", c.api.cuCtxSetCurrent);
  ok &= LoadSym(n, "cuMemGetInfo_v2", c.api.cuMemGetInfo);
  ok &= LoadSym(n, "cuMemAlloc_v2", c.api.cuMemAlloc);
  ok &= LoadSym(n, "cuMemFree_v2", c.api.cuMemFree);
  ok &= LoadSym(n, "cuMemcpyHtoDAsync_v2", c.api.cuMemcpyHtoDAsync);
  ok &= LoadSym(n, "cuMemcpyDtoHAsync_v2", c.api.cuMemcpyDtoHAsync);
  ok &= LoadSym(n, "cuMemcpyDtoDAsync_v2", c.api.cuMemcpyDtoDAsync);
  ok &= LoadSym(n, "cuStreamCreate", c.api.cuStreamCreate);
  ok &= LoadSym(n, "cuStreamDestroy_v2", c.api.cuStreamDestroy);
  ok &= LoadSym(n, "cuStreamSynchronize", c.api.cuStreamSynchronize);
  ok &= LoadSym(n, "cuModuleLoadDataEx", c.api.cuModuleLoadDataEx);
  ok &= LoadSym(n, "cuModuleUnload", c.api.cuModuleUnload);
  ok &= LoadSym(n, "cuModuleGetFunction", c.api.cuModuleGetFunction);
  ok &= LoadSym(n, "cuModuleGetGlobal_v2", c.api.cuModuleGetGlobal);
  ok &= LoadSym(n, "cuLaunchKernel", c.api.cuLaunchKernel);
  LoadSym(n, "cuGetErrorString", c.api.cuGetErrorString);

  ok &= LoadSym(r, "nvrtcCreateProgram", c.api.nvrtcCreateProgram);
  ok &= LoadSym(r, "nvrtcDestroyProgram", c.api.nvrtcDestroyProgram);
  ok &= LoadSym(r, "nvrtcCompileProgram", c.api.nvrtcCompileProgram);
  ok &= LoadSym(r, "nvrtcGetPTXSize", c.api.nvrtcGetPTXSize);
  ok &= LoadSym(r, "nvrtcGetPTX", c.api.nvrtcGetPTX);
  ok &= LoadSym(r, "nvrtcGetProgramLogSize", c.api.nvrtcGetProgramLogSize);
  ok &= LoadSym(r, "nvrtcGetProgramLog", c.api.nvrtcGetProgramLog);
  LoadSym(r, "nvrtcGetErrorString", c.api.nvrtcGetErrorString);

  if (!ok) {
    setError(err, cap, "Failed resolving CUDA Driver / NVRTC entry points");
    return false;
  }
  c.api.loaded = true;
  return true;
}

#define CU_CHECK(call)                                                     \
  do {                                                                     \
    CUresult cr_ = (call);                                                 \
    if (cr_ != CUDA_SUCCESS) {                                             \
      const char* es = nullptr;                                            \
      if (c.api.cuGetErrorString) c.api.cuGetErrorString(cr_, &es);        \
      char msg_[256];                                                      \
      std::snprintf(msg_, sizeof(msg_), "%s failed (%d: %s)", #call, cr_, es ? es : "err"); \
      setError(err, errCap, msg_);                                         \
      return false;                                                        \
    }                                                                      \
  } while (0)

bool CompilePtx(DynContext& c, std::string& outPtx, char* err, size_t errCap) {
  const char* archCandidates[] = {
      "--gpu-architecture=compute_120",
      "--gpu-architecture=compute_89",
      "--gpu-architecture=compute_80",
      "--gpu-architecture=compute_75",
  };

  std::string lastLog;
  for (const char* archFlag : archCandidates) {
    nvrtcProgram prog = nullptr;
    nvrtcResult r0 = c.api.nvrtcCreateProgram(&prog, kCosmicKernelSource, "cosmic_kernels.cu", 0, nullptr, nullptr);
    if (r0 != NVRTC_SUCCESS || !prog) {
      setError(err, errCap, "nvrtcCreateProgram failed");
      return false;
    }
    const char* opts[] = {archFlag};
    nvrtcResult r1 = c.api.nvrtcCompileProgram(prog, 1, opts);
    if (r1 == NVRTC_SUCCESS) {
      size_t ptxSize = 0;
      c.api.nvrtcGetPTXSize(prog, &ptxSize);
      outPtx.resize(ptxSize);
      c.api.nvrtcGetPTX(prog, outPtx.data());
      c.api.nvrtcDestroyProgram(&prog);
      return true;
    }
    size_t logSize = 0;
    c.api.nvrtcGetProgramLogSize(prog, &logSize);
    if (logSize > 1) {
      lastLog.resize(logSize);
      c.api.nvrtcGetProgramLog(prog, lastLog.data());
    } else if (c.api.nvrtcGetErrorString) {
      lastLog = c.api.nvrtcGetErrorString(r1);
    }
    c.api.nvrtcDestroyProgram(&prog);
  }
  setError(err, errCap, lastLog.empty() ? "NVRTC PTX compile failed" : lastLog.c_str());
  return false;
}

bool InitLocked(DynContext& c, int ordinal, char* err, size_t errCap) {
  if (c.initialised) {
    c.api.cuCtxSetCurrent(c.context);
    return true;
  }
  if (!EnsureApiLoaded(c, err, errCap)) return false;

  CU_CHECK(c.api.cuInit(0));
  int count = 0;
  CU_CHECK(c.api.cuDeviceGetCount(&count));
  if (count <= 0) {
    setError(err, errCap, "No CUDA device detected");
    return false;
  }
  if (ordinal < 0) {
    const char* env = std::getenv("COSMIC_CUDA_DEVICE");
    ordinal = (env && *env) ? std::atoi(env) : 0;
  }
  if (ordinal < 0 || ordinal >= count) ordinal = 0;

  CU_CHECK(c.api.cuDeviceGet(&c.device, ordinal));
  CU_CHECK(c.api.cuDeviceGetName(c.devName, sizeof(c.devName), c.device));
  c.api.cuDeviceGetAttribute(&c.major, CU_DEVICE_ATTRIBUTE_COMPUTE_CAPABILITY_MAJOR, c.device);
  c.api.cuDeviceGetAttribute(&c.minor, CU_DEVICE_ATTRIBUTE_COMPUTE_CAPABILITY_MINOR, c.device);
  c.api.cuDeviceGetAttribute(&c.mp, CU_DEVICE_ATTRIBUTE_MULTIPROCESSOR_COUNT, c.device);
  c.api.cuDriverGetVersion(&c.driverVer);

  CU_CHECK(c.api.cuCtxCreate(&c.context, 0, c.device));
  CU_CHECK(c.api.cuStreamCreate(&c.stream, CU_STREAM_NON_BLOCKING));

  std::string ptx;
  if (!CompilePtx(c, ptx, err, errCap)) return false;

  CU_CHECK(c.api.cuModuleLoadDataEx(&c.module, ptx.data(), 0, nullptr, nullptr));
  size_t kConstBytes = 0;
  CU_CHECK(c.api.cuModuleGetGlobal(&c.kernelConst, &kConstBytes, c.module, "c_kernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnBlurH, c.module, "blurHorizontalKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnBlurV, c.module, "blurVerticalKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnGrade, c.module, "gradeKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnRgba8ToF, c.module, "rgba8ToFloatKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnFToRgba8, c.module, "floatToRgba8Kernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnPixelOpF, c.module, "pixelOpFloatKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnBlurHF, c.module, "blurHorizontalFloatKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnBlurVF, c.module, "blurVerticalFloatKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnDirBlurF, c.module, "directionalBlurFloatKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnGlowExt, c.module, "glowExtractKernel"));
  CU_CHECK(c.api.cuModuleGetFunction(&c.fnGlowComp, c.module, "glowCompositeKernel"));

  c.initialised = true;
  return true;
}

bool EnsureDevBuf(DynContext& c, CUdeviceptr& ptr, size_t& capBytes, size_t needed, char* err, size_t errCap) {
  if (needed <= capBytes && ptr != 0) return true;
  if (ptr != 0) {
    c.api.cuMemFree(ptr);
    ptr = 0;
    capBytes = 0;
  }
  CU_CHECK(c.api.cuMemAlloc(&ptr, needed));
  capBytes = needed;
  return true;
}

bool UploadBlurKernel(DynContext& c, const float* weights, int radius, char* err, size_t errCap) {
  const size_t bytes = sizeof(float) * static_cast<size_t>(2 * radius + 1);
  CU_CHECK(c.api.cuMemcpyHtoDAsync(c.kernelConst, weights, bytes, c.stream));
  return true;
}

bool Launch2D(DynContext& c, CUfunction fn, int w, int h, void** args, char* err, size_t errCap) {
  const unsigned gx = static_cast<unsigned>((w + 31) / 32);
  const unsigned gy = static_cast<unsigned>((h + 7) / 8);
  CU_CHECK(c.api.cuLaunchKernel(fn, gx, gy, 1, 32, 8, 1, 0, c.stream, args, nullptr));
  return true;
}

bool RunEffectGraphFloatDevice(DynContext& c, CUdeviceptr devFloat, int32_t width, int32_t height,
                               int32_t frameNumber, const EffectNodeCmd* nodes, size_t nodeCount,
                               char* err, size_t errCap) {
  if (nodeCount == 0 || nodes == nullptr) return true;
  const size_t floatBytes = static_cast<size_t>(width) * static_cast<size_t>(height) * sizeof(float) * 4u;

  for (size_t i = 0; i < nodeCount; ++i) {
    EffectNodeCmd cmd = nodes[i];
    if ((cmd.flags & kEffectFlagEnabled) == 0u) continue;

    if (cmd.op == EffectOpType::Lut3DTetrahedral) {
      if (cmd.lutData == nullptr || cmd.lutSize < 2u || cmd.lutCount == 0u) continue;
      const size_t lutBytes = static_cast<size_t>(cmd.lutCount) * sizeof(float);
      if (!EnsureDevBuf(c, c.lutBuf, c.lutCap, lutBytes, err, errCap)) return false;
      CU_CHECK(c.api.cuMemcpyHtoDAsync(c.lutBuf, cmd.lutData, lutBytes, c.stream));
      cmd.lutData = reinterpret_cast<const float*>(c.lutBuf);
      void* args[] = {&devFloat, &width, &height, &frameNumber, &cmd};
      if (!Launch2D(c, c.fnPixelOpF, width, height, args, err, errCap)) return false;
    } else if (cmd.op == EffectOpType::SeparableGaussianBlur) {
      const float sigmaX = cmd.params[0];
      const float sigmaY = cmd.params[1] > 0.0f ? cmd.params[1] : sigmaX;
      int preserveAlpha = cmd.params[2] >= 0.5f ? 1 : 0;
      float kx[kMaxBlurTaps], ky[kMaxBlurTaps];
      int rx = buildGaussianKernel(sigmaX, kx);
      int ry = buildGaussianKernel(sigmaY, ky);
      if (rx == 0 && ry == 0) continue;
      if (!EnsureDevBuf(c, c.scratchBuf, c.scratchCap, floatBytes, err, errCap)) return false;
      if (preserveAlpha && !EnsureDevBuf(c, c.auxBuf, c.auxCap, floatBytes, err, errCap)) return false;
      if (preserveAlpha) CU_CHECK(c.api.cuMemcpyDtoDAsync(c.auxBuf, devFloat, floatBytes, c.stream));

      if (rx > 0 && ry > 0) {
        if (!UploadBlurKernel(c, kx, rx, err, errCap)) return false;
        void* ah[] = {&devFloat, &c.scratchBuf, &width, &height, &rx};
        if (!Launch2D(c, c.fnBlurHF, width, height, ah, err, errCap)) return false;
        if (!UploadBlurKernel(c, ky, ry, err, errCap)) return false;
        CUdeviceptr nullAux = 0;
        CUdeviceptr alphaSrc = preserveAlpha ? c.auxBuf : nullAux;
        void* av[] = {&c.scratchBuf, &devFloat, &alphaSrc, &width, &height, &ry, &preserveAlpha};
        if (!Launch2D(c, c.fnBlurVF, width, height, av, err, errCap)) return false;
      } else if (rx > 0) {
        if (!UploadBlurKernel(c, kx, rx, err, errCap)) return false;
        void* ah[] = {&devFloat, &c.scratchBuf, &width, &height, &rx};
        if (!Launch2D(c, c.fnBlurHF, width, height, ah, err, errCap)) return false;
        CU_CHECK(c.api.cuMemcpyDtoDAsync(devFloat, c.scratchBuf, floatBytes, c.stream));
      } else {
        CU_CHECK(c.api.cuMemcpyDtoDAsync(c.scratchBuf, devFloat, floatBytes, c.stream));
        if (!UploadBlurKernel(c, ky, ry, err, errCap)) return false;
        CUdeviceptr nullAux = 0;
        CUdeviceptr alphaSrc = preserveAlpha ? c.auxBuf : nullAux;
        void* av[] = {&c.scratchBuf, &devFloat, &alphaSrc, &width, &height, &ry, &preserveAlpha};
        if (!Launch2D(c, c.fnBlurVF, width, height, av, err, errCap)) return false;
      }
    } else if (cmd.op == EffectOpType::DirectionalBlur) {
      const float angleDeg = cmd.params[0];
      const float lengthPx = cmd.params[1];
      int steps = std::max(3, std::min(65, cmd.params[2] >= 3.0f ? static_cast<int>(cmd.params[2]) : 15));
      if (lengthPx <= 0.25f) continue;
      if (!EnsureDevBuf(c, c.scratchBuf, c.scratchCap, floatBytes, err, errCap)) return false;
      CU_CHECK(c.api.cuMemcpyDtoDAsync(c.scratchBuf, devFloat, floatBytes, c.stream));
      const float rad = angleDeg * 0.017453292519943295f;
      float dx = std::cos(rad) * (lengthPx * 0.5f);
      float dy = std::sin(rad) * (lengthPx * 0.5f);
      void* args[] = {&c.scratchBuf, &devFloat, &width, &height, &dx, &dy, &steps};
      if (!Launch2D(c, c.fnDirBlurF, width, height, args, err, errCap)) return false;
    } else if (cmd.op == EffectOpType::GlowBloom) {
      float threshold = cmd.params[0];
      const float sigma = cmd.params[1] > 0.05f ? cmd.params[1] : 6.0f;
      float intensity = std::max(0.0f, cmd.params[2]);
      float kernel[kMaxBlurTaps];
      int radius = buildGaussianKernel(sigma, kernel);
      if (intensity <= 0.0f || radius <= 0) continue;
      if (!EnsureDevBuf(c, c.scratchBuf, c.scratchCap, floatBytes, err, errCap) ||
          !EnsureDevBuf(c, c.auxBuf, c.auxCap, floatBytes, err, errCap)) return false;
      void* ae[] = {&devFloat, &c.auxBuf, &width, &height, &threshold};
      if (!Launch2D(c, c.fnGlowExt, width, height, ae, err, errCap)) return false;
      if (!UploadBlurKernel(c, kernel, radius, err, errCap)) return false;
      void* ah[] = {&c.auxBuf, &c.scratchBuf, &width, &height, &radius};
      if (!Launch2D(c, c.fnBlurHF, width, height, ah, err, errCap)) return false;
      CUdeviceptr nullAux = 0;
      int noPreserve = 0;
      void* av[] = {&c.scratchBuf, &c.auxBuf, &nullAux, &width, &height, &radius, &noPreserve};
      if (!Launch2D(c, c.fnBlurVF, width, height, av, err, errCap)) return false;
      void* ac[] = {&devFloat, &c.auxBuf, &width, &height, &intensity};
      if (!Launch2D(c, c.fnGlowComp, width, height, ac, err, errCap)) return false;
    } else {
      void* args[] = {&devFloat, &width, &height, &frameNumber, &cmd};
      if (!Launch2D(c, c.fnPixelOpF, width, height, args, err, errCap)) return false;
    }
  }
  return true;
}

}  // namespace

bool gpuInit(int deviceOrdinal, char* err, size_t errCap) {
  DynContext& c = dctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  return InitLocked(c, deviceOrdinal, err, errCap);
}

bool gpuProcessFrame(uint8_t* rgba, size_t byteLength, const FrameParams& p, char* err, size_t errCap) {
  if (rgba == nullptr || p.width <= 0 || p.height <= 0 || p.width > kMaxDimension || p.height > kMaxDimension) {
    setError(err, errCap, "gpuProcessFrame: invalid frame geometry");
    return false;
  }
  const size_t pixelCount = static_cast<size_t>(p.width) * static_cast<size_t>(p.height);
  const size_t frameBytes = pixelCount * 4u;
  if (byteLength != frameBytes) {
    setError(err, errCap, "gpuProcessFrame: buffer length mismatch");
    return false;
  }

  DynContext& c = dctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!InitLocked(c, -1, err, errCap)) return false;
  if (!EnsureDevBuf(c, c.frameBuf, c.frameCap, frameBytes, err, errCap)) return false;

  float kernel[kMaxBlurTaps];
  int radius = buildGaussianKernel(p.blurSigma, kernel);
  if (radius > 0 && !EnsureDevBuf(c, c.scratchBuf, c.scratchCap, pixelCount * sizeof(float) * 4u, err, errCap)) {
    return false;
  }

  CU_CHECK(c.api.cuMemcpyHtoDAsync(c.frameBuf, rgba, frameBytes, c.stream));

  int w = p.width, h = p.height;
  if (radius > 0) {
    if (!UploadBlurKernel(c, kernel, radius, err, errCap)) return false;
    void* ah[] = {&c.frameBuf, &c.scratchBuf, &w, &h, &radius};
    if (!Launch2D(c, c.fnBlurH, w, h, ah, err, errCap)) return false;
    void* av[] = {&c.scratchBuf, &c.frameBuf, &w, &h, &radius};
    if (!Launch2D(c, c.fnBlurV, w, h, av, err, errCap)) return false;
  }

  if (!isGradeIdentity(p)) {
    FrameParams paramsCopy = p;
    float expGain = std::exp2(p.exposure);
    float invGamma = 1.0f / std::max(p.gamma, 0.01f);
    void* ag[] = {&c.frameBuf, &paramsCopy, &expGain, &invGamma};
    if (!Launch2D(c, c.fnGrade, w, h, ag, err, errCap)) return false;
  }

  CU_CHECK(c.api.cuMemcpyDtoHAsync(rgba, c.frameBuf, frameBytes, c.stream));
  CU_CHECK(c.api.cuStreamSynchronize(c.stream));
  return true;
}

bool gpuProcessEffectGraphRGBA8(uint8_t* rgba8, size_t byteLength, int32_t width, int32_t height,
                                int32_t frameNumber, const EffectNodeCmd* nodes, size_t nodeCount,
                                char* err, size_t errCap) {
  if (rgba8 == nullptr || width <= 0 || height <= 0 || width > kMaxDimension || height > kMaxDimension) {
    setError(err, errCap, "gpuProcessEffectGraphRGBA8: invalid frame geometry");
    return false;
  }
  if (nodeCount == 0 || nodes == nullptr) return true;
  const size_t pixelCount = static_cast<size_t>(width) * static_cast<size_t>(height);
  const size_t frameBytes = pixelCount * 4u;
  if (byteLength != frameBytes) {
    setError(err, errCap, "gpuProcessEffectGraphRGBA8: buffer length mismatch");
    return false;
  }

  DynContext& c = dctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!InitLocked(c, -1, err, errCap)) return false;
  if (!EnsureDevBuf(c, c.frameBuf, c.frameCap, frameBytes, err, errCap)) return false;
  if (!EnsureDevBuf(c, c.floatBuf, c.floatCap, pixelCount * sizeof(float) * 4u, err, errCap)) return false;

  CU_CHECK(c.api.cuMemcpyHtoDAsync(c.frameBuf, rgba8, frameBytes, c.stream));
  void* a2f[] = {&c.frameBuf, &c.floatBuf, &width, &height};
  if (!Launch2D(c, c.fnRgba8ToF, width, height, a2f, err, errCap)) return false;

  if (!RunEffectGraphFloatDevice(c, c.floatBuf, width, height, frameNumber, nodes, nodeCount, err, errCap)) {
    return false;
  }

  void* f2a[] = {&c.floatBuf, &c.frameBuf, &width, &height};
  if (!Launch2D(c, c.fnFToRgba8, width, height, f2a, err, errCap)) return false;
  CU_CHECK(c.api.cuMemcpyDtoHAsync(rgba8, c.frameBuf, frameBytes, c.stream));
  CU_CHECK(c.api.cuStreamSynchronize(c.stream));
  return true;
}

bool gpuProcessEffectGraphRGBA32F(float* rgba32f, size_t floatCount, int32_t width, int32_t height,
                                  int32_t frameNumber, const EffectNodeCmd* nodes, size_t nodeCount,
                                  char* err, size_t errCap) {
  if (rgba32f == nullptr || width <= 0 || height <= 0 || width > kMaxDimension || height > kMaxDimension) {
    setError(err, errCap, "gpuProcessEffectGraphRGBA32F: invalid frame geometry");
    return false;
  }
  if (nodeCount == 0 || nodes == nullptr) return true;
  const size_t pixelCount = static_cast<size_t>(width) * static_cast<size_t>(height);
  if (floatCount != pixelCount * 4u) {
    setError(err, errCap, "gpuProcessEffectGraphRGBA32F: buffer length mismatch");
    return false;
  }

  DynContext& c = dctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!InitLocked(c, -1, err, errCap)) return false;
  const size_t floatBytes = floatCount * sizeof(float);
  if (!EnsureDevBuf(c, c.floatBuf, c.floatCap, floatBytes, err, errCap)) return false;

  CU_CHECK(c.api.cuMemcpyHtoDAsync(c.floatBuf, rgba32f, floatBytes, c.stream));
  if (!RunEffectGraphFloatDevice(c, c.floatBuf, width, height, frameNumber, nodes, nodeCount, err, errCap)) {
    return false;
  }
  CU_CHECK(c.api.cuMemcpyDtoHAsync(rgba32f, c.floatBuf, floatBytes, c.stream));
  CU_CHECK(c.api.cuStreamSynchronize(c.stream));
  return true;
}

bool gpuQueryDevice(DeviceInfo* out, char* err, size_t errCap) {
  if (!out) return false;
  std::memset(out, 0, sizeof(*out));
  DynContext& c = dctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!InitLocked(c, -1, err, errCap)) return false;

  size_t freeBytes = 0, totalBytes = 0;
  CU_CHECK(c.api.cuMemGetInfo(&freeBytes, &totalBytes));

  std::snprintf(out->name, sizeof(out->name), "%s", c.devName);
  out->available = 1;
  out->major = c.major;
  out->minor = c.minor;
  out->multiprocessors = c.mp;
  out->driverVersion = c.driverVer;
  out->runtimeVersion = 12080;
  out->totalMemory = static_cast<uint64_t>(totalBytes);
  out->freeMemory = static_cast<uint64_t>(freeBytes);
  return true;
}

void gpuShutdown() {
  DynContext& c = dctx();
  std::lock_guard<std::mutex> lock(c.mutex);
  if (!c.initialised) return;
  c.api.cuCtxSetCurrent(c.context);
  if (c.stream) c.api.cuStreamSynchronize(c.stream);
  if (c.frameBuf) c.api.cuMemFree(c.frameBuf);
  if (c.scratchBuf) c.api.cuMemFree(c.scratchBuf);
  if (c.floatBuf) c.api.cuMemFree(c.floatBuf);
  if (c.auxBuf) c.api.cuMemFree(c.auxBuf);
  if (c.lutBuf) c.api.cuMemFree(c.lutBuf);
  c.frameBuf = c.scratchBuf = c.floatBuf = c.auxBuf = c.lutBuf = 0;
  c.frameCap = c.scratchCap = c.floatCap = c.auxCap = c.lutCap = 0;
  if (c.module) c.api.cuModuleUnload(c.module);
  c.module = nullptr;
  if (c.stream) c.api.cuStreamDestroy(c.stream);
  c.stream = nullptr;
  c.initialised = false;
}

}  // namespace cosmic
#endif  // COSMIC_CUDA_DYNAMIC
