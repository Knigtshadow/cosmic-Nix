#include "shared_texture_win.h"

#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

#if defined(_WIN32)
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <d3d11.h>
#include <dxgi1_2.h>
#endif

namespace cosmic {

namespace {

#if defined(_WIN32)

using PFN_D3D11CreateDevice = HRESULT(WINAPI*)(
    IDXGIAdapter* pAdapter,
    D3D_DRIVER_TYPE DriverType,
    HMODULE Software,
    UINT Flags,
    const D3D_FEATURE_LEVEL* pFeatureLevels,
    UINT FeatureLevels,
    UINT SDKVersion,
    ID3D11Device** ppDevice,
    D3D_FEATURE_LEVEL* pFeatureLevel,
    ID3D11DeviceContext** ppImmediateContext);

struct SharedSurface {
    uint32_t id = 0;
    int width = 0;
    int height = 0;
    ID3D11Texture2D* texture = nullptr;
    ID3D11RenderTargetView* rtv = nullptr;
    IDXGIKeyedMutex* keyedMutex = nullptr;
    HANDLE ntHandle = nullptr;
};

class SharedTextureManager {
public:
    static SharedTextureManager& Instance() {
        static SharedTextureManager instance;
        return instance;
    }

    bool EnsureDevice() {
        if (device_ && context_) return true;
        if (initFailed_) return false;

        d3d11Module_ = LoadLibraryA("d3d11.dll");
        if (!d3d11Module_) {
            initFailed_ = true;
            lastError_ = "d3d11.dll not available";
            return false;
        }

        auto createFn = reinterpret_cast<PFN_D3D11CreateDevice>(
            GetProcAddress(d3d11Module_, "D3D11CreateDevice"));
        if (!createFn) {
            initFailed_ = true;
            lastError_ = "D3D11CreateDevice export missing";
            return false;
        }

        const D3D_FEATURE_LEVEL levels[] = {
            D3D_FEATURE_LEVEL_11_1,
            D3D_FEATURE_LEVEL_11_0,
            D3D_FEATURE_LEVEL_10_1,
            D3D_FEATURE_LEVEL_10_0,
        };
        D3D_FEATURE_LEVEL obtained = D3D_FEATURE_LEVEL_11_0;
        UINT flags = D3D11_CREATE_DEVICE_BGRA_SUPPORT;

        HRESULT hr = createFn(
            nullptr,
            D3D_DRIVER_TYPE_HARDWARE,
            nullptr,
            flags,
            levels,
            static_cast<UINT>(sizeof(levels) / sizeof(levels[0])),
            D3D11_SDK_VERSION,
            &device_,
            &obtained,
            &context_);

        if (FAILED(hr)) {
            // Try WARP software D3D11 adapter for headless/VM GPU testing
            hr = createFn(
                nullptr,
                D3D_DRIVER_TYPE_WARP,
                nullptr,
                flags,
                levels,
                static_cast<UINT>(sizeof(levels) / sizeof(levels[0])),
                D3D11_SDK_VERSION,
                &device_,
                &obtained,
                &context_);
            if (SUCCEEDED(hr)) {
                adapterName_ = "Microsoft Basic Render Driver (WARP D3D11)";
            }
        } else {
            adapterName_ = "Hardware D3D11 GPU";
        }

        if (FAILED(hr) || !device_ || !context_) {
            initFailed_ = true;
            lastError_ = "D3D11CreateDevice failed";
            return false;
        }

        return true;
    }

    bool CreateSurface(int width, int height, SharedSurface* outSurface, std::string* outError) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!EnsureDevice()) {
            if (outError) *outError = lastError_.empty() ? "D3D11 unavailable" : lastError_;
            return false;
        }

        D3D11_TEXTURE2D_DESC desc{};
        desc.Width = static_cast<UINT>(width);
        desc.Height = static_cast<UINT>(height);
        desc.MipLevels = 1;
        desc.ArraySize = 1;
        desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
        desc.SampleDesc.Count = 1;
        desc.SampleDesc.Quality = 0;
        desc.Usage = D3D11_USAGE_DEFAULT;
        desc.BindFlags = D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET;
        desc.CPUAccessFlags = 0;
        desc.MiscFlags = D3D11_RESOURCE_MISC_SHARED_NTHANDLE | D3D11_RESOURCE_MISC_SHARED_KEYEDMUTEX;

