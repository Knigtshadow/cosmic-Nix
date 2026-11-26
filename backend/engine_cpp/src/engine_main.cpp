#include <napi.h>
#include "lut_parser.h"
#include "pipeline.h"
#include "shared_texture_win.h"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#if defined(COSMIC_HAS_CUDA) && !defined(COSMIC_CUDA_DYNAMIC)
#include <cuda_runtime.h>
#endif

namespace cosmic {

namespace {

constexpr size_t kMaxPoolSlots = 8;

// ---------------------------------------------------------------------------
// Thread-Safe Pinned / Pre-Allocated FrameBufferPool (60 FPS Zero-Thrash Pool)
// ---------------------------------------------------------------------------
class FrameBufferPool {
public:
    struct Slot {
        int width = 0;
        int height = 0;
        size_t byte_length = 0;
        uint8_t* data = nullptr;
        bool pinned_cuda = false;
        bool in_use = false;
        uint64_t last_used_tick = 0;
    };

    static FrameBufferPool& Instance() {
        static FrameBufferPool instance;
        return instance;
    }

    FrameBufferPool(const FrameBufferPool&) = delete;
    FrameBufferPool& operator=(const FrameBufferPool&) = delete;

    uint8_t* Acquire(int width, int height, size_t* out_bytes = nullptr) {
        std::lock_guard<std::mutex> lock(mutex_);
        const size_t required = static_cast<size_t>(width) * static_cast<size_t>(height) * 4u;
        ++tick_;

        // 1. Exact size match
        for (Slot& slot : slots_) {
            if (!slot.in_use && slot.byte_length == required && slot.data != nullptr) {
                slot.in_use = true;
                slot.width = width;
                slot.height = height;
                slot.last_used_tick = tick_;
                ++hits_;
                if (out_bytes) *out_bytes = slot.byte_length;
                return slot.data;
            }
        }

        // 2. Existing larger slot reuse
        for (Slot& slot : slots_) {
            if (!slot.in_use && slot.byte_length >= required && slot.data != nullptr) {
                slot.in_use = true;
                slot.width = width;
                slot.height = height;
                slot.last_used_tick = tick_;
                ++hits_;
                if (out_bytes) *out_bytes = required;
                return slot.data;
            }
        }

        // 3. Allocate new slot or recycle oldest idle slot
        Slot* target = nullptr;
        if (slots_.size() < kMaxPoolSlots) {
            slots_.push_back(Slot{});
            target = &slots_.back();
        } else {
            uint64_t oldest_tick = UINT64_MAX;
            for (Slot& slot : slots_) {
                if (!slot.in_use && slot.last_used_tick < oldest_tick) {
                    oldest_tick = slot.last_used_tick;
                    target = &slot;
                }
            }
            if (!target) {
                slots_.push_back(Slot{});
                target = &slots_.back();
            } else {
                FreeSlotMemory(*target);
            }
        }

        AllocateSlotMemory(*target, width, height, required);
        target->in_use = true;
        target->last_used_tick = tick_;
        ++misses_;
        if (out_bytes) *out_bytes = required;
        return target->data;
    }

    void Release(const uint8_t* ptr) {
        if (!ptr) return;
        std::lock_guard<std::mutex> lock(mutex_);
        for (Slot& slot : slots_) {
            if (slot.data == ptr) {
                slot.in_use = false;
                return;
            }
        }
    }

    void Clear() {
        std::lock_guard<std::mutex> lock(mutex_);
        for (Slot& slot : slots_) {
            FreeSlotMemory(slot);
        }
        slots_.clear();
    }

    size_t SlotCount() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return slots_.size();
    }

    uint64_t Hits() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return hits_;
    }

    uint64_t Misses() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return misses_;
    }

private:
    FrameBufferPool() = default;
    ~FrameBufferPool() {
        Clear();
    }

    static void AllocateSlotMemory(Slot& slot, int width, int height, size_t byte_length) {
        slot.width = width;
        slot.height = height;
        slot.byte_length = byte_length;
        slot.pinned_cuda = false;
        slot.data = nullptr;

#if defined(COSMIC_HAS_CUDA) && !defined(COSMIC_CUDA_DYNAMIC)
        void* pinned_ptr = nullptr;
        if (cudaHostAlloc(&pinned_ptr, byte_length, cudaHostAllocPortable) == cudaSuccess && pinned_ptr != nullptr) {
            slot.data = static_cast<uint8_t*>(pinned_ptr);
            slot.pinned_cuda = true;
        }
#endif
        if (!slot.data) {
            slot.data = new uint8_t[byte_length];
        }
        std::memset(slot.data, 0, byte_length);
    }

    static void FreeSlotMemory(Slot& slot) {
        if (!slot.data) return;
#if defined(COSMIC_HAS_CUDA) && !defined(COSMIC_CUDA_DYNAMIC)
        if (slot.pinned_cuda) {
            cudaFreeHost(slot.data);
            slot.data = nullptr;
            slot.byte_length = 0;
            slot.in_use = false;
            return;
        }
#endif
        delete[] slot.data;
        slot.data = nullptr;
        slot.byte_length = 0;
        slot.in_use = false;
    }

    mutable std::mutex mutex_;
    std::vector<Slot> slots_;
    uint64_t tick_ = 0;
    uint64_t hits_ = 0;
    uint64_t misses_ = 0;
};

double GetNumberOption(const Napi::Object& obj, const char* key, double fallback) {
    if (!obj.Has(key)) return fallback;
    Napi::Value val = obj.Get(key);
    if (!val.IsNumber()) return fallback;
    double d = val.As<Napi::Number>().DoubleValue();
    return std::isfinite(d) ? d : fallback;
}

std::string GetStringOption(const Napi::Object& obj, const char* key, const char* fallback) {
    if (!obj.Has(key)) return fallback;
    Napi::Value val = obj.Get(key);
    if (!val.IsString()) return fallback;
    return val.As<Napi::String>().Utf8Value();
}

void InferDimensions(size_t pixel_count, int32_t& width, int32_t& height) {
    if (width > 0 && height > 0) return;
    if (width > 0 && height <= 0) {
        height = static_cast<int32_t>(pixel_count / static_cast<size_t>(width));
        return;
    }
    if (height > 0 && width <= 0) {
        width = static_cast<int32_t>(pixel_count / static_cast<size_t>(height));
        return;
    }

    struct Preset { int32_t w; int32_t h; };
    constexpr Preset presets[] = {
        {3840, 2160}, {2560, 1440}, {1920, 1080},
        {1280, 720},  {854, 480},   {640, 360},
        {512, 512},   {256, 256},   {128, 128},
        {64, 64},     {64, 48}
    };
    for (const auto& p : presets) {
        if (static_cast<size_t>(p.w) * static_cast<size_t>(p.h) == pixel_count) {
            width = p.w;
            height = p.h;
            return;
        }
    }

    int32_t root = static_cast<int32_t>(std::sqrt(static_cast<double>(pixel_count)));
    if (root > 0 && static_cast<size_t>(root) * static_cast<size_t>(root) == pixel_count) {
        width = root;
        height = root;
    } else {
        width = static_cast<int32_t>(pixel_count);
        height = 1;
    }
}

