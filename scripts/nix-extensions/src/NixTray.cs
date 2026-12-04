using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using System.Xml;

namespace NixLauncher
{
    internal sealed class NixExtension
    {
        public string Id = "";
        public string Name = "";
        public string Version = "";
        public string Path = "";
        public List<string> Hosts = new List<string>();
    }

    /// <summary>
    /// Windows notification-area icon with the Extensions menu. Lives while the
    /// native studio window is open and closes with it.
    /// </summary>
    internal sealed class NixTrayContext : ApplicationContext
    {
        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        private const int SW_RESTORE = 9;

        private readonly string _nixRoot;
        private readonly string _dataDir;
        private readonly string _extensionsDir;
        private readonly string _logPath;
        private readonly Process _engine;
        private readonly NotifyIcon _icon;
        private readonly Timer _timer;
        private ToolStripMenuItem _extensionsMenu;
        private bool _exiting;

        public NixTrayContext(string nixRoot, string dataDir, Process engine)
        {
            _nixRoot = nixRoot;
            _dataDir = dataDir;
            _extensionsDir = Path.Combine(dataDir, "extensions");
            _logPath = Path.Combine(dataDir, "logs", "tray.log");
            _engine = engine;

            _icon = new NotifyIcon();
            _icon.Text = "Nix";
            try
            {
                string iconPath = Path.Combine(nixRoot, "assets", "nix.ico");
                _icon.Icon = File.Exists(iconPath) ? new Icon(iconPath) : SystemIcons.Application;
            }
            catch
            {
                _icon.Icon = SystemIcons.Application;
            }
            _icon.Visible = true;
            _icon.DoubleClick += delegate { FocusNix(); };

            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add("Open Nix", null, delegate { FocusNix(); });

            _extensionsMenu = new ToolStripMenuItem("Extensions");
            menu.Items.Add(_extensionsMenu);
            PopulateExtensions();

            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Flex Product Manager", null, delegate { LaunchFlexProductManager(); });
            menu.Items.Add("Open Nix Extensions Folder", null, delegate { OpenFolder(_extensionsDir); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Exit Nix", null, delegate { ExitNix(true); });
            _icon.ContextMenuStrip = menu;

            _timer = new Timer();
            _timer.Interval = 1000;
            _timer.Tick += delegate { Tick(); };
            _timer.Start();
            Log("Tray started.");

            try
            {
                _icon.ShowBalloonTip(4000, "Nix",
                    "Right-click the tray icon for Extensions, including Flex GUI Pro.",
                    ToolTipIcon.Info);
            }
            catch { }
        }

        private void Log(string message)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_logPath));
                File.AppendAllText(_logPath,
                    DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + message + Environment.NewLine,
                    Encoding.UTF8);
            }
            catch { }
        }

        private void Tick()
        {
            if (_exiting) return;
            try
            {
                if (_engine == null || _engine.HasExited)
                {
                    ExitNix(false);
                }
            }
            catch
            {
                ExitNix(false);
            }
        }

        private void ExitNix(bool closeEngine)
        {
            if (_exiting) return;
            _exiting = true;
            Log("Tray exiting (closeEngine=" + closeEngine + ").");
            try { _timer.Stop(); } catch { }

            if (closeEngine && _engine != null)
            {
                try
                {
                    if (!_engine.HasExited)
                    {
                        _engine.CloseMainWindow();
                        if (!_engine.WaitForExit(5000)) _engine.Kill();
                    }
                }
                catch { }
            }

            try
            {
                _icon.Visible = false;
                _icon.Dispose();
            }
            catch { }
            ExitThread();
        }

        private void PopulateExtensions()
        {
            _extensionsMenu.DropDownItems.Clear();

            List<NixExtension> extensions = ReadExtensions();
            Log("Extensions menu: " + extensions.Count + " item(s)");
            foreach (NixExtension logged in extensions)
            {
                Log("  " + logged.Name + " " + logged.Version +
                    " [" + string.Join(",", logged.Hosts.ToArray()) + "] " + logged.Path);
            }
            if (extensions.Count == 0)
            {
                ToolStripMenuItem empty = new ToolStripMenuItem("No extensions registered");
                empty.Enabled = false;
                _extensionsMenu.DropDownItems.Add(empty);
            }
            else
            {
                foreach (NixExtension info in extensions)
                {
                    NixExtension ext = info;
                    ToolStripMenuItem item = new ToolStripMenuItem(ext.Name + "  " + ext.Version);

                    if (ext.Hosts.Contains("AEFT"))
                    {
                        item.DropDownItems.Add("Open in After Effects", null,
                            delegate { LaunchHost("AEFT"); });
                    }
                    if (ext.Hosts.Contains("PPRO"))
                    {
                        item.DropDownItems.Add("Open in Premiere Pro", null,
                            delegate { LaunchHost("PPRO"); });
                    }
                    item.DropDownItems.Add(new ToolStripSeparator());
                    item.DropDownItems.Add("Show Extension Folder", null,
                        delegate { OpenFolder(ext.Path); });

                    _extensionsMenu.DropDownItems.Add(item);
                }
            }

            _extensionsMenu.DropDownItems.Add(new ToolStripSeparator());
            _extensionsMenu.DropDownItems.Add("Refresh Extensions", null,
                delegate { PopulateExtensions(); });
            _extensionsMenu.DropDownItems.Add("Open Extensions Folder", null,
                delegate { OpenFolder(_extensionsDir); });
        }

        private List<NixExtension> ReadExtensions()
        {
            List<NixExtension> list = new List<NixExtension>();
            try
            {
                if (!Directory.Exists(_extensionsDir)) return list;
                foreach (string dir in Directory.GetDirectories(_extensionsDir))
                {
                    string manifest = Path.Combine(dir, "CSXS");
                    manifest = Path.Combine(manifest, "manifest.xml");
                    if (!File.Exists(manifest)) continue;
                    try
                    {
                        XmlDocument doc = new XmlDocument();
                        doc.Load(manifest);
                        XmlElement root = doc.DocumentElement;
                        if (root == null) continue;

                        NixExtension ext = new NixExtension();
                        ext.Id = root.GetAttribute("ExtensionBundleId");
                        ext.Name = root.GetAttribute("ExtensionBundleName");
                        ext.Version = root.GetAttribute("ExtensionBundleVersion");
                        ext.Path = dir;
                        if (string.IsNullOrEmpty(ext.Name)) ext.Name = Path.GetFileName(dir);

                        XmlNodeList hosts = doc.GetElementsByTagName("Host");
                        foreach (XmlNode node in hosts)
                        {
                            if (node.Attributes == null) continue;
                            XmlAttribute name = node.Attributes["Name"];
                            if (name == null || string.IsNullOrEmpty(name.Value)) continue;
                            string host = name.Value.ToUpperInvariant();
                            if (!ext.Hosts.Contains(host)) ext.Hosts.Add(host);
                        }

                        list.Add(ext);
                    }
                    catch { }
                }
            }
            catch { }

            list.Sort(delegate(NixExtension a, NixExtension b)
            {
                int pa = Priority(a.Name);
                int pb = Priority(b.Name);
                if (pa != pb) return pa.CompareTo(pb);
                return string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase);
            });
            return list;
        }

        private static int Priority(string name)
        {
            if (string.Equals(name, "Flex GUI Pro", StringComparison.OrdinalIgnoreCase)) return 0;
            if (string.Equals(name, "Flex ULTIMATE", StringComparison.OrdinalIgnoreCase)) return 1;
            if (string.Equals(name, "Flex Wheel", StringComparison.OrdinalIgnoreCase)) return 2;
            return 10;
        }

        private void LaunchHost(string host)
        {
            string exe = host == "PPRO" ? FindPremiere() : FindAfterEffects();
            Log("Open " + host + ": " + (exe ?? "(not found)"));
            if (string.IsNullOrEmpty(exe) || !File.Exists(exe))
            {
                MessageBox.Show(
                    "Could not find the Adobe host. Install it, or update the path in NixTray.cs.",
                    "Nix Extensions", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            string processName = host == "PPRO" ? "Adobe Premiere Pro" : "AfterFX";
            Process[] running = Process.GetProcessesByName(processName);
            if (running.Length > 0)
            {
                FocusProcess(running[0]);
                return;
            }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = exe;
                psi.WorkingDirectory = Path.GetDirectoryName(exe);
                psi.UseShellExecute = true;
                Process.Start(psi);

                if (host == "PPRO")
                {
                    _icon.ShowBalloonTip(5000, "Flex extension",
                        "In Premiere Pro choose Window > Extensions to show the Flex panel.",
                        ToolTipIcon.Info);
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("Could not start " + processName + ": " + ex.Message,
                    "Nix Extensions", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void LaunchFlexProductManager()
        {
            string exe = FindFlexProductManager();
            if (string.IsNullOrEmpty(exe) || !File.Exists(exe))
            {
                MessageBox.Show(
                    "Flex Product Manager is not installed. Run scripts\\install-flex-bridge.ps1 first.",
                    "Nix Extensions", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = exe;
                psi.WorkingDirectory = Path.GetDirectoryName(exe);
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Could not start Flex Product Manager: " + ex.Message,
                    "Nix Extensions", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void FocusNix()
        {
            if (_engine == null || _engine.HasExited)
            {
                MessageBox.Show("Nix is not running.", "Nix",
                    MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            FocusProcess(_engine);
        }

        private static void FocusProcess(Process proc)
        {
            if (proc == null) return;
            try
            {
                proc.Refresh();
                IntPtr handle = proc.MainWindowHandle;
                DateTime deadline = DateTime.UtcNow.AddSeconds(3);
                while (handle == IntPtr.Zero && DateTime.UtcNow < deadline && !proc.HasExited)
                {
                    System.Threading.Thread.Sleep(100);
                    proc.Refresh();
                    handle = proc.MainWindowHandle;
                }
                if (handle != IntPtr.Zero)
                {
                    if (IsIconic(handle)) ShowWindow(handle, SW_RESTORE);
                    SetForegroundWindow(handle);
                }
            }
            catch { }
        }

        private void OpenFolder(string path)
        {
            try
            {
                if (string.IsNullOrEmpty(path) || !Directory.Exists(path))
                {
                    MessageBox.Show("Folder not found: " + path, "Nix Extensions",
                        MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "explorer.exe";
                psi.Arguments = "\"" + path + "\"";
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show(ex.Message, "Nix Extensions",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private static string FindAfterEffects()
        {
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            return FirstExisting(new string[]
            {
                @"E:\Adobe Apps\Adobe After Effects 2026\Support Files\AfterFX.exe",
                Path.Combine(programFiles, @"Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe"),
                Path.Combine(programFiles, @"Adobe\Adobe After Effects 2025\Support Files\AfterFX.exe"),
                Path.Combine(programFiles, @"Adobe\Adobe After Effects 2024\Support Files\AfterFX.exe")
            });
        }

        private static string FindPremiere()
        {
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            return FirstExisting(new string[]
            {
                @"E:\Adobe Apps\Adobe Premiere Pro 2026\Adobe Premiere Pro.exe",
                Path.Combine(programFiles, @"Adobe\Adobe Premiere Pro 2026\Adobe Premiere Pro.exe"),
                Path.Combine(programFiles, @"Adobe\Adobe Premiere Pro 2025\Adobe Premiere Pro.exe"),
                Path.Combine(programFiles, @"Adobe\Adobe Premiere Pro 2024\Adobe Premiere Pro.exe")
            });
        }

        private static string FindFlexProductManager()
        {
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            return FirstExisting(new string[]
            {
                Path.Combine(local, @"CosmicNix\FlexProductManager\Flex Product Manager.exe"),
                Path.Combine(programFiles, @"Flex Product Manager\Flex Product Manager.exe")
            });
        }

        private static string FirstExisting(string[] paths)
        {
            foreach (string path in paths)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path)) return path;
            }
            return null;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                try { _icon.Dispose(); } catch { }
            }
            base.Dispose(disposing);
        }
    }
}