        ID3D11Texture2D* tex = nullptr;
        HRESULT hr = device_->CreateTexture2D(&desc, nullptr, &tex);
        if (FAILED(hr) || !tex) {
            if (outError) *outError = "CreateTexture2D(SHARED_NTHANDLE) failed";
            return false;
        }

        ID3D11RenderTargetView* rtv = nullptr;
        hr = device_->CreateRenderTargetView(tex, nullptr, &rtv);
        if (FAILED(hr) || !rtv) {
            tex->Release();
            if (outError) *outError = "CreateRenderTargetView failed";
            return false;
        }

        IDXGIKeyedMutex* keyedMutex = nullptr;
        hr = tex->QueryInterface(__uuidof(IDXGIKeyedMutex), reinterpret_cast<void**>(&keyedMutex));
        if (FAILED(hr) || !keyedMutex) {
            rtv->Release();
            tex->Release();
            if (outError) *outError = "QueryInterface(IDXGIKeyedMutex) failed";
            return false;
        }

        IDXGIResource1* dxgiRes = nullptr;
        hr = tex->QueryInterface(__uuidof(IDXGIResource1), reinterpret_cast<void**>(&dxgiRes));
        if (FAILED(hr) || !dxgiRes) {
            keyedMutex->Release();
            rtv->Release();
            tex->Release();
            if (outError) *outError = "QueryInterface(IDXGIResource1) failed";
            return false;
        }

        HANDLE sharedHandle = nullptr;
        hr = dxgiRes->CreateSharedHandle(
            nullptr,
            DXGI_SHARED_RESOURCE_READ | DXGI_SHARED_RESOURCE_WRITE,
            nullptr,
            &sharedHandle);
        dxgiRes->Release();

        if (FAILED(hr) || !sharedHandle) {
            keyedMutex->Release();
            rtv->Release();
            tex->Release();
            if (outError) *outError = "CreateSharedHandle failed";
            return false;
        }

        SharedSurface surface;
        surface.id = ++nextId_;
        surface.width = width;
        surface.height = height;
        surface.texture = tex;
        surface.rtv = rtv;
        surface.keyedMutex = keyedMutex;
        surface.ntHandle = sharedHandle;

        surfaces_[surface.id] = surface;
        ++totalCreated_;
        if (outSurface) *outSurface = surface;
        return true;
    }

    bool RenderFrame(
        uint32_t surfaceId,
        uint32_t frameIndex,
        double timeSec,
        SharedSurface* outSurface,
        double* outElapsedMs,
        std::string* outError) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = surfaces_.find(surfaceId);
        if (it == surfaces_.end()) {
            if (outError) *outError = "Shared surface not found";
            return false;
        }
        SharedSurface& surface = it->second;
        const auto t0 = std::chrono::high_resolution_clock::now();

        HRESULT hr = surface.keyedMutex->AcquireSync(0, 100);
        if (FAILED(hr) || hr == WAIT_TIMEOUT || hr == WAIT_ABANDONED) {
            if (outError) *outError = "IDXGIKeyedMutex::AcquireSync failed";
            return false;
        }

        // Animated GPU clear color in linear-ish cosmic violet/cyan spectrum (zero CPU readback)
        const float phase = static_cast<float>(timeSec * 1.4 + static_cast<double>(frameIndex) * 0.025);
        const float r = 0.14f + 0.12f * std::sin(phase);
        const float g = 0.08f + 0.07f * std::cos(phase * 0.7f);
        const float b = 0.30f + 0.22f * std::sin(phase * 1.3f + 1.2f);
        const float clearColor[4] = { r, g, b, 1.0f };
        context_->ClearRenderTargetView(surface.rtv, clearColor);
        context_->Flush();