bool ParseRenderRequest(
    const Napi::CallbackInfo& info,
    uint8_t** out_data,
    size_t* out_len,
    FrameParams* out_params,
    std::string* out_backend_pref,
    Napi::Object* out_buffer_ref)
{
    Napi::Env env = info.Env();
    if (info.Length() < 1) {
        Napi::TypeError::New(env, "Expected at least (buffer[, frameNumber, options])").ThrowAsJavaScriptException();
        return false;
    }

    uint8_t* data = nullptr;
    size_t byte_length = 0;

    if (info[0].IsBuffer()) {
        Napi::Buffer<uint8_t> buf = info[0].As<Napi::Buffer<uint8_t>>();
        data = buf.Data();
        byte_length = buf.Length();
        if (out_buffer_ref) *out_buffer_ref = buf.As<Napi::Object>();
    } else if (info[0].IsTypedArray()) {
        Napi::TypedArray ta = info[0].As<Napi::TypedArray>();
        Napi::ArrayBuffer ab = ta.ArrayBuffer();
        data = static_cast<uint8_t*>(ab.Data()) + ta.ByteOffset();
        byte_length = ta.ByteLength();
        if (out_buffer_ref) *out_buffer_ref = ta.As<Napi::Object>();
    } else if (info[0].IsArrayBuffer()) {
        Napi::ArrayBuffer ab = info[0].As<Napi::ArrayBuffer>();
        data = static_cast<uint8_t*>(ab.Data());
        byte_length = ab.ByteLength();
        if (out_buffer_ref) *out_buffer_ref = ab.As<Napi::Object>();
    } else {
        Napi::TypeError::New(env, "Invalid frame argument: expected Buffer, TypedArray, or ArrayBuffer").ThrowAsJavaScriptException();
        return false;
    }

    if (byte_length == 0 || (byte_length % 4) != 0) {
        Napi::RangeError::New(env, "Frame buffer byteLength must be non-zero and divisible by 4 (RGBA8)").ThrowAsJavaScriptException();
        return false;
    }

    FrameParams params{};
    params.frameNumber = 0;

    int opt_arg_index = -1;
    if (info.Length() >= 2) {
        if (info[1].IsNumber()) {
            params.frameNumber = info[1].As<Napi::Number>().Int32Value();
            if (info.Length() >= 3 && info[2].IsObject()) {
                opt_arg_index = 2;
            }
        } else if (info[1].IsObject()) {
            opt_arg_index = 1;
        }
    }

    std::string backend_pref = "auto";
    if (opt_arg_index > 0) {
        Napi::Object opts = info[opt_arg_index].As<Napi::Object>();
        const bool has_width = opts.Has("width") && !opts.Get("width").IsUndefined();
        const bool has_height = opts.Has("height") && !opts.Get("height").IsUndefined();
        if (has_width && !has_height) {
            Napi::TypeError::New(env, "options.height is required when options.width is provided").ThrowAsJavaScriptException();
            return false;
        }
        if (has_height && !has_width) {
            Napi::TypeError::New(env, "options.width is required when options.height is provided").ThrowAsJavaScriptException();
            return false;
        }
        params.width = static_cast<int32_t>(GetNumberOption(opts, "width", 0.0));
        params.height = static_cast<int32_t>(GetNumberOption(opts, "height", 0.0));
        if (opts.Has("frameNumber") && opts.Get("frameNumber").IsNumber()) {
            params.frameNumber = opts.Get("frameNumber").As<Napi::Number>().Int32Value();
        }
        params.exposure   = static_cast<float>(GetNumberOption(opts, "exposure", 0.0));
        params.brightness = static_cast<float>(GetNumberOption(opts, "brightness", 0.0));
        params.contrast   = static_cast<float>(GetNumberOption(opts, "contrast", 1.0));
        params.saturation = static_cast<float>(GetNumberOption(opts, "saturation", 1.0));
        params.gamma      = static_cast<float>(GetNumberOption(opts, "gamma", 1.0));
        params.vignette   = static_cast<float>(GetNumberOption(opts, "vignette", 0.0));
        params.grain      = static_cast<float>(GetNumberOption(opts, "grain", 0.0));
        params.opacity    = static_cast<float>(GetNumberOption(opts, "opacity", 1.0));
        params.blurSigma  = static_cast<float>(GetNumberOption(opts, "blur", 0.0));
        backend_pref = GetStringOption(opts, "backend", "auto");
    }

    if (params.frameNumber < 0) {
        Napi::RangeError::New(env, "options.frameNumber must be a non-negative integer").ThrowAsJavaScriptException();
        return false;
    }
    if (params.exposure < -10.0f || params.exposure > 10.0f) {
        Napi::RangeError::New(env, "options.exposure must be within [-10, 10]").ThrowAsJavaScriptException();
        return false;
    }
    if (backend_pref != "auto" && backend_pref != "cpu" && backend_pref != "cuda") {
        Napi::TypeError::New(env, "Invalid options.backend: expected 'auto', 'cpu', or 'cuda'").ThrowAsJavaScriptException();
        return false;
    }

    size_t pixel_count = byte_length / 4;
    InferDimensions(pixel_count, params.width, params.height);

    if (params.width <= 0 || params.height <= 0 ||
        params.width > kMaxDimension || params.height > kMaxDimension ||
        static_cast<size_t>(params.width) * static_cast<size_t>(params.height) != pixel_count) {
        const size_t expected_bytes = static_cast<size_t>(std::max(0, params.width)) * static_cast<size_t>(std::max(0, params.height)) * 4u;
        Napi::RangeError::New(
            env,
            "Invalid width/height dimensions: " + std::to_string(params.width) + "x" +
                std::to_string(params.height) + " requires " + std::to_string(expected_bytes) +
                " bytes (received " + std::to_string(byte_length) + " bytes)").ThrowAsJavaScriptException();
        return false;
    }

    *out_data = data;
    *out_len = byte_length;
    *out_params = params;
    *out_backend_pref = backend_pref;
    return true;
}

struct ExecOutcome {
    std::string backend;
    double elapsed_ms = 0.0;
    std::string fallback_reason;
    std::string fatal_error;
};

ExecOutcome ExecutePipeline(uint8_t* data, size_t byte_length, const FrameParams& params, const std::string& backend_pref) {
    const auto t0 = std::chrono::steady_clock::now();
    ExecOutcome outcome;
    char err_buf[256] = {0};

#if defined(COSMIC_HAS_CUDA)
    const bool want_cuda = (backend_pref == "auto" || backend_pref == "cuda");
    if (want_cuda && gpuProcessFrame(data, byte_length, params, err_buf, sizeof(err_buf))) {
        outcome.backend = "cuda";
    } else {
        if (backend_pref == "cuda") {
            outcome.fatal_error = err_buf[0] != '\0'
                ? std::string("CUDA backend unavailable: ") + err_buf
                : "CUDA backend unavailable";
            return outcome;
        }
        if (want_cuda && err_buf[0] != '\0') {
            outcome.fallback_reason = err_buf;
        }
        outcome.backend = "cpu";
        cpuProcessFrame(data, params, err_buf, sizeof(err_buf));
    }
#else
    (void)byte_length;
    if (backend_pref == "cuda") {
        outcome.fatal_error = "CUDA backend unavailable: built without CUDA toolkit";
        return outcome;
    }
    outcome.backend = "cpu";
    cpuProcessFrame(data, params, err_buf, sizeof(err_buf));
#endif

    const auto t1 = std::chrono::steady_clock::now();
    outcome.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    return outcome;
}

class RenderAsyncWorker final : public Napi::AsyncWorker {
public:
    RenderAsyncWorker(
        Napi::Env env,
        Napi::Object buffer_owner,
        uint8_t* data,
        size_t byte_length,
        FrameParams params,
        std::string backend_pref)
        : Napi::AsyncWorker(env),
          deferred_(Napi::Promise::Deferred::New(env)),
          buffer_ref_(Napi::Persistent(buffer_owner)),
          data_(data),
          byte_length_(byte_length),
          params_(params),
          backend_pref_(std::move(backend_pref))
    {}

    Napi::Promise GetPromise() const { return deferred_.Promise(); }

protected:
    void Execute() override {
        outcome_ = ExecutePipeline(data_, byte_length_, params_, backend_pref_);
        if (!outcome_.fatal_error.empty()) {
            SetError(outcome_.fatal_error);
        }
    }

    void OnOK() override {
        Napi::Env env = Napi::AsyncWorker::Env();
        Napi::Object res = Napi::Object::New(env);
        res.Set("backend", Napi::String::New(env, outcome_.backend));
        res.Set("elapsedMs", Napi::Number::New(env, outcome_.elapsed_ms));
        res.Set("width", Napi::Number::New(env, params_.width));
        res.Set("height", Napi::Number::New(env, params_.height));
        if (!outcome_.fallback_reason.empty()) {
            res.Set("fallbackReason", Napi::String::New(env, outcome_.fallback_reason));
        }
        buffer_ref_.Reset();
        deferred_.Resolve(res);
    }

