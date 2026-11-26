#pragma once

#include <napi.h>

namespace cosmic {

void RegisterSharedTextureExports(Napi::Env env, Napi::Object exports);
void ShutdownSharedTextures();

} // namespace cosmic