        surface.keyedMutex->ReleaseSync(0);
        ++framesRendered_;

        const auto t1 = std::chrono::high_resolution_clock::now();
        if (outElapsedMs) {
            *outElapsedMs = std::chrono::duration<double, std::milli>(t1 - t0).count();
        }
        if (outSurface) *outSurface = surface;
        return true;
    }

    bool ReleaseSurface(uint32_t surfaceId) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = surfaces_.find(surfaceId);
        if (it == surfaces_.end()) return false;
        DestroySurface(it->second);
        surfaces_.erase(it);
        ++totalReleased_;
        return true;
    }

    void Shutdown() {
        std::lock_guard<std::mutex> lock(mutex_);
        for (auto& kv : surfaces_) {
            DestroySurface(kv.second);
            ++totalReleased_;
        }
        surfaces_.clear();
        if (context_) {
            context_->Release();
            context_ = nullptr;
        }
        if (device_) {
            device_->Release();
            device_ = nullptr;
        }
        if (d3d11Module_) {
            FreeLibrary(d3d11Module_);
            d3d11Module_ = nullptr;
        }
        initFailed_ = false;
    }

    Napi::Object GetStats(Napi::Env env) {
        std::lock_guard<std::mutex> lock(mutex_);
        Napi::Object obj = Napi::Object::New(env);
        obj.Set("gpuReady", Napi::Boolean::New(env, device_ != nullptr || !initFailed_));
        obj.Set("deviceInitialized", Napi::Boolean::New(env, device_ != nullptr));
        obj.Set("adapterName", Napi::String::New(env, adapterName_));
        obj.Set("activeSurfaces", Napi::Number::New(env, static_cast<double>(surfaces_.size())));
        obj.Set("totalCreated", Napi::Number::New(env, static_cast<double>(totalCreated_)));
        obj.Set("totalReleased", Napi::Number::New(env, static_cast<double>(totalReleased_)));
        obj.Set("framesRendered", Napi::Number::New(env, static_cast<double>(framesRendered_)));
        obj.Set("lastError", Napi::String::New(env, lastError_));
        return obj;
    }

private:
    void DestroySurface(SharedSurface& s) {
        if (s.ntHandle) {
            CloseHandle(s.ntHandle);
            s.ntHandle = nullptr;
        }
        if (s.keyedMutex) {
            s.keyedMutex->Release();
            s.keyedMutex = nullptr;
        }
        if (s.rtv) {
            s.rtv->Release();
            s.rtv = nullptr;
        }
        if (s.texture) {
            s.texture->Release();
            s.texture = nullptr;
        }
    }

    std::mutex mutex_;
    HMODULE d3d11Module_ = nullptr;
    ID3D11Device* device_ = nullptr;
    ID3D11DeviceContext* context_ = nullptr;
    bool initFailed_ = false;
    std::string adapterName_ = "Uninitialized";
    std::string lastError_;
    uint32_t nextId_ = 0;
    uint64_t totalCreated_ = 0;
    uint64_t totalReleased_ = 0;
    uint64_t framesRendered_ = 0;
    std::unordered_map<uint32_t, SharedSurface> surfaces_;
};