    void OnError(const Napi::Error& e) override {
        buffer_ref_.Reset();
        deferred_.Reject(e.Value());
    }

private:
    Napi::Promise::Deferred deferred_;
    Napi::ObjectReference buffer_ref_;
    uint8_t* data_;
    size_t byte_length_;
    FrameParams params_;
    std::string backend_pref_;
    ExecOutcome outcome_;
};

// Exported N-API function: allocateSharedFrame(width, height) -> ArrayBuffer
Napi::Value AllocateSharedFrame(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    int width = 1280;
    int height = 720;

    if (info.Length() >= 1 && info[0].IsNumber()) {
        width = info[0].As<Napi::Number>().Int32Value();
    }
    if (info.Length() >= 2 && info[1].IsNumber()) {
        height = info[1].As<Napi::Number>().Int32Value();
    }

    if (width <= 0 || height <= 0 || width > kMaxDimension || height > kMaxDimension) {
        Napi::RangeError::New(
            env,
            "allocateSharedFrame dimensions must be between 1 and " + std::to_string(kMaxDimension))
            .ThrowAsJavaScriptException();
        return env.Null();
    }

    size_t pooled_bytes = 0;
    uint8_t* pooled_ptr = FrameBufferPool::Instance().Acquire(width, height, &pooled_bytes);
    Napi::ArrayBuffer array_buffer = Napi::ArrayBuffer::New(env, pooled_bytes);
    if (pooled_ptr && array_buffer.Data()) {
        std::memcpy(array_buffer.Data(), pooled_ptr, pooled_bytes);
    }
    FrameBufferPool::Instance().Release(pooled_ptr);
    return array_buffer;
}

Napi::Value RenderFrameSync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    uint8_t* data = nullptr;
    size_t len = 0;
    FrameParams params{};
    std::string backend_pref;

    if (!ParseRenderRequest(info, &data, &len, &params, &backend_pref, nullptr)) {
        return env.Null();
    }

    ExecOutcome outcome = ExecutePipeline(data, len, params, backend_pref);
    if (!outcome.fatal_error.empty()) {
        Napi::Error::New(env, outcome.fatal_error).ThrowAsJavaScriptException();
        return env.Null();
    }

    Napi::Object res = Napi::Object::New(env);
    res.Set("backend", Napi::String::New(env, outcome.backend));
    res.Set("elapsedMs", Napi::Number::New(env, outcome.elapsed_ms));
    res.Set("width", Napi::Number::New(env, params.width));
    res.Set("height", Napi::Number::New(env, params.height));
    if (!outcome.fallback_reason.empty()) {
        res.Set("fallbackReason", Napi::String::New(env, outcome.fallback_reason));
    }
    return res;
}

Napi::Value RenderFrameCUDA_Compat(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    uint8_t* data = nullptr;
    size_t len = 0;
    FrameParams params{};
    std::string backend_pref;

    if (!ParseRenderRequest(info, &data, &len, &params, &backend_pref, nullptr)) {
        return Napi::Boolean::New(env, false);
    }

    ExecutePipeline(data, len, params, backend_pref);
    return Napi::Boolean::New(env, true);
}

Napi::Value RenderFrameAsync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    uint8_t* data = nullptr;
    size_t len = 0;
    FrameParams params{};
    std::string backend_pref;
    Napi::Object buffer_owner;

    if (!ParseRenderRequest(info, &data, &len, &params, &backend_pref, &buffer_owner)) {
        return env.Undefined();
    }

    auto* worker = new RenderAsyncWorker(env, buffer_owner, data, len, params, backend_pref);
    Napi::Promise promise = worker->GetPromise();
    worker->Queue();
    return promise;
}

Napi::Value GetDeviceInfo(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    Napi::Object obj = Napi::Object::New(env);

    const unsigned int hw_threads = std::max(1u, std::thread::hardware_concurrency());

#if defined(COSMIC_HAS_CUDA)
    DeviceInfo dev{};
    char err_buf[256] = {0};
    bool ok = gpuQueryDevice(&dev, err_buf, sizeof(err_buf));
    const std::string cc = std::to_string(dev.major) + "." + std::to_string(dev.minor);
    const std::string dname = dev.name[0] ? std::string(dev.name) : "CUDA Device";
    const double totMB = static_cast<double>(dev.totalMemory) / (1024.0 * 1024.0);
    const double freeMB = static_cast<double>(dev.freeMemory) / (1024.0 * 1024.0);

    obj.Set("backend", Napi::String::New(env, ok && dev.available ? "cuda" : "cpu"));
    obj.Set("cudaCompiled", Napi::Boolean::New(env, true));
    obj.Set("cudaAvailable", Napi::Boolean::New(env, ok && dev.available != 0));
    obj.Set("deviceCount", Napi::Number::New(env, ok && dev.available ? 1 : 0));
    obj.Set("deviceName", Napi::String::New(env, dname));
    obj.Set("computeCapability", Napi::String::New(env, cc));
    obj.Set("totalVramMB", Napi::Number::New(env, totMB));
    obj.Set("freeVramMB", Napi::Number::New(env, freeMB));

    Napi::Object devObj = Napi::Object::New(env);
    devObj.Set("name", Napi::String::New(env, dname));
    devObj.Set("computeCapability", Napi::String::New(env, cc));
    devObj.Set("multiprocessors", Napi::Number::New(env, dev.multiprocessors));
    devObj.Set("totalVramMB", Napi::Number::New(env, totMB));
    devObj.Set("freeVramMB", Napi::Number::New(env, freeMB));
    obj.Set("device", devObj);

    if (err_buf[0] != '\0') {
        obj.Set("cudaError", Napi::String::New(env, err_buf));
    }
#else
    obj.Set("backend", Napi::String::New(env, "cpu"));
    obj.Set("cudaCompiled", Napi::Boolean::New(env, false));
    obj.Set("cudaAvailable", Napi::Boolean::New(env, false));
    obj.Set("deviceCount", Napi::Number::New(env, 0));
    obj.Set("deviceName", Napi::String::New(env, "CPU Multithreaded Pipeline"));
    obj.Set("computeCapability", Napi::String::New(env, "0.0"));
    obj.Set("totalVramMB", Napi::Number::New(env, 0));
    obj.Set("freeVramMB", Napi::Number::New(env, 0));
    obj.Set("cudaError", Napi::String::New(env, "Built without CUDA toolkit (CPU fallback active)"));
#endif

    obj.Set("cpuThreads", Napi::Number::New(env, static_cast<double>(hw_threads)));
    obj.Set("poolSlots", Napi::Number::New(env, static_cast<double>(FrameBufferPool::Instance().SlotCount())));
    obj.Set("poolHits", Napi::Number::New(env, static_cast<double>(FrameBufferPool::Instance().Hits())));
    obj.Set("poolMisses", Napi::Number::New(env, static_cast<double>(FrameBufferPool::Instance().Misses())));
    return obj;
}

struct EffectGraphPayload {
    bool is_float32 = false;
    uint8_t* data = nullptr;
    size_t byte_length = 0;
    int32_t width = 0;
    int32_t height = 0;
    int32_t frame_number = 0;
    std::string backend_pref = "auto";
    std::vector<EffectNodeCmd> commands;
    std::vector<std::vector<float>> owned_luts;
    std::vector<int> lut_indices;  // -1 if no LUT bound to command i

    void BindLutPointers() {
        for (size_t i = 0; i < commands.size(); ++i) {
            const int idx = (i < lut_indices.size()) ? lut_indices[i] : -1;
            if (idx >= 0 && static_cast<size_t>(idx) < owned_luts.size()) {
                commands[i].lutData = owned_luts[idx].data();
                commands[i].lutCount = static_cast<uint32_t>(owned_luts[idx].size());
            } else {
                commands[i].lutData = nullptr;
                commands[i].lutCount = 0;
            }
        }
    }
};

