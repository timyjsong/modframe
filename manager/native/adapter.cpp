#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <cwchar>
#include <cstdio>
#include <cstdlib>
#include <string>
#include "target.h"

static const wchar_t* messageName = L"ModManager.DevRuntimeProbe.20261203";

#ifndef MOD_MANAGER_DRIVER
#include "v8.h"
#include <cstring>

static HMODULE ownModule;
BOOL WINAPI DllMain(HINSTANCE module, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) ownModule = module;
    return TRUE;
}

static std::string bootstrapSource() {
    wchar_t file[32768] = {};
    DWORD length = GetModuleFileNameW(ownModule, file, 32768);
    if (!length || length >= 32768) return {};
    std::wstring path(file, length);
    path.resize(path.find_last_of(L"\\/") + 1);
    path += L"bootstrap.cjs";
    int count = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, path.c_str(), -1, nullptr, 0, nullptr, nullptr);
    if (!count) return {};
    std::string utf8(count, '\0');
    WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, path.c_str(), -1, utf8.data(), count, nullptr, nullptr);
    utf8.pop_back();
    std::string literal = "\"";
    for (char ch : utf8) {
        if (static_cast<unsigned char>(ch) < 32) return {};
        if (ch == '\\' || ch == '"') literal += '\\';
        literal += ch;
    }
    literal += '"';
    return "setImmediate(() => { try { process.getBuiltinModule('module').createRequire(process.resourcesPath + '/app.asar/package.json')(" + literal + ").attach(); } catch {} });";
}

namespace node {
class Environment;
__declspec(dllimport) Environment* GetCurrentEnvironment(v8::Local<v8::Context> context);
}

static void inspectContext(HMODULE runtime, v8::Isolate* isolate, bool& hasContext, bool& hasNode, bool& directHandles, bool& executed) {
    // Use exported scope operations: they honor this runtime's build configuration.
    using ScopeStart = void (*)(void*, v8::Isolate*);
    using ScopeEnd = void (*)(void*);
    auto enter = reinterpret_cast<ScopeStart>(GetProcAddress(runtime, "??0HandleScope@v8@@QEAA@PEAVIsolate@1@@Z"));
    auto leave = reinterpret_cast<ScopeEnd>(GetProcAddress(runtime, "??1HandleScope@v8@@QEAA@XZ"));
    if (!enter || !leave) return;
    alignas(v8::HandleScope) unsigned char storage[sizeof(v8::HandleScope)] = {};
    enter(storage, isolate);
    auto context = isolate->GetCurrentContext();
    uintptr_t representation = 0;
    static_assert(sizeof(context) == sizeof(representation));
    memcpy(&representation, &context, sizeof(representation));
    hasContext = representation != 0;
    directHandles = (representation & 1) != 0;
    if (hasContext) hasNode = node::GetCurrentEnvironment(context) != nullptr;
    if (hasNode && !directHandles) {
        v8::TryCatch caught(isolate);
        v8::Local<v8::String> source;
        v8::Local<v8::Script> script;
        const std::string bootstrap = bootstrapSource();
        if (!bootstrap.empty() && v8::String::NewFromUtf8(isolate, bootstrap.c_str()).ToLocal(&source) && v8::Script::Compile(context, source).ToLocal(&script)) {
            executed = !script->Run(context).IsEmpty();
        }
    }
    leave(storage);
}

extern "C" __declspec(dllexport) LRESULT CALLBACK ProbeHook(int code, WPARAM action, LPARAM payload) {
    if (code < 0 || action != PM_REMOVE || !payload) return CallNextHookEx(nullptr, code, action, payload);
    const MSG* message = reinterpret_cast<const MSG*>(payload);
    if (message->message != RegisterWindowMessageW(messageName)) return CallNextHookEx(nullptr, code, action, payload);
    // The installation policy excludes other profiles and already-running apps.
    if (!target::profileMatches(GetCurrentProcess(), ownModule)) return CallNextHookEx(nullptr, code, action, payload);
    HMODULE runtime = GetModuleHandleW(L"chrome.dll");
    auto current = runtime ? reinterpret_cast<void* (*)()>(GetProcAddress(runtime, "?TryGetCurrent@Isolate@v8@@SAPEAV12@XZ")) : nullptr;
    void* isolate = current ? current() : nullptr;
    auto version = runtime ? reinterpret_cast<const char* (*)()>(GetProcAddress(runtime, "?GetVersion@V8@v8@@SAPEBDXZ")) : nullptr;
    auto inContext = runtime ? reinterpret_cast<bool (*)(void*)>(GetProcAddress(runtime, "?InContext@Isolate@v8@@QEAA_NXZ")) : nullptr;
    bool hasContext = false, hasNode = false, directHandles = false, executed = false;
    if (isolate && inContext && inContext(isolate) && version && strcmp(version(), qualified::v8Version) == 0) {
        inspectContext(runtime, static_cast<v8::Isolate*>(isolate), hasContext, hasNode, directHandles, executed);
    }
    return CallNextHookEx(nullptr, code, action, payload);
}
#else
int wmain(int argc, wchar_t** argv) {
    if (argc == 3 && wcscmp(argv[1], L"--target") == 0) return target::describe(wcstoul(argv[2], nullptr, 10));
    if (argc == 3 && wcscmp(argv[1], L"--owner") == 0) return target::describeOwner(wcstoul(argv[2], nullptr, 10));
    if (argc != 4) return 2;
    DWORD target = wcstoul(argv[1], nullptr, 10), thread = wcstoul(argv[2], nullptr, 10);
    if (!target || !thread || target == GetCurrentProcessId()) return 3;
    // Revalidate at the point of attachment, including on every startup retry.
    int validation = target::describe(target, false);
    if (validation != 0) return validation;
    HANDLE handle = OpenThread(THREAD_QUERY_LIMITED_INFORMATION, FALSE, thread);
    if (!handle || GetProcessIdOfThread(handle) != target) { if (handle) CloseHandle(handle); return 4; }
    CloseHandle(handle);
    HMODULE library = LoadLibraryExW(argv[3], nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    if (!library) { printf("{\"stage\":\"load\",\"error\":%lu}\n", GetLastError()); return 5; }
    auto callback = reinterpret_cast<HOOKPROC>(GetProcAddress(library, "ProbeHook"));
    HHOOK hook = callback ? SetWindowsHookExW(WH_GETMESSAGE, callback, library, thread) : nullptr;
    if (!hook) { printf("{\"stage\":\"hook\",\"error\":%lu}\n", GetLastError()); FreeLibrary(library); return 6; }
    BOOL posted = PostThreadMessageW(thread, RegisterWindowMessageW(messageName), 0, 0);
    DWORD postError = posted ? 0 : GetLastError();
    Sleep(2000);
    BOOL removed = UnhookWindowsHookEx(hook);
    printf("{\"hookInstalled\":true,\"messagePosted\":%s,\"postError\":%lu,\"hookRemoved\":%s}\n", posted ? "true" : "false", postError, removed ? "true" : "false");
    FreeLibrary(library);
    return posted && removed ? 0 : 7;
}
#endif
