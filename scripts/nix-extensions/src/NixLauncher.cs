using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Nix")]
[assembly: AssemblyProduct("Nix")]
[assembly: AssemblyCompany("Nix Studio")]
[assembly: AssemblyDescription("Nix — Standalone Motion Graphics & Compositing Studio")]
[assembly: AssemblyVersion("2.2.0.0")]
[assembly: AssemblyFileVersion("2.2.0.0")]

namespace NixLauncher
{
    internal static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        private static readonly HttpClient Http = CreateHttpClient();

        private static HttpClient CreateHttpClient()
        {
            var client = new HttpClient();
            client.Timeout = TimeSpan.FromMilliseconds(1500);
            return client;
        }

        private static void ApplyOfflineEnv(ProcessStartInfo psi, string nixRoot, string dataDir)
        {
            string binDir = Path.Combine(nixRoot, "bin");
            string existingPath = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;

            psi.EnvironmentVariables["EFFECTCRAFT_CONFIG_DIR"] = dataDir;
            psi.EnvironmentVariables["NIX_CONFIG_DIR"] = dataDir;
            psi.EnvironmentVariables["NIX_ROOT"] = nixRoot;
            psi.EnvironmentVariables["NIX_CONTROL_PORT"] = "9877";
            psi.EnvironmentVariables["NIX_BRIDGE_PORT"] = "9878";
            psi.EnvironmentVariables["NIX_OFFLINE"] = "1";
            psi.EnvironmentVariables["HF_HUB_OFFLINE"] = "1";
            psi.EnvironmentVariables["TRANSFORMERS_OFFLINE"] = "1";
            psi.EnvironmentVariables["NO_UPDATE_CHECK"] = "1";
            psi.EnvironmentVariables["DO_NOT_TRACK"] = "1";
            psi.EnvironmentVariables["PIP_NO_INDEX"] = "1";
            psi.EnvironmentVariables["SERVER_HOST"] = "127.0.0.1";
            psi.EnvironmentVariables["SERVER_PORT"] = "5000";
            psi.EnvironmentVariables["DEBUG"] = "false";
            psi.EnvironmentVariables["PYTHONUNBUFFERED"] = "1";
            psi.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
            psi.EnvironmentVariables["COSMIC_ROOT"] = Path.Combine(dataDir, "backend_data");
            psi.EnvironmentVariables["COSMIC_FFMPEG_BIN"] = Path.Combine(binDir, "ffmpeg.exe");
            psi.EnvironmentVariables["COSMIC_FFPROBE_BIN"] = Path.Combine(binDir, "ffprobe.exe");
            psi.EnvironmentVariables["NIX_FFMPEG_BIN"] = Path.Combine(binDir, "ffmpeg.exe");
            psi.EnvironmentVariables["PATH"] = binDir + ";" + existingPath;
        }

        private static string TryHttpGet(string url)
        {
            try
            {
                HttpResponseMessage resp = Http.GetAsync(url).GetAwaiter().GetResult();
                if (!resp.IsSuccessStatusCode) return null;
                return resp.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            }
            catch
            {
                return null;
            }
        }