std::string LowerAscii(std::string s) {
    for (char& ch : s) {
        ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
    }
    return s;
}

bool ParseEffectOpValue(const Napi::Value& val, EffectOpType* out) {
    if (val.IsNumber()) {
        const uint32_t code = val.As<Napi::Number>().Uint32Value();
        if (code >= 1 && code <= 9) {
            *out = static_cast<EffectOpType>(code);
            return true;
        }
        return false;
    }
    if (!val.IsString()) return false;
    const std::string key = LowerAscii(val.As<Napi::String>().Utf8Value());
    if (key == "exposurecontrastsat" || key == "grade" || key == "colorgrade") {
        *out = EffectOpType::ExposureContrastSat;
        return true;
    }
    if (key == "colormatrix3x3" || key == "colormatrix" || key == "matrix3x3") {
        *out = EffectOpType::ColorMatrix3x3;
        return true;
    }
    if (key == "lut3d" || key == "lut3dtetrahedral" || key == "lut") {
        *out = EffectOpType::Lut3DTetrahedral;
        return true;
    }
    if (key == "gaussianblur" || key == "separablegaussianblur" || key == "blur") {
        *out = EffectOpType::SeparableGaussianBlur;
        return true;
    }
    if (key == "directionalblur" || key == "motionblur") {
        *out = EffectOpType::DirectionalBlur;
        return true;
    }
    if (key == "glowbloom" || key == "glow" || key == "bloom") {
        *out = EffectOpType::GlowBloom;
        return true;
    }
    if (key == "chromakey" || key == "chromakeydespill" || key == "keylight") {
        *out = EffectOpType::ChromaKeyDespill;
        return true;
    }
    if (key == "vignettegrain" || key == "vignette") {
        *out = EffectOpType::VignetteGrain;
        return true;
    }
    if (key == "tonemapaces" || key == "aces") {
        *out = EffectOpType::ToneMapACES;
        return true;
    }
    return false;
}

bool ReadFloatSequence(const Napi::Value& val, std::vector<float>* out) {
    if (val.IsTypedArray()) {
        Napi::TypedArray ta = val.As<Napi::TypedArray>();
        if (ta.TypedArrayType() == napi_float32_array) {
            Napi::Float32Array f32 = val.As<Napi::Float32Array>();
            out->assign(f32.Data(), f32.Data() + f32.ElementLength());
            return true;
        }
    }
    if (val.IsArray()) {
        Napi::Array arr = val.As<Napi::Array>();
        const uint32_t len = arr.Length();
        out->resize(len);
        for (uint32_t i = 0; i < len; ++i) {
            Napi::Value item = arr.Get(i);
            (*out)[i] = item.IsNumber() ? item.As<Napi::Number>().FloatValue() : 0.0f;
        }
        return true;
    }
    return false;
}

bool ExtractRawFrameView(
    Napi::Env env,
    const Napi::Value& val,
    bool* out_is_float32,
    uint8_t** out_data,
    size_t* out_byte_len,
    Napi::Object* out_owner)
{
    if (val.IsTypedArray()) {
        Napi::TypedArray ta = val.As<Napi::TypedArray>();
        Napi::ArrayBuffer ab = ta.ArrayBuffer();
        *out_is_float32 = (ta.TypedArrayType() == napi_float32_array);
        *out_data = static_cast<uint8_t*>(ab.Data()) + ta.ByteOffset();
        *out_byte_len = ta.ByteLength();
        if (out_owner) *out_owner = ta.As<Napi::Object>();
        return true;
    }
    if (val.IsBuffer()) {
        Napi::Buffer<uint8_t> buf = val.As<Napi::Buffer<uint8_t>>();
        *out_is_float32 = false;
        *out_data = buf.Data();
        *out_byte_len = buf.Length();
        if (out_owner) *out_owner = buf.As<Napi::Object>();
        return true;
    }
    if (val.IsArrayBuffer()) {
        Napi::ArrayBuffer ab = val.As<Napi::ArrayBuffer>();
        *out_is_float32 = false;
        *out_data = static_cast<uint8_t*>(ab.Data());
        *out_byte_len = ab.ByteLength();
        if (out_owner) *out_owner = ab.As<Napi::Object>();
        return true;
    }
    Napi::TypeError::New(
        env,
        "Expected Buffer, Uint8Array, Float32Array, or ArrayBuffer for frame data")
        .ThrowAsJavaScriptException();
    return false;
}

bool ValidateFrameGeometry(
    Napi::Env env,
    bool is_float32,
    size_t byte_length,
    int32_t width,
    int32_t height)
{
    if (width <= 0 || height <= 0 || width > kMaxDimension || height > kMaxDimension) {
        Napi::RangeError::New(
            env,
            "Frame dimensions must be between 1 and " + std::to_string(kMaxDimension))
            .ThrowAsJavaScriptException();
        return false;
    }
    const size_t per_pixel = is_float32 ? 16u : 4u;
    const size_t expected = static_cast<size_t>(width) * static_cast<size_t>(height) * per_pixel;
    if (byte_length != expected) {
        Napi::RangeError::New(
            env,
            "Frame buffer size mismatch: expected " + std::to_string(expected) +
                " bytes for " + std::to_string(width) + "x" + std::to_string(height) +
                (is_float32 ? " RGBA32F" : " RGBA8") + ", received " + std::to_string(byte_length))
            .ThrowAsJavaScriptException();
        return false;
    }
    return true;
}

