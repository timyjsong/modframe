#include <windows.h>
#include <shellapi.h>
#include <string>

// Task Scheduler starts this GUI-subsystem binary, so no console can flash.
// It launches only the installation's configured Node entry and exits afterward.
int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
  int count = 0;
  auto args = CommandLineToArgvW(GetCommandLineW(), &count);
  if (!args) return 1;
  if (count != 4) { LocalFree(args); return 1; }
  std::wstring node = args[1], entry = args[2], pid = args[3];
  LocalFree(args);
  if (node.find(L'"') != node.npos || entry.find(L'"') != entry.npos ||
      pid.empty() || pid.find_first_not_of(L"0123456789") != pid.npos) return 2;
  std::wstring command = L"\"" + node + L"\" \"" + entry + L"\" " + pid;
  STARTUPINFOW startup{};
  startup.cb = sizeof(startup);
  PROCESS_INFORMATION child{};
  if (!CreateProcessW(node.c_str(), command.data(), nullptr, nullptr, FALSE,
                      CREATE_NO_WINDOW, nullptr, nullptr, &startup, &child)) return 3;
  CloseHandle(child.hThread);
  if (WaitForSingleObject(child.hProcess, 120000) == WAIT_TIMEOUT) {
    TerminateProcess(child.hProcess, 4);
    WaitForSingleObject(child.hProcess, 5000);
  }
  DWORD result = 4;
  GetExitCodeProcess(child.hProcess, &result);
  CloseHandle(child.hProcess);
  return static_cast<int>(result);
}