        private static Process SpawnHiddenLogged(string fileName, string arguments, string workingDir, string nixRoot, string dataDir, string logPath)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(logPath));
            var logLock = new object();
            var writer = new StreamWriter(logPath, false, Encoding.UTF8) { AutoFlush = true };

            var psi = new ProcessStartInfo
            {
                FileName = fileName,
                Arguments = arguments,
                WorkingDirectory = workingDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            ApplyOfflineEnv(psi, nixRoot, dataDir);

            var proc = new Process { StartInfo = psi };
            proc.OutputDataReceived += (s, e) =>
            {
                if (e.Data == null) return;
                lock (logLock)
                {
                    try { writer.WriteLine(e.Data); } catch { }
                }
            };
            proc.ErrorDataReceived += (s, e) =>
            {
                if (e.Data == null) return;
                lock (logLock)
                {
                    try { writer.WriteLine("[ERR] " + e.Data); } catch { }
                }
            };
            proc.Start();
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            return proc;
        }

        private static void KillTree(Process proc)
        {
            if (proc == null) return;
            try
            {
                if (!proc.HasExited)
                {
                    var psi = new ProcessStartInfo
                    {
                        FileName = "taskkill",
                        Arguments = string.Format("/PID {0} /T /F", proc.Id),
                        UseShellExecute = false,
                        CreateNoWindow = true
                    };
                    using (var tk = Process.Start(psi))
                    {
                        if (tk != null) tk.WaitForExit(5000);
                    }
                }
            }
            catch { }
        }

        private static string QuoteArg(string arg)
        {
            if (string.IsNullOrEmpty(arg)) return "\"\"";
            if (arg.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return arg;
            return "\"" + arg.Replace("\"", "\\\"") + "\"";
        }

        private static int RunProbe(string nixRoot, string dataDir, string logDir)
        {
            Process backendProc = null;
            Process bridgeProc = null;
            try
            {
                string backendExe = Path.Combine(nixRoot, "backend", "nix-backend.exe");
                string nodeExe = Path.Combine(nixRoot, "bin", "node.exe");
                string bridgeScript = Path.Combine(nixRoot, "bridge", "nix-bridge.cjs");
                string cliExe = Path.Combine(nixRoot, "bin", "nix-cli.exe");

                if (TryHttpGet("http://127.0.0.1:5000/api/health") == null && File.Exists(backendExe))
                {
                    backendProc = SpawnHiddenLogged(backendExe, "", Path.GetDirectoryName(backendExe), nixRoot, dataDir, Path.Combine(logDir, "backend.log"));
                }
                if (TryHttpGet("http://127.0.0.1:9878/health") == null && File.Exists(nodeExe) && File.Exists(bridgeScript))
                {
                    bridgeProc = SpawnHiddenLogged(nodeExe, QuoteArg(bridgeScript), nixRoot, nixRoot, dataDir, Path.Combine(logDir, "bridge.log"));
                }

                // Wait for backend and bridge readiness before launching the native studio window
                DateTime readyDeadline = DateTime.UtcNow.AddSeconds(20);
                bool backendReady = !File.Exists(backendExe);
                bool bridgeReady = !(File.Exists(nodeExe) && File.Exists(bridgeScript));
                while (DateTime.UtcNow < readyDeadline && (!backendReady || !bridgeReady))
                {
                    if (!backendReady && TryHttpGet("http://127.0.0.1:5000/api/health") != null) backendReady = true;
                    if (!bridgeReady && TryHttpGet("http://127.0.0.1:9878/health") != null) bridgeReady = true;
                    if (backendReady && bridgeReady) break;
                    Thread.Sleep(200);
                }

                // Clear stale launch guard markers if no nix-engine process is active
                if (Process.GetProcessesByName("nix-engine").Length == 0)
                {
                    try { File.Delete(Path.Combine(dataDir, "launch.lock")); } catch { }
                    try { File.Delete(Path.Combine(dataDir, "launch-pending")); } catch { }
                }

                string backendHealth = null;
                string bridgeHealth = null;
                DateTime deadline = DateTime.UtcNow.AddSeconds(45);
                while (DateTime.UtcNow < deadline)
                {
                    if (backendHealth == null) backendHealth = TryHttpGet("http://127.0.0.1:5000/api/health");
                    if (bridgeHealth == null) bridgeHealth = TryHttpGet("http://127.0.0.1:9878/health");
                    if (backendHealth != null && bridgeHealth != null) break;
                    Thread.Sleep(300);
                }

                string encoders = bridgeHealth != null ? TryHttpGet("http://127.0.0.1:9878/encoders") : null;

                bool cliInfoOk = false;
                string cliInfoOut = "{}";
                if (File.Exists(cliExe))
                {
                    var cliPsi = new ProcessStartInfo
                    {
                        FileName = cliExe,
                        Arguments = "info --json",
                        WorkingDirectory = Path.GetDirectoryName(cliExe),
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true
                    };
                    ApplyOfflineEnv(cliPsi, nixRoot, dataDir);
                    using (var cliProc = Process.Start(cliPsi))
                    {
                        cliInfoOut = cliProc.StandardOutput.ReadToEnd().Trim();
                        cliProc.WaitForExit(10000);
                        cliInfoOk = cliProc.ExitCode == 0 && cliInfoOut.StartsWith("{");
                    }
                }

                bool overallOk = backendHealth != null && bridgeHealth != null && encoders != null && cliInfoOk;
                string report = string.Format(
                    "{{\n  \"ok\": {0},\n  \"backendHealth\": {1},\n  \"bridgeHealth\": {2},\n  \"encoders\": {3},\n  \"cliInfoOk\": {4},\n  \"cliInfo\": {5}\n}}",
                    overallOk ? "true" : "false",
                    backendHealth ?? "null",
                    bridgeHealth ?? "null",
                    encoders ?? "null",
                    cliInfoOk ? "true" : "false",
                    cliInfoOk ? cliInfoOut : "null"
                );
                File.WriteAllText(Path.Combine(logDir, "probe-result.json"), report, Encoding.UTF8);
                return overallOk ? 0 : 1;
            }
            finally
            {
                KillTree(bridgeProc);
                KillTree(backendProc);
            }
        }

        [STAThread]
        private static int Main(string[] args)
        {
            string nixRoot = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            if (!File.Exists(Path.Combine(nixRoot, "bin", "nix-engine.exe")) && File.Exists(@"E:\Nix\bin\nix-engine.exe"))
            {
                nixRoot = @"E:\Nix";
            }
            string dataDir = Path.Combine(nixRoot, "NixData");
            string logDir = Path.Combine(dataDir, "logs");
            Directory.CreateDirectory(dataDir);
            Directory.CreateDirectory(Path.Combine(dataDir, "backend_data"));
            Directory.CreateDirectory(Path.Combine(dataDir, "watch_queue"));
            Directory.CreateDirectory(logDir);

            bool isProbe = false;
            bool includeHome = true;
            var passThroughArgs = new List<string>();
            if (args != null)
            {
                foreach (string a in args)
                {
                    if (string.Equals(a, "--probe", StringComparison.OrdinalIgnoreCase)) isProbe = true;
                    else if (string.Equals(a, "--no-home", StringComparison.OrdinalIgnoreCase)) includeHome = false;
                    else passThroughArgs.Add(a);
                }
            }

            if (isProbe)
            {
                return RunProbe(nixRoot, dataDir, logDir);
            }

            Process backendProc = null;
            Process bridgeProc = null;
            try
            {
                string backendExe = Path.Combine(nixRoot, "backend", "nix-backend.exe");
                string nodeExe = Path.Combine(nixRoot, "bin", "node.exe");
                string bridgeScript = Path.Combine(nixRoot, "bridge", "nix-bridge.cjs");
                string engineExe = Path.Combine(nixRoot, "bin", "nix-engine.exe");

                if (TryHttpGet("http://127.0.0.1:5000/api/health") == null && File.Exists(backendExe))
                {
                    backendProc = SpawnHiddenLogged(backendExe, "", Path.GetDirectoryName(backendExe), nixRoot, dataDir, Path.Combine(logDir, "backend.log"));
                }
                if (TryHttpGet("http://127.0.0.1:9878/health") == null && File.Exists(nodeExe) && File.Exists(bridgeScript))
                {
                    bridgeProc = SpawnHiddenLogged(nodeExe, QuoteArg(bridgeScript), nixRoot, nixRoot, dataDir, Path.Combine(logDir, "bridge.log"));
                }

                // Wait for backend and bridge readiness before launching the native studio window
                DateTime readyDeadline = DateTime.UtcNow.AddSeconds(20);
                bool backendReady = !File.Exists(backendExe);
                bool bridgeReady = !(File.Exists(nodeExe) && File.Exists(bridgeScript));
                while (DateTime.UtcNow < readyDeadline && (!backendReady || !bridgeReady))
                {
                    if (!backendReady && TryHttpGet("http://127.0.0.1:5000/api/health") != null) backendReady = true;
                    if (!bridgeReady && TryHttpGet("http://127.0.0.1:9878/health") != null) bridgeReady = true;
                    if (backendReady && bridgeReady) break;
                    Thread.Sleep(200);
                }

                // Clear stale launch guard markers if no nix-engine process is active
                if (Process.GetProcessesByName("nix-engine").Length == 0)
                {
                    try { File.Delete(Path.Combine(dataDir, "launch.lock")); } catch { }
                    try { File.Delete(Path.Combine(dataDir, "launch-pending")); } catch { }
                }

                var engineArgs = new List<string> { "--control", "9877" };
                if (includeHome) engineArgs.Add("--home");
                foreach (string a in passThroughArgs) engineArgs.Add(QuoteArg(a));

                var engPsi = new ProcessStartInfo
                {
                    FileName = engineExe,
                    Arguments = string.Join(" ", engineArgs.ToArray()),
                    WorkingDirectory = Path.GetDirectoryName(engineExe),
                    UseShellExecute = false
                };
                ApplyOfflineEnv(engPsi, nixRoot, dataDir);

                using (var engProc = Process.Start(engPsi))
                {
                    if (engProc == null) return 1;
                    DateTime fgDeadline = DateTime.UtcNow.AddSeconds(10);
                    while (DateTime.UtcNow < fgDeadline && !engProc.HasExited)
                    {
                        engProc.Refresh();
                        if (engProc.MainWindowHandle != IntPtr.Zero)
                        {
                            SetForegroundWindow(engProc.MainWindowHandle);
                            break;
                        }
                        Thread.Sleep(100);
                    }

                    // Keep a notification-area icon (with the Extensions menu) alive
                    // while the native studio window runs.
                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);
                    using (var tray = new NixTrayContext(nixRoot, dataDir, engProc))
                    {
                        Application.Run(tray);
                    }

                    if (engProc.HasExited) return engProc.ExitCode;
                    return 0;
                }
            }
            finally
            {
                KillTree(bridgeProc);
                KillTree(backendProc);
            }
        }
    }
}