bool ParseSingleEffectNode(
    Napi::Env env,
    const Napi::Object& node_obj,
    EffectGraphPayload* payload)
{
    Napi::Value op_val = node_obj.Has("op") ? node_obj.Get("op") : node_obj.Get("type");
    EffectOpType op = EffectOpType::ExposureContrastSat;
    if (!ParseEffectOpValue(op_val, &op)) {
        Napi::TypeError::New(env, "Effect node requires valid 'op' or 'type'")
            .ThrowAsJavaScriptException();
        return false;
    }

    EffectNodeCmd cmd{};
    cmd.op = op;
    const bool enabled = !node_obj.Has("enabled") ||
                         !node_obj.Get("enabled").IsBoolean() ||
                         node_obj.Get("enabled").As<Napi::Boolean>().Value();
    const bool do_clamp = node_obj.Has("clamp01") &&
                          node_obj.Get("clamp01").IsBoolean() &&
                          node_obj.Get("clamp01").As<Napi::Boolean>().Value();
    cmd.flags = (enabled ? kEffectFlagEnabled : 0u) | (do_clamp ? kEffectFlagClamp01 : 0u);

    int lut_idx = -1;
    // Defaults by op before applying params[] or named fields
    if (op == EffectOpType::ExposureContrastSat) {
        cmd.params[0] = static_cast<float>(GetNumberOption(node_obj, "exposure", 0.0));
        cmd.params[1] = static_cast<float>(GetNumberOption(node_obj, "brightness", 0.0));
        cmd.params[2] = static_cast<float>(GetNumberOption(node_obj, "contrast", 1.0));
        cmd.params[3] = static_cast<float>(GetNumberOption(node_obj, "saturation", 1.0));
        cmd.params[4] = static_cast<float>(GetNumberOption(node_obj, "gamma", 1.0));
        cmd.params[5] = static_cast<float>(GetNumberOption(node_obj, "temperature", 0.0));
        cmd.params[6] = static_cast<float>(GetNumberOption(node_obj, "tint", 0.0));
        cmd.params[7] = static_cast<float>(GetNumberOption(node_obj, "highlights", 0.0));
        cmd.params[8] = static_cast<float>(GetNumberOption(node_obj, "shadows", 0.0));
        cmd.params[9] = static_cast<float>(GetNumberOption(node_obj, "opacity", 1.0));
    } else if (op == EffectOpType::ColorMatrix3x3) {
        cmd.params[0] = 1.0f; cmd.params[4] = 1.0f; cmd.params[8] = 1.0f;
        if (node_obj.Has("matrix")) {
            std::vector<float> m;
            if (ReadFloatSequence(node_obj.Get("matrix"), &m)) {
                const size_t n = std::min<size_t>(9u, m.size());
                for (size_t k = 0; k < n; ++k) cmd.params[k] = m[k];
            }
        }
    } else if (op == EffectOpType::Lut3DTetrahedral) {
        cmd.params[0] = static_cast<float>(GetNumberOption(node_obj, "intensity", 1.0));
        cmd.params[1] = 0.0f; cmd.params[2] = 0.0f; cmd.params[3] = 0.0f;
        cmd.params[4] = 1.0f; cmd.params[5] = 1.0f; cmd.params[6] = 1.0f;
        if (node_obj.Has("domainMin")) {
            std::vector<float> dmin;
            if (ReadFloatSequence(node_obj.Get("domainMin"), &dmin) && dmin.size() >= 3) {
                cmd.params[1] = dmin[0]; cmd.params[2] = dmin[1]; cmd.params[3] = dmin[2];
            }
        }
        if (node_obj.Has("domainMax")) {
            std::vector<float> dmax;
            if (ReadFloatSequence(node_obj.Get("domainMax"), &dmax) && dmax.size() >= 3) {
                cmd.params[4] = dmax[0]; cmd.params[5] = dmax[1]; cmd.params[6] = dmax[2];
            }
        }
        const uint32_t lut_size = static_cast<uint32_t>(
            GetNumberOption(node_obj, "lutSize", GetNumberOption(node_obj, "size", 0.0)));
        std::vector<float> lut_vec;
        const bool has_lut = (node_obj.Has("lutData") && ReadFloatSequence(node_obj.Get("lutData"), &lut_vec)) ||
                             (node_obj.Has("data") && ReadFloatSequence(node_obj.Get("data"), &lut_vec));
        if (has_lut && lut_size >= 2u &&
            lut_vec.size() >= static_cast<size_t>(lut_size) * lut_size * lut_size * 3u) {
            cmd.lutSize = lut_size;
            lut_idx = static_cast<int>(payload->owned_luts.size());
            payload->owned_luts.push_back(std::move(lut_vec));
        }
    } else if (op == EffectOpType::SeparableGaussianBlur) {
        const double sx = GetNumberOption(node_obj, "sigmaX",
                          GetNumberOption(node_obj, "sigma", GetNumberOption(node_obj, "radius", 0.0)));
        cmd.params[0] = static_cast<float>(sx);
        cmd.params[1] = static_cast<float>(GetNumberOption(node_obj, "sigmaY", 0.0));
        const bool preserve_alpha = node_obj.Has("preserveAlpha") &&
                                    node_obj.Get("preserveAlpha").IsBoolean() &&
                                    node_obj.Get("preserveAlpha").As<Napi::Boolean>().Value();
        cmd.params[2] = preserve_alpha ? 1.0f : 0.0f;
    } else if (op == EffectOpType::DirectionalBlur) {
        cmd.params[0] = static_cast<float>(GetNumberOption(node_obj, "angleDeg",
                          GetNumberOption(node_obj, "angle", 0.0)));
        cmd.params[1] = static_cast<float>(GetNumberOption(node_obj, "lengthPx",
                          GetNumberOption(node_obj, "length", 0.0)));
        cmd.params[2] = static_cast<float>(GetNumberOption(node_obj, "samples", 15.0));
    } else if (op == EffectOpType::GlowBloom) {
        cmd.params[0] = static_cast<float>(GetNumberOption(node_obj, "threshold", 0.8));
        cmd.params[1] = static_cast<float>(GetNumberOption(node_obj, "sigma",
                          GetNumberOption(node_obj, "radius", 6.0)));
        cmd.params[2] = static_cast<float>(GetNumberOption(node_obj, "intensity", 1.0));
    } else if (op == EffectOpType::ChromaKeyDespill) {
        cmd.params[0] = 0.0f; cmd.params[1] = 1.0f; cmd.params[2] = 0.0f;
        if (node_obj.Has("keyColor")) {
            std::vector<float> kc;
            if (ReadFloatSequence(node_obj.Get("keyColor"), &kc) && kc.size() >= 3) {
                cmd.params[0] = kc[0]; cmd.params[1] = kc[1]; cmd.params[2] = kc[2];
            }
        }
        cmd.params[3] = static_cast<float>(GetNumberOption(node_obj, "similarity", 0.2));
        cmd.params[4] = static_cast<float>(GetNumberOption(node_obj, "smoothness", 0.1));
        cmd.params[5] = static_cast<float>(GetNumberOption(node_obj, "despill",
                          GetNumberOption(node_obj, "spillSuppress", 0.5)));
    } else if (op == EffectOpType::VignetteGrain) {
        cmd.params[0] = static_cast<float>(GetNumberOption(node_obj, "vignette", 0.0));
        cmd.params[1] = static_cast<float>(GetNumberOption(node_obj, "grain", 0.0));
        cmd.params[2] = static_cast<float>(GetNumberOption(node_obj, "opacity", 1.0));
        cmd.params[3] = static_cast<float>(GetNumberOption(node_obj, "seed", 0.0));
    } else if (op == EffectOpType::ToneMapACES) {
        cmd.params[0] = static_cast<float>(GetNumberOption(node_obj, "exposureScale", 1.0));
    }

    if (node_obj.Has("params")) {
        std::vector<float> raw_params;
        if (ReadFloatSequence(node_obj.Get("params"), &raw_params)) {
            const size_t n = std::min<size_t>(kMaxEffectParams, raw_params.size());
            for (size_t k = 0; k < n; ++k) cmd.params[k] = raw_params[k];
        }
    }

    payload->commands.push_back(cmd);
    payload->lut_indices.push_back(lut_idx);
    return true;
}

bool ParseEffectGraphArgs(
    const Napi::CallbackInfo& info,
    EffectGraphPayload* payload,
    Napi::Object* out_owner)
{
    Napi::Env env = info.Env();
    if (info.Length() < 5) {
        Napi::TypeError::New(
            env,
            "Expected (buffer, width, height, frameNumber, nodes[, options])")
            .ThrowAsJavaScriptException();
        return false;
    }

    if (!ExtractRawFrameView(env, info[0], &payload->is_float32, &payload->data,
                             &payload->byte_length, out_owner)) {
        return false;
    }
    if (!info[1].IsNumber() || !info[2].IsNumber() || !info[3].IsNumber() || !info[4].IsArray()) {
        Napi::TypeError::New(
            env,
            "Invalid arguments: width, height, frameNumber must be numbers and nodes must be an Array")
            .ThrowAsJavaScriptException();
        return false;
    }

    payload->width = info[1].As<Napi::Number>().Int32Value();
    payload->height = info[2].As<Napi::Number>().Int32Value();
    payload->frame_number = std::max<int32_t>(0, info[3].As<Napi::Number>().Int32Value());

    if (!ValidateFrameGeometry(env, payload->is_float32, payload->byte_length,
                               payload->width, payload->height)) {
        return false;
    }

    if (info.Length() >= 6 && info[5].IsObject()) {
        payload->backend_pref = GetStringOption(info[5].As<Napi::Object>(), "backend", "auto");
        if (payload->backend_pref != "auto" && payload->backend_pref != "cpu" &&
            payload->backend_pref != "cuda") {
            Napi::TypeError::New(env, "Invalid options.backend: expected 'auto', 'cpu', or 'cuda'")
                .ThrowAsJavaScriptException();
            return false;
        }
    }

    Napi::Array nodes_arr = info[4].As<Napi::Array>();
    const uint32_t len = nodes_arr.Length();
    payload->commands.reserve(len);
    payload->lut_indices.reserve(len);
    for (uint32_t i = 0; i < len; ++i) {
        Napi::Value elem = nodes_arr.Get(i);
        if (!elem.IsObject()) {
            Napi::TypeError::New(env, "Each effect node must be an object")
                .ThrowAsJavaScriptException();
            return false;
        }
        if (!ParseSingleEffectNode(env, elem.As<Napi::Object>(), payload)) return false;
    }
    payload->BindLutPointers();
    return true;
}

