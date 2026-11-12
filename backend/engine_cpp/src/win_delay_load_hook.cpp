#if defined(_WIN32)

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#include <windows.h>
#include <delayimp.h>
#include <string.h>

static FARPROC WINAPI cosmic_load_exe_hook(unsigned int event, PDelayLoadInfo info) {
  if (event != dliNotePreLoadLibrary || !info || !info->szDll) {
    return nullptr;
  }

  if (_stricmp(info->szDll, "node.exe") != 0) {
    return nullptr;
  }

  HMODULE host = GetModuleHandleW(L"libnode.dll");
  if (host == nullptr) {
    host = GetModuleHandleW(nullptr);
  }
  return reinterpret_cast<FARPROC>(host);
}

#if defined(__MINGW32__) || defined(__GNUC__)
extern "C" {
  PfnDliHook __pfnDliNotifyHook2 = cosmic_load_exe_hook;
}
#else
decltype(__pfnDliNotifyHook2) __pfnDliNotifyHook2 = cosmic_load_exe_hook;
#endif

#endif
