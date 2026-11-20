using System;
using System.Diagnostics;
using System.IO;
using System.Security.Principal;
using System.Threading;

internal static class WindowsWorkbench
{
    [MTAThread]
    private static int Main(string[] args)
    {
        var identity = WindowsIdentity.GetCurrent();
        if (!String.Equals(identity.Name, Environment.MachineName + @"\Workbench", StringComparison.OrdinalIgnoreCase)
            || new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator))
        {
            Console.Error.WriteLine("Use the standard local Workbench Windows account.");
            return 2;
        }
        if (args.Length == 2 && (args[0] == "observe" || args[0] == "cold"))
            return ObserveRail.Run(args[1], args[0] == "cold");
        if (args.Length != 0) return 2;

        bool first;
        using (var mutex = new Mutex(true, @"Local\WindowsWorkbenchRunner", out first))
        {
            if (!first) return 0;
            string node = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
            string root = AppDomain.CurrentDomain.BaseDirectory;
            var start = new ProcessStartInfo(node, "\"" + Path.Combine(root, "worker.mjs") + "\"");
            start.UseShellExecute = false;
            start.WorkingDirectory = root;
            Console.WriteLine("Windows Workbench is running. Leave this account signed in. Close this console to stop.");
            int backoffSeconds = 5;
            for (;;)
            {
                using (var worker = Process.Start(start))
                {
                    worker.WaitForExit();
                    if (worker.ExitCode == 0) return 0;
                }
                Console.Error.WriteLine("Workbench interrupted. Retrying in {0} seconds.", backoffSeconds);
                Thread.Sleep(TimeSpan.FromSeconds(backoffSeconds));
                backoffSeconds = Math.Min(backoffSeconds * 2, 60);
            }
        }
    }
}