bool ParseRenderFloatArgs(
    const Napi::CallbackInfo& info,
    EffectGraphPayload* payload,
    Napi::Object* out_owner)
{
    Napi::Env env = info.Env();
    if (info.Length() < 4 || !info[0].IsTypedArray() ||
        info[0].As<Napi::TypedArray>().TypedArrayType() != napi_float32_array) {
        Napi::TypeError::New(
            env,
            "Expected (float32Array, width, height, frameNumber[, options])")
            .ThrowAsJavaScriptException();
        return false;
    }

    if (!ExtractRawFrameView(env, info[0], &payload->is_float32, &payload->data,
                             &payload->byte_length, out_owner)) {
        return false;
    }
    payload->width = info[1].As<Napi::Number>().Int32Value();
    payload->height = info[2].As<Napi::Number>().Int32Value();
    payload->frame_number = std::max<int32_t>(0, info[3].As<Napi::Number>().Int32Value());
    if (!ValidateFrameGeometry(env, true, payload->byte_length, payload->width, payload->height)) {
        return false;
    }

    if (info.Length() >= 5 && info[4].IsObject()) {
        Napi::Object opts = info[4].As<Napi::Object>();
        payload->backend_pref = GetStringOption(opts, "backend", "auto");

        const float blur = static_cast<float>(GetNumberOption(opts, "blur", 0.0));
        if (blur > 0.05f) {
            EffectNodeCmd bcmd{};
            bcmd.op = EffectOpType::SeparableGaussianBlur;
            bcmd.params[0] = blur;
            payload->commands.push_back(bcmd);
            payload->lut_indices.push_back(-1);
        }

        // Core exposure/contrast/sat/grade node
        EffectNodeCmd grade{};
        grade.op = EffectOpType::ExposureContrastSat;
        grade.params[0] = static_cast<float>(GetNumberOption(opts, "exposure", 0.0));
        grade.params[1] = static_cast<float>(GetNumberOption(opts, "brightness", 0.0));
        grade.params[2] = static_cast<float>(GetNumberOption(opts, "contrast", 1.0));
        grade.params[3] = static_cast<float>(GetNumberOption(opts, "saturation", 1.0));
        grade.params[4] = static_cast<float>(GetNumberOption(opts, "gamma", 1.0));
        grade.params[5] = static_cast<float>(GetNumberOption(opts, "temperature", 0.0));
        grade.params[6] = static_cast<float>(GetNumberOption(opts, "tint", 0.0));
        grade.params[7] = static_cast<float>(GetNumberOption(opts, "highlights", 0.0));
        grade.params[8] = static_cast<float>(GetNumberOption(opts, "shadows", 0.0));
        grade.params[9] = static_cast<float>(GetNumberOption(opts, "opacity", 1.0));
        payload->commands.push_back(grade);
        payload->lut_indices.push_back(-1);

        if (opts.Has("lutData") && opts.Has("lutSize")) {
            std::vector<float> lut_vec;
            const uint32_t lut_size = static_cast<uint32_t>(GetNumberOption(opts, "lutSize", 0.0));
            if (ReadFloatSequence(opts.Get("lutData"), &lut_vec) && lut_size >= 2u &&
                lut_vec.size() >= static_cast<size_t>(lut_size) * lut_size * lut_size * 3u) {
                EffectNodeCmd lcmd{};
                lcmd.op = EffectOpType::Lut3DTetrahedral;
                lcmd.lutSize = lut_size;
                lcmd.params[0] = static_cast<float>(GetNumberOption(opts, "lutIntensity", 1.0));
                lcmd.params[4] = 1.0f; lcmd.params[5] = 1.0f; lcmd.params[6] = 1.0f;
                const int idx = static_cast<int>(payload->owned_luts.size());
                payload->owned_luts.push_back(std::move(lut_vec));
                payload->commands.push_back(lcmd);
                payload->lut_indices.push_back(idx);
            }
        }

        if (opts.Has("toneMapAces") && opts.Get("toneMapAces").IsBoolean() &&
            opts.Get("toneMapAces").As<Napi::Boolean>().Value()) {
            EffectNodeCmd tcmd{};
            tcmd.op = EffectOpType::ToneMapACES;
            tcmd.params[0] = static_cast<float>(GetNumberOption(opts, "acesExposureScale", 1.0));
            payload->commands.push_back(tcmd);
            payload->lut_indices.push_back(-1);
        }

        const float vig = static_cast<float>(GetNumberOption(opts, "vignette", 0.0));
        const float grain = static_cast<float>(GetNumberOption(opts, "grain", 0.0));
        if (vig > 0.0f || grain > 0.0f) {
            EffectNodeCmd vcmd{};
            vcmd.op = EffectOpType::VignetteGrain;
            vcmd.params[0] = vig;
            vcmd.params[1] = grain;
            vcmd.params[2] = 1.0f;
            payload->commands.push_back(vcmd);
            payload->lut_indices.push_back(-1);
        }
    }
    payload->BindLutPointers();
    return true;
}

ExecOutcome ExecuteEffectGraphPipeline(EffectGraphPayload& payload) {
    payload.BindLutPointers();
    const auto t0 = std::chrono::steady_clock::now();
    ExecOutcome outcome;
    char err_buf[256] = {0};

    const EffectNodeCmd* cmds = payload.commands.empty() ? nullptr : payload.commands.data();
    const size_t count = payload.commands.size();

#if defined(COSMIC_HAS_CUDA)
    const bool want_cuda = (payload.backend_pref == "auto" || payload.backend_pref == "cuda");
    bool gpu_ok = false;
    if (want_cuda) {
        if (payload.is_float32) {
            gpu_ok = gpuProcessEffectGraphRGBA32F(
                reinterpret_cast<float*>(payload.data),
                payload.byte_length / sizeof(float),
                payload.width,
                payload.height,
                payload.frame_number,
                cmds,
                count,
                err_buf,
                sizeof(err_buf));
        } else {
            gpu_ok = gpuProcessEffectGraphRGBA8(
                payload.data,
                payload.byte_length,
                payload.width,
                payload.height,
                payload.frame_number,
                cmds,
                count,
                err_buf,
                sizeof(err_buf));
        }
    }
    if (gpu_ok) {
        outcome.backend = "cuda";
    } else {
        if (payload.backend_pref == "cuda") {
            outcome.fatal_error = err_buf[0] != '\0'
                ? std::string("CUDA backend unavailable: ") + err_buf
                : "CUDA backend unavailable";
            return outcome;
        }
        if (want_cuda && err_buf[0] != '\0') outcome.fallback_reason = err_buf;
        outcome.backend = "cpu";
        bool cpu_ok = payload.is_float32
            ? cpuProcessEffectGraphRGBA32F(
                  reinterpret_cast<float*>(payload.data), payload.width, payload.height,
                  payload.frame_number, cmds, count, err_buf, sizeof(err_buf))
            : cpuProcessEffectGraphRGBA8(
                  payload.data, payload.width, payload.height,
                  payload.frame_number, cmds, count, err_buf, sizeof(err_buf));
        if (!cpu_ok) outcome.fatal_error = err_buf;
    }
#else
    if (payload.backend_pref == "cuda") {
        outcome.fatal_error = "CUDA backend unavailable: built without CUDA toolkit";
        return outcome;
    }
    outcome.backend = "cpu";
    bool cpu_ok = payload.is_float32
        ? cpuProcessEffectGraphRGBA32F(
              reinterpret_cast<float*>(payload.data), payload.width, payload.height,
              payload.frame_number, cmds, count, err_buf, sizeof(err_buf))
        : cpuProcessEffectGraphRGBA8(
              payload.data, payload.width, payload.height,
              payload.frame_number, cmds, count, err_buf, sizeof(err_buf));
    if (!cpu_ok) outcome.fatal_error = err_buf;
#endif

    const auto t1 = std::chrono::steady_clock::now();
    outcome.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    return outcome;
}

