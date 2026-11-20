using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Windows.Automation;

// Run inside the dedicated Windows session. Only the two named accessibility
// elements are queried. Report files contain fixed status values, never UI text.
internal static class ObserveRail
{
    private const string AppId = "OpenAI.Codex_2p2nqsd0c76g0!App";

    private static readonly Condition Navigation = new PropertyCondition(
        AutomationElement.NameProperty, "App navigation");
    private static readonly Condition PluginButton = new AndCondition(
        new PropertyCondition(AutomationElement.NameProperty, "Desktop Mods"),
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
        new PropertyCondition(AutomationElement.IsOffscreenProperty, false));

    private static bool IsTestProcess(Process process, int session, string executable)
    {
        return process.SessionId == session &&
            String.Equals(process.MainModule.FileName, executable, StringComparison.OrdinalIgnoreCase);
    }

    private static void Inspect(int session, string executable, out bool running, out bool rail, out bool item)
    {
        running = rail = item = false;
        foreach (Process process in Process.GetProcessesByName("ChatGPT"))
        using (process)
        {
            try
            {
                if (!IsTestProcess(process, session, executable)) continue;
                running = true;
                if (process.MainWindowHandle == IntPtr.Zero) continue;
                var window = AutomationElement.FromHandle(process.MainWindowHandle);
                var nav = window.FindFirst(TreeScope.Descendants, Navigation);
                if (nav == null || nav.Current.IsOffscreen) continue;
                rail = true;
                if (nav.FindFirst(TreeScope.Descendants, PluginButton) != null) item = true;
            }
            catch (InvalidOperationException) { } // Process or accessibility element went away.
            catch (ElementNotAvailableException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }
    }

    [MTAThread]
    private static int Main(string[] args)
    {
        if (!String.Equals(Environment.UserName, "RailTest", StringComparison.OrdinalIgnoreCase))
        {
            Console.Error.WriteLine("Run this observer in the RailTest Windows session.");
            return 2;
        }
        if (args.Length != 1 || !File.Exists(args[0])) return 2;
        int session = Process.GetCurrentProcess().SessionId;
        bool running, rail, item;
        Inspect(session, args[0], out running, out rail, out item);
        string launch = running ? "already-running" : "registered-Start-entry";
        string result = "rail-unobserved";
        try
        {
            if (!running)
            {
                using (Process.Start("explorer.exe", @"shell:AppsFolder\" + AppId)) { }
            }
            Console.WriteLine("Sign in to ChatGPT here if needed. You may then switch users.");
            var elapsed = Stopwatch.StartNew();
            var railVisible = new Stopwatch();
            while (elapsed.Elapsed < TimeSpan.FromMinutes(15))
            {
                Inspect(session, args[0], out running, out rail, out item);
                if (item) { result = "plugin-button-visible"; break; }
                if (rail) railVisible.Start(); else railVisible.Reset();
                if (railVisible.Elapsed >= TimeSpan.FromSeconds(45))
                {
                    result = "rail-visible-plugin-button-unobserved";
                    break;
                }
                Thread.Sleep(2000);
            }
        }
        catch (Exception)
        {
            result = "observation-error";
        }
        string directory = Environment.GetFolderPath(Environment.SpecialFolder.CommonDocuments);
        string name = "DesktopMods-RailTest-result-" + Guid.NewGuid().ToString("N") + ".txt";
        File.WriteAllLines(Path.Combine(directory, name), new[] { launch, result });
        Console.WriteLine(result);
        return result == "plugin-button-visible" ? 0 : 1;
    }
}