Napi::Value CreateSharedTextureSurfaceNapi(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    int width = (info.Length() >= 1 && info[0].IsNumber()) ? info[0].As<Napi::Number>().Int32Value() : 1280;
    int height = (info.Length() >= 2 && info[1].IsNumber()) ? info[1].As<Napi::Number>().Int32Value() : 720;
    width = std::max(16, std::min(8192, width));
    height = std::max(16, std::min(8192, height));

    SharedSurface surface{};
    std::string err;
    if (!SharedTextureManager::Instance().CreateSurface(width, height, &surface, &err)) {
        Napi::Error::New(env, err).ThrowAsJavaScriptException();
        return env.Undefined();
    }

    Napi::Object out = Napi::Object::New(env);
    out.Set("surfaceId", Napi::Number::New(env, surface.id));
    out.Set("width", Napi::Number::New(env, surface.width));
    out.Set("height", Napi::Number::New(env, surface.height));
    out.Set("format", Napi::String::New(env, "bgra"));

    HANDLE exportedHandle = surface.ntHandle;
    if (info.Length() >= 3 && info[2].IsNumber()) {
        DWORD targetPid = info[2].As<Napi::Number>().Uint32Value();
        if (targetPid != 0 && targetPid != GetCurrentProcessId()) {
            HANDLE hTarget = OpenProcess(PROCESS_DUP_HANDLE, FALSE, targetPid);
            if (hTarget) {
                HANDLE dupHandle = nullptr;
                if (DuplicateHandle(
                        GetCurrentProcess(),
                        surface.ntHandle,
                        hTarget,
                        &dupHandle,
                        0,
                        FALSE,
                        DUPLICATE_SAME_ACCESS)) {
                    exportedHandle = dupHandle;
                }
                CloseHandle(hTarget);
            }
        }
    }

    out.Set("ntHandle", Napi::Buffer<uint8_t>::Copy(
        env, reinterpret_cast<const uint8_t*>(&exportedHandle), sizeof(HANDLE)));
    return out;
}

Napi::Value RenderSharedTextureFrameNapi(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "surfaceId (number) is required").ThrowAsJavaScriptException();
        return env.Undefined();
    }
    uint32_t surfaceId = info[0].As<Napi::Number>().Uint32Value();
    uint32_t frameIndex = (info.Length() >= 2 && info[1].IsNumber()) ? info[1].As<Napi::Number>().Uint32Value() : 0;
    double timeSec = (info.Length() >= 3 && info[2].IsNumber()) ? info[2].As<Napi::Number>().DoubleValue() : (frameIndex / 60.0);

    SharedSurface surface{};
    double elapsedMs = 0.0;
    std::string err;
    if (!SharedTextureManager::Instance().RenderFrame(surfaceId, frameIndex, timeSec, &surface, &elapsedMs, &err)) {
        Napi::Error::New(env, err).ThrowAsJavaScriptException();
        return env.Undefined();
    }

    Napi::Object out = Napi::Object::New(env);
    out.Set("surfaceId", Napi::Number::New(env, surface.id));
    out.Set("frameIndex", Napi::Number::New(env, frameIndex));
    out.Set("width", Napi::Number::New(env, surface.width));
    out.Set("height", Napi::Number::New(env, surface.height));
    out.Set("format", Napi::String::New(env, "bgra"));
    out.Set("elapsedMs", Napi::Number::New(env, elapsedMs));
    out.Set("ntHandle", Napi::Buffer<uint8_t>::Copy(
        env, reinterpret_cast<const uint8_t*>(&surface.ntHandle), sizeof(HANDLE)));
    return out;
}

Napi::Value ReleaseSharedTextureSurfaceNapi(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    uint32_t surfaceId = (info.Length() >= 1 && info[0].IsNumber()) ? info[0].As<Napi::Number>().Uint32Value() : 0;
    bool released = SharedTextureManager::Instance().ReleaseSurface(surfaceId);
    return Napi::Boolean::New(env, released);
}

Napi::Value GetSharedTextureStatsNapi(const Napi::CallbackInfo& info) {
    return SharedTextureManager::Instance().GetStats(info.Env());
}

#endif // _WIN32

} // namespace

void RegisterSharedTextureExports(Napi::Env env, Napi::Object exports) {
#if defined(_WIN32)
    exports.Set("createSharedTextureSurface", Napi::Function::New(env, CreateSharedTextureSurfaceNapi));
    exports.Set("renderSharedTextureFrame", Napi::Function::New(env, RenderSharedTextureFrameNapi));
    exports.Set("releaseSharedTextureSurface", Napi::Function::New(env, ReleaseSharedTextureSurfaceNapi));
    exports.Set("getSharedTextureStats", Napi::Function::New(env, GetSharedTextureStatsNapi));
#endif
}

void ShutdownSharedTextures() {
#if defined(_WIN32)
    SharedTextureManager::Instance().Shutdown();
#endif
}

} // namespace cosmic