Napi::Object BuildOutcomeObject(
    Napi::Env env,
    const ExecOutcome& outcome,
    int32_t width,
    int32_t height,
    bool is_float32)
{
    Napi::Object res = Napi::Object::New(env);
    res.Set("backend", Napi::String::New(env, outcome.backend));
    res.Set("elapsedMs", Napi::Number::New(env, outcome.elapsed_ms));
    res.Set("width", Napi::Number::New(env, width));
    res.Set("height", Napi::Number::New(env, height));
    res.Set("format", Napi::String::New(env, is_float32 ? "rgba32f" : "rgba8"));
    if (!outcome.fallback_reason.empty()) {
        res.Set("fallbackReason", Napi::String::New(env, outcome.fallback_reason));
    }
    return res;
}

class EffectGraphAsyncWorker final : public Napi::AsyncWorker {
public:
    EffectGraphAsyncWorker(
        Napi::Env env,
        Napi::Object buffer_owner,
        EffectGraphPayload payload)
        : Napi::AsyncWorker(env),
          deferred_(Napi::Promise::Deferred::New(env)),
          buffer_ref_(Napi::Persistent(buffer_owner)),
          payload_(std::move(payload))
    {}

    Napi::Promise GetPromise() const { return deferred_.Promise(); }

protected:
    void Execute() override {
        outcome_ = ExecuteEffectGraphPipeline(payload_);
        if (!outcome_.fatal_error.empty()) SetError(outcome_.fatal_error);
    }

    void OnOK() override {
        Napi::Env env = Napi::AsyncWorker::Env();
        Napi::Object res = BuildOutcomeObject(
            env, outcome_, payload_.width, payload_.height, payload_.is_float32);
        buffer_ref_.Reset();
        deferred_.Resolve(res);
    }

    void OnError(const Napi::Error& e) override {
        buffer_ref_.Reset();
        deferred_.Reject(e.Value());
    }

private:
    Napi::Promise::Deferred deferred_;
    Napi::ObjectReference buffer_ref_;
    EffectGraphPayload payload_;
    ExecOutcome outcome_;
};

Napi::Value ProcessEffectGraphSync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    EffectGraphPayload payload;
    if (!ParseEffectGraphArgs(info, &payload, nullptr)) return env.Null();
    ExecOutcome outcome = ExecuteEffectGraphPipeline(payload);
    if (!outcome.fatal_error.empty()) {
        Napi::Error::New(env, outcome.fatal_error).ThrowAsJavaScriptException();
        return env.Null();
    }
    return BuildOutcomeObject(env, outcome, payload.width, payload.height, payload.is_float32);
}

Napi::Value ProcessEffectGraphAsync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    EffectGraphPayload payload;
    Napi::Object owner;
    if (!ParseEffectGraphArgs(info, &payload, &owner)) return env.Undefined();
    auto* worker = new EffectGraphAsyncWorker(env, owner, std::move(payload));
    Napi::Promise promise = worker->GetPromise();
    worker->Queue();
    return promise;
}

Napi::Value RenderFrameFloatSync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    EffectGraphPayload payload;
    if (!ParseRenderFloatArgs(info, &payload, nullptr)) return env.Null();
    ExecOutcome outcome = ExecuteEffectGraphPipeline(payload);
    if (!outcome.fatal_error.empty()) {
        Napi::Error::New(env, outcome.fatal_error).ThrowAsJavaScriptException();
        return env.Null();
    }
    return BuildOutcomeObject(env, outcome, payload.width, payload.height, true);
}

Napi::Value RenderFrameFloatAsync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    EffectGraphPayload payload;
    Napi::Object owner;
    if (!ParseRenderFloatArgs(info, &payload, &owner)) return env.Undefined();
    auto* worker = new EffectGraphAsyncWorker(env, owner, std::move(payload));
    Napi::Promise promise = worker->GetPromise();
    worker->Queue();
    return promise;
}

Napi::Value ParseCubeLutNapi(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsString()) {
        Napi::TypeError::New(env, "parseCubeLut requires a .cube string").ThrowAsJavaScriptException();
        return env.Null();
    }
    const ParsedCubeLut lut = ParseCubeLutText(info[0].As<Napi::String>().Utf8Value());
    Napi::Object obj = Napi::Object::New(env);
    obj.Set("valid", Napi::Boolean::New(env, lut.valid));
    obj.Set("size", Napi::Number::New(env, lut.size));
    obj.Set("title", Napi::String::New(env, lut.title));
    obj.Set("error", Napi::String::New(env, lut.error));

    Napi::Array dmin = Napi::Array::New(env, 3);
    Napi::Array dmax = Napi::Array::New(env, 3);
    for (uint32_t i = 0; i < 3; ++i) {
        dmin.Set(i, Napi::Number::New(env, lut.domainMin[i]));
        dmax.Set(i, Napi::Number::New(env, lut.domainMax[i]));
    }
    obj.Set("domainMin", dmin);
    obj.Set("domainMax", dmax);

    Napi::Float32Array f32 = Napi::Float32Array::New(env, lut.data.size());
    if (!lut.data.empty()) {
        std::memcpy(f32.Data(), lut.data.data(), lut.data.size() * sizeof(float));
    }
    obj.Set("data", f32);
    return obj;
}

Napi::Value ComputeVideoScopesNapi(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 3 || !info[1].IsNumber() || !info[2].IsNumber()) {
        Napi::TypeError::New(env, "Expected (buffer, width, height[, bins])")
            .ThrowAsJavaScriptException();
        return env.Null();
    }
    bool is_float32 = false;
    uint8_t* raw = nullptr;
    size_t byte_len = 0;
    if (!ExtractRawFrameView(env, info[0], &is_float32, &raw, &byte_len, nullptr)) {
        return env.Null();
    }
    const int32_t width = info[1].As<Napi::Number>().Int32Value();
    const int32_t height = info[2].As<Napi::Number>().Int32Value();
    if (!ValidateFrameGeometry(env, is_float32, byte_len, width, height)) {
        return env.Null();
    }
    int32_t bins = 64;
    if (info.Length() >= 4 && info[3].IsNumber()) {
        bins = std::min(256, std::max(8, info[3].As<Napi::Number>().Int32Value()));
    }

    const size_t plane = static_cast<size_t>(bins) * static_cast<size_t>(bins);
    Napi::Uint32Array waveform = Napi::Uint32Array::New(env, plane);
    Napi::Uint32Array parade = Napi::Uint32Array::New(env, plane * 3u);
    Napi::Uint32Array vectorscope = Napi::Uint32Array::New(env, plane);

    const bool ok = cpuComputeVideoScopes(
        is_float32 ? nullptr : raw,
        is_float32 ? reinterpret_cast<const float*>(raw) : nullptr,
        width,
        height,
        bins,
        waveform.Data(),
        parade.Data(),
        vectorscope.Data());
    if (!ok) {
        Napi::Error::New(env, "computeVideoScopes failed").ThrowAsJavaScriptException();
        return env.Null();
    }

    Napi::Object out = Napi::Object::New(env);
    out.Set("bins", Napi::Number::New(env, bins));
    out.Set("waveform", waveform);
    out.Set("paradeRgb", parade);
    out.Set("vectorscope", vectorscope);
    return out;
}

class CompositeLayersAsyncWorker : public Napi::AsyncWorker {
public:
    CompositeLayersAsyncWorker(
        Napi::Env env,
        Napi::Object dstOwner,
        uint8_t* dstPtr,
        int32_t width,
        int32_t height,
        std::vector<Napi::ObjectReference> layerOwners,
        std::vector<CompositeLayerCmd> layers)
        : Napi::AsyncWorker(env),
          deferred_(Napi::Promise::Deferred::New(env)),
          dstOwner_(Napi::Persistent(dstOwner)),
          dstPtr_(dstPtr),
          width_(width),
          height_(height),
          layerOwners_(std::move(layerOwners)),
          layers_(std::move(layers)) {}

