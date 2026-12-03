#pragma once
#include <appmodel.h>
#include <tlhelp32.h>
#include <winternl.h>
#include <bcrypt.h>
#include <shellapi.h>
#include <vector>
#include <algorithm>

namespace target {
struct Handle {
    HANDLE value;
    explicit Handle(HANDLE handle) : value(handle) {}
    ~Handle() { if (value && value != INVALID_HANDLE_VALUE) CloseHandle(value); }
    Handle(const Handle&) = delete;
    Handle& operator=(const Handle&) = delete;
    explicit operator bool() const { return value && value != INVALID_HANDLE_VALUE; }
};
static bool read(HANDLE process, const void* address, void* output, SIZE_T size) {
    SIZE_T received = 0;
    return ReadProcessMemory(process, address, output, size, &received) && received == size;
}
static std::wstring policyPath(HMODULE module = nullptr) {
    wchar_t file[32768]{};
    auto length = GetModuleFileNameW(module, file, 32768);
    if (!length || length >= 32768) return {};
    std::wstring name(file, length);
    return name.substr(0, name.find_last_of(L"\\/") + 1) + L"policy.ini";
}
static bool profileMatches(HANDLE process, HMODULE module = nullptr) {
    auto policy = policyPath(module);
    if (policy.empty()) return false;
    wchar_t mode[32]{}, profilePath[32768]{}, minimum[32]{};
    GetPrivateProfileStringW(L"activation", L"mode", L"", mode, 32, policy.c_str());
    GetPrivateProfileStringW(L"activation", L"profile", L"", profilePath, 32768, policy.c_str());
    GetPrivateProfileStringW(L"activation", L"minimumCreationTime", L"", minimum, 32, policy.c_str());
    wchar_t* end = nullptr;
    auto earliest = _wcstoui64(minimum, &end, 10);
    FILETIME created{}, exited{}, kernel{}, user{};
    if (!earliest || !end || *end || !GetProcessTimes(process, &created, &exited, &kernel, &user)) return false;
    ULARGE_INTEGER time{};
    time.LowPart = created.dwLowDateTime; time.HighPart = created.dwHighDateTime;
    if (time.QuadPart < earliest) return false;
    using Query = NTSTATUS (NTAPI *)(HANDLE, PROCESSINFOCLASS, PVOID, ULONG, PULONG);
    auto query = reinterpret_cast<Query>(GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQueryInformationProcess"));
    PROCESS_BASIC_INFORMATION basic{};
    PEB peb{};
    RTL_USER_PROCESS_PARAMETERS parameters{};
    if (!query || query(process, ProcessBasicInformation, &basic, sizeof(basic), nullptr) < 0 ||
        !read(process, basic.PebBaseAddress, &peb, sizeof(peb)) ||
        !read(process, peb.ProcessParameters, &parameters, sizeof(parameters)) ||
        !parameters.CommandLine.Length || parameters.CommandLine.Length > 32766 || parameters.CommandLine.Length % sizeof(wchar_t)) return false;
    std::wstring command(parameters.CommandLine.Length / sizeof(wchar_t), L'\0');
    if (!read(process, parameters.CommandLine.Buffer, command.data(), parameters.CommandLine.Length)) return false;
    std::wstring expected(profilePath);
    std::replace(expected.begin(), expected.end(), L'/', L'\\');
    int count = 0;
    auto args = CommandLineToArgvW(command.c_str(), &count);
    if (!args) return false;
    bool headless = false, profile = false, child = false, explicitProfile = false;
    for (int i = 1; i < count; ++i) {
        std::wstring arg = args[i];
        std::replace(arg.begin(), arg.end(), L'/', L'\\');
        headless |= arg == L"--headless=new";
        if (arg.find(L"--user-data-dir=") == 0) {
            explicitProfile = true;
            profile = _wcsicmp(arg.c_str() + 16, expected.c_str()) == 0;
        }
        if (arg == L"--user-data-dir") explicitProfile = true;
        child |= arg.find(L"--type=") == 0;
    }
    LocalFree(args);
    if (child) return false;
    if (wcscmp(mode, L"development") == 0) return headless && profile && !expected.empty();
    if (wcscmp(mode, L"everyday") == 0) return !explicitProfile && !headless && expected.empty();
    return false;
}
static bool runtimeMatches(const std::wstring& path) {
    Handle file(CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr));
    if (!file) return false;
    BCRYPT_ALG_HANDLE algorithm = nullptr;
    BCRYPT_HASH_HANDLE hash = nullptr;
    bool matched = false;
    if (BCryptOpenAlgorithmProvider(&algorithm, BCRYPT_SHA256_ALGORITHM, nullptr, 0) >= 0 &&
        BCryptCreateHash(algorithm, &hash, nullptr, 0, nullptr, 0, 0) >= 0) {
        std::vector<unsigned char> buffer(1024 * 1024);
        DWORD bytes = 0;
        bool ok = true;
        for (;;) {
            if (!ReadFile(file.value, buffer.data(), static_cast<DWORD>(buffer.size()), &bytes, nullptr)) { ok = false; break; }
            if (!bytes) break;
            if (BCryptHashData(hash, buffer.data(), bytes, 0) < 0) { ok = false; break; }
        }
        unsigned char digest[32]{};
        constexpr unsigned char expected[32] = {0x57,0xe6,0xaf,0xa8,0x82,0xdb,0x9f,0x4a,0x53,0x89,0xfd,0xb3,0xb1,0xdd,0xc4,0xb7,0x4b,0x71,0xb3,0xb8,0x49,0xe0,0xa0,0xc1,0xad,0x23,0x14,0x9d,0xca,0xcf,0xb3,0x0d};
        matched = ok && BCryptFinishHash(hash, digest, sizeof(digest), 0) >= 0 && memcmp(digest, expected, sizeof(digest)) == 0;
    }
    if (hash) BCryptDestroyHash(hash);
    if (algorithm) BCryptCloseAlgorithmProvider(algorithm, 0);
    return matched;
}
static DWORD mainThread(DWORD pid) {
    Handle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0));
    if (!snapshot) return 0;
    THREADENTRY32 entry{};
    entry.dwSize = sizeof(entry);
    DWORD result = 0;
    FILETIME oldest{MAXDWORD, MAXDWORD};
    if (Thread32First(snapshot.value, &entry)) do {
        if (entry.th32OwnerProcessID != pid) continue;
        Handle thread(OpenThread(THREAD_QUERY_LIMITED_INFORMATION, FALSE, entry.th32ThreadID));
        FILETIME created{}, exited{}, kernel{}, user{};
        if (thread && GetThreadTimes(thread.value, &created, &exited, &kernel, &user) && CompareFileTime(&created, &oldest) < 0) {
            oldest = created; result = entry.th32ThreadID;
        }
    } while (Thread32Next(snapshot.value, &entry));
    return result;
}
static int describe(DWORD pid, bool output = true) {
    DWORD session = 0, ownSession = 0;
    if (!pid || !ProcessIdToSessionId(pid, &session) || !ProcessIdToSessionId(GetCurrentProcessId(), &ownSession) || session != ownSession) return 10;
    Handle process(OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, FALSE, pid));
    if (!process) return 11;
    wchar_t package[512]{};
    UINT32 packageLength = 512;
    if (GetPackageFullName(process.value, &packageLength, package) != ERROR_SUCCESS ||
        wcscmp(package, L"OpenAI.Codex_26.1123.13983.0_x64__2p2nqsd0c76g0") != 0) return 12;
    wchar_t image[32768]{};
    DWORD imageLength = 32768;
    if (!QueryFullProcessImageNameW(process.value, 0, image, &imageLength)) return 13;
    std::wstring executable(image, imageLength);
    auto separator = executable.find_last_of(L"\\/");
    if (separator == executable.npos || _wcsicmp(executable.c_str() + separator + 1, L"ChatGPT.exe") != 0 || !profileMatches(process.value)) return 14;
    if (!runtimeMatches(executable.substr(0, separator + 1) + L"chrome.dll")) return 15;
    DWORD thread = mainThread(pid);
    if (!thread) return 16;
    if (output) printf("{\"pid\":%lu,\"thread\":%lu,\"packageVersion\":\"26.1123.13983.0\"}\n", pid, thread);
    return 0;
}
static int describeOwner(DWORD pid) {
    Handle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    if (!snapshot) return 17;
    std::vector<PROCESSENTRY32W> processes;
    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof(entry);
    if (Process32FirstW(snapshot.value, &entry)) do { processes.push_back(entry); } while (Process32NextW(snapshot.value, &entry));
    for (int depth = 0; depth < 12; ++depth) {
        auto found = std::find_if(processes.begin(), processes.end(), [pid](const auto& process) { return process.th32ProcessID == pid; });
        if (found == processes.end() || !found->th32ParentProcessID) break;
        auto parentId = found->th32ParentProcessID;
        Handle child(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
        Handle parent(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, parentId));
        FILETIME childCreated{}, parentCreated{}, exited{}, kernel{}, user{};
        if (!child || !parent ||
            !GetProcessTimes(child.value, &childCreated, &exited, &kernel, &user) ||
            !GetProcessTimes(parent.value, &parentCreated, &exited, &kernel, &user) ||
            CompareFileTime(&parentCreated, &childCreated) > 0) break;
        int result = describe(parentId);
        if (result == 0 || result == 15) return result;
        pid = parentId;
    }
    return 18;
}
}