    ~CompositeLayersAsyncWorker() override {
        dstOwner_.Reset();
        for (auto& ref : layerOwners_) {
            ref.Reset();
        }
    }

    Napi::Promise GetPromise() { return deferred_.Promise(); }

protected:
    void Execute() override {
        const auto t0 = std::chrono::steady_clock::now();
        char err[256] = {0};
        const bool ok = cpuCompositeLayersRGBA8(
            dstPtr_,
            width_,
            height_,
            layers_.data(),
            layers_.size(),
            err,
            sizeof(err));
        const auto t1 = std::chrono::steady_clock::now();
        elapsedMs_ = std::chrono::duration<double, std::milli>(t1 - t0).count();
        if (!ok) {
            SetError(err[0] ? err : "cpuCompositeLayersRGBA8 failed");
        }
    }

    void OnOK() override {
        Napi::Env env = Env();
        Napi::Object obj = Napi::Object::New(env);
        obj.Set("backend", Napi::String::New(env, "cpu"));
        obj.Set("width", Napi::Number::New(env, width_));
        obj.Set("height", Napi::Number::New(env, height_));
        obj.Set("layerCount", Napi::Number::New(env, static_cast<double>(layers_.size())));
        obj.Set("elapsedMs", Napi::Number::New(env, elapsedMs_));
        deferred_.Resolve(obj);
    }

    void OnError(const Napi::Error& err) override {
        deferred_.Reject(err.Value());
    }

private:
    Napi::Promise::Deferred deferred_;
    Napi::ObjectReference dstOwner_;
    uint8_t* dstPtr_ = nullptr;
    int32_t width_ = 0;
    int32_t height_ = 0;
    std::vector<Napi::ObjectReference> layerOwners_;
    std::vector<CompositeLayerCmd> layers_;
    double elapsedMs_ = 0.0;
};

BlendMode ParseBlendModeString(const std::string& name) {
    if (name == "multiply") return BlendMode::Multiply;
    if (name == "screen") return BlendMode::Screen;
    if (name == "add") return BlendMode::Add;
    if (name == "overlay") return BlendMode::Overlay;
    return BlendMode::Normal;
}

Napi::Value CompositeLayersAsync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 4 || !info[1].IsNumber() || !info[2].IsNumber() || !info[3].IsArray()) {
        Napi::TypeError::New(env, "Expected (dstBuffer, width, height, layers)")
            .ThrowAsJavaScriptException();
        return env.Undefined();
    }
    bool is_float32 = false;
    uint8_t* dstRaw = nullptr;
    size_t dstLen = 0;
    Napi::Object dstOwner;
    if (!ExtractRawFrameView(env, info[0], &is_float32, &dstRaw, &dstLen, &dstOwner)) {
        return env.Undefined();
    }
    if (is_float32) {
        Napi::TypeError::New(env, "compositeLayersAsync requires RGBA8 destination buffer")
            .ThrowAsJavaScriptException();
        return env.Undefined();
    }
    const int32_t width = info[1].As<Napi::Number>().Int32Value();
    const int32_t height = info[2].As<Napi::Number>().Int32Value();
    if (!ValidateFrameGeometry(env, false, dstLen, width, height)) {
        return env.Undefined();
    }

    const size_t expectedBytes = static_cast<size_t>(width) * static_cast<size_t>(height) * 4u;
    Napi::Array arr = info[3].As<Napi::Array>();
    std::vector<Napi::ObjectReference> layerOwners;
    std::vector<CompositeLayerCmd> cmds;
    layerOwners.reserve(arr.Length());
    cmds.reserve(arr.Length());

    for (uint32_t i = 0; i < arr.Length(); ++i) {
        Napi::Value item = arr.Get(i);
        if (!item.IsObject()) continue;
        Napi::Object layerObj = item.As<Napi::Object>();
        bool lFloat = false;
        uint8_t* lPtr = nullptr;
        size_t lLen = 0;
        Napi::Object lOwner;
        if (!layerObj.Has("buffer") ||
            !ExtractRawFrameView(env, layerObj.Get("buffer"), &lFloat, &lPtr, &lLen, &lOwner)) {
            return env.Undefined();
        }
        if (lFloat || lLen != expectedBytes) {
            Napi::RangeError::New(env, "Each composite layer buffer must match destination RGBA8 byteLength")
                .ThrowAsJavaScriptException();
            return env.Undefined();
        }
        CompositeLayerCmd cmd;
        cmd.rgba8 = lPtr;
        cmd.opacity = layerObj.Has("opacity") && layerObj.Get("opacity").IsNumber()
                          ? layerObj.Get("opacity").As<Napi::Number>().FloatValue()
                          : 1.0f;
        if (layerObj.Has("blendMode") && layerObj.Get("blendMode").IsString()) {
            cmd.blendMode = ParseBlendModeString(layerObj.Get("blendMode").As<Napi::String>().Utf8Value());
        } else if (layerObj.Has("blendMode") && layerObj.Get("blendMode").IsNumber()) {
            cmd.blendMode = static_cast<BlendMode>(layerObj.Get("blendMode").As<Napi::Number>().Uint32Value());
        }
        layerOwners.push_back(Napi::Persistent(lOwner));
        cmds.push_back(cmd);
    }

    auto* worker = new CompositeLayersAsyncWorker(
        env, dstOwner, dstRaw, width, height, std::move(layerOwners), std::move(cmds));
    Napi::Promise promise = worker->GetPromise();
    worker->Queue();
    return promise;
}

Napi::Value Shutdown(const Napi::CallbackInfo& info) {
    FrameBufferPool::Instance().Clear();
    ShutdownSharedTextures();
#if defined(COSMIC_HAS_CUDA)
    gpuShutdown();
#endif
    return Napi::Boolean::New(info.Env(), true);
}

} // namespace

Napi::Object InitModule(Napi::Env env, Napi::Object exports) {
    exports.Set("allocateSharedFrame", Napi::Function::New(env, AllocateSharedFrame));
    exports.Set("renderFrame", Napi::Function::New(env, RenderFrameSync));
    exports.Set("renderFrameCUDA", Napi::Function::New(env, RenderFrameCUDA_Compat));
    exports.Set("renderFrameAsync", Napi::Function::New(env, RenderFrameAsync));
    exports.Set("renderFrameFloat", Napi::Function::New(env, RenderFrameFloatSync));
    exports.Set("renderFrameFloatAsync", Napi::Function::New(env, RenderFrameFloatAsync));
    exports.Set("processEffectGraph", Napi::Function::New(env, ProcessEffectGraphSync));
    exports.Set("processEffectGraphAsync", Napi::Function::New(env, ProcessEffectGraphAsync));
    exports.Set("parseCubeLut", Napi::Function::New(env, ParseCubeLutNapi));
    exports.Set("computeVideoScopes", Napi::Function::New(env, ComputeVideoScopesNapi));
    exports.Set("compositeLayersAsync", Napi::Function::New(env, CompositeLayersAsync));
    exports.Set("getDeviceInfo", Napi::Function::New(env, GetDeviceInfo));
    exports.Set("shutdown", Napi::Function::New(env, Shutdown));
    RegisterSharedTextureExports(env, exports);

    env.AddCleanupHook([]() {
        FrameBufferPool::Instance().Clear();
        ShutdownSharedTextures();
#if defined(COSMIC_HAS_CUDA)
        gpuShutdown();
#endif
    });

    return exports;
}

} // namespace cosmic

namespace {
Napi::Object InitCosmicEngine(Napi::Env env, Napi::Object exports) {
    return cosmic::InitModule(env, exports);
}
} // namespace

NODE_API_MODULE(cosmic_engine, InitCosmicEngine)
