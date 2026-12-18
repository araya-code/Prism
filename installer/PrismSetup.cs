// Prism Setup: one-click installer for Windows 10/11 x64.
// Compiled with the C# compiler that ships with Windows (.NET Framework 4.x, C# 5), so it needs nothing installed.
// Layout beside this exe:  payload\app\...  (prism.exe, prism-engines\, Examples\)  and  payload\webview2\...
// Single-file build: the same payload is packed inside this exe (see Payload.cs). With no payload folder beside it,
// Setup unpacks it to a private folder under %TEMP%, installs from there, and deletes that folder when it ends.
// Switches: /keepold (do not replace an older Prism install)  /user (current user, no admin)  /silent  /dir=PATH  /payload=PATH  /nolaunch  /purge  /log=FILE  /uninstall
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Prism Setup")]
[assembly: AssemblyProduct("Prism")]
[assembly: AssemblyCompany("Prism")]
[assembly: AssemblyDescription("Installs Prism, the offline tools and study workspace")]
[assembly: AssemblyVersion(BuildInfo.Version + ".0")]
[assembly: AssemblyFileVersion(BuildInfo.Version + ".0")]

namespace PrismSetup
{
    static class Exit
    {
        public const int Ok = 0, Failed = 1, Cancelled = 2, PayloadMissing = 3, NoSpace = 4, Declined = 5;
    }

    class SetupException : Exception
    {
        public int Code;
        public SetupException(string message, int code) : base(message) { Code = code; }
    }

    class CancelledException : Exception { }

    static class Log
    {
        public static string Path = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "Prism-Setup.log");
        static readonly object gate = new object();
        public static void Write(string text)
        {
            try { lock (gate) File.AppendAllText(Path, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + text + Environment.NewLine); }
            catch { }
        }
    }

    class Options
    {
        public bool Silent, User, Uninstall, NoLaunch, Purge, KeepOld;
        public string Dir, Payload;
        public List<string> Raw = new List<string>();

        public static Options Parse(string[] args)
        {
            Options o = new Options();
            foreach (string a in args)
            {
                o.Raw.Add(a);
                string l = a.ToLowerInvariant();
                if (l == "/silent" || l == "/s" || l == "/quiet") o.Silent = true;
                else if (l == "/user" || l == "/currentuser") o.User = true;
                else if (l == "/uninstall" || l == "/u") o.Uninstall = true;
                else if (l == "/nolaunch") o.NoLaunch = true;
                else if (l == "/purge") o.Purge = true;
                else if (l == "/keepold" || l == "/keepboth") o.KeepOld = true;
                else if (l.StartsWith("/dir=")) o.Dir = Clean(a.Substring(5));
                else if (l.StartsWith("/payload=")) o.Payload = Clean(a.Substring(9));
                else if (l.StartsWith("/log=")) Log.Path = Clean(a.Substring(5));
            }
            return o;
        }

        static string Clean(string v) { return v.Trim().Trim('"').TrimEnd('\\'); }

        public string CommandLine()
        {
            StringBuilder sb = new StringBuilder();
            foreach (string a in Raw)
            {
                if (sb.Length > 0) sb.Append(' ');
                string v = a.EndsWith("\\") ? a.TrimEnd('\\') : a;
                sb.Append(v.IndexOf(' ') >= 0 ? "\"" + v + "\"" : v);
            }
            return sb.ToString();
        }
    }

    static class Env
    {
        public const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Prism";
        public const string WebViewClient = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

        [DllImport("kernel32.dll")]
        static extern uint SetErrorMode(uint mode);

        // Windows must never show its own "cannot start" window for a damaged program; Setup reports it in plain words.
        public static void QuietWindowsErrors() { SetErrorMode(0x0001 | 0x8000); } // FAILCRITICALERRORS | NOOPENFILEERRORBOX

        // A program must be big enough and start with the "MZ" header, otherwise it is never launched.
        public static bool LooksRunnable(string path)
        {
            try
            {
                using (FileStream f = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    return f.Length >= 4096 && f.ReadByte() == 'M' && f.ReadByte() == 'Z';
            }
            catch { return false; }
        }

        public static bool IsAdmin()
        {
            using (WindowsIdentity id = WindowsIdentity.GetCurrent())
                return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
        }

        // true: already admin, carry on. false: the elevated copy ran (exit holds its code) or the user said no (exit = Declined).
        public static bool EnsureElevated(Options o, string self, out int exit)
        {
            exit = 0;
            if (IsAdmin()) return true;
            ProcessStartInfo psi = new ProcessStartInfo(self, o.CommandLine());
            psi.UseShellExecute = true;
            psi.Verb = "runas";
            try
            {
                using (Process p = Process.Start(psi)) { p.WaitForExit(); exit = p.ExitCode; }
                return false;
            }
            catch (Win32Exception ex)
            {
                if (ex.NativeErrorCode != 1223) throw;
                exit = Exit.Declined;
                return false;
            }
        }

        public static bool WebViewInstalled()
        {
            string[] paths = { @"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\" + WebViewClient, @"SOFTWARE\Microsoft\EdgeUpdate\Clients\" + WebViewClient };
            foreach (RegistryKey hive in new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser })
                foreach (string p in paths)
                    using (RegistryKey k = hive.OpenSubKey(p))
                    {
                        if (k == null) continue;
                        string pv = k.GetValue("pv") as string;
                        if (!string.IsNullOrEmpty(pv) && pv != "0.0.0.0") return true;
                    }
            return false;
        }

        public static string[] ProcessNames = { "prism", "kiwix-serve", "llama-server", "ffmpeg", "qpdf", "tesseract" };

        // Stops Prism and its engines, but only copies that run from `dir` (a portable copy elsewhere is left alone).
        public static void StopProcesses(string dir)
        {
            string prefix = dir.TrimEnd('\\') + "\\";
            foreach (string name in ProcessNames)
                foreach (Process p in Process.GetProcessesByName(name))
                {
                    try
                    {
                        string file = p.MainModule.FileName;
                        if (file.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                        {
                            Log.Write("Stopping " + file);
                            p.Kill();
                            p.WaitForExit(8000);
                        }
                    }
                    catch (Exception ex) { Log.Write("Could not inspect " + name + ": " + ex.Message); }
                    finally { p.Dispose(); }
                }
        }

        public static void MakeShortcut(string lnk, string target, string workDir, string description)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(lnk));
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            dynamic shell = Activator.CreateInstance(t);
            dynamic s = shell.CreateShortcut(lnk);
            s.TargetPath = target;
            s.WorkingDirectory = workDir;
            s.Description = description;
            s.IconLocation = target + ",0";
            s.Save();
            Marshal.FinalReleaseComObject(s);
            Marshal.FinalReleaseComObject(shell);
        }

        public static string StartMenuLink(bool machine)
        {
            return Path.Combine(Environment.GetFolderPath(machine ? Environment.SpecialFolder.CommonPrograms : Environment.SpecialFolder.Programs), "Prism.lnk");
        }

        public static string DesktopLink(bool machine)
        {
            return Path.Combine(Environment.GetFolderPath(machine ? Environment.SpecialFolder.CommonDesktopDirectory : Environment.SpecialFolder.DesktopDirectory), "Prism.lnk");
        }

        public static string FormatSize(long bytes)
        {
            if (bytes >= 1L << 30) return (bytes / (double)(1L << 30)).ToString("0.0") + " GB";
            if (bytes >= 1L << 20) return (bytes / (double)(1L << 20)).ToString("0") + " MB";
            return Math.Max(1, bytes / 1024) + " KB";
        }

        public static void LaunchPrism(string exe)
        {
            // explorer.exe starts Prism with the normal (not administrator) rights of the person at the PC.
            try { Process.Start("explorer.exe", "\"" + exe + "\""); }
            catch (Exception ex) { Log.Write("Launch failed: " + ex.Message); try { Process.Start(exe); } catch { } }
        }
    }

    class FileItem
    {
        public string Source, Relative;
        public long Length;
    }

    // An older Prism install found on this PC (registry entry and/or default folder).
    class OldInstall
    {
        public bool Machine;
        public string Dir, Version;
        public bool FolderExists;

        public string Describe()
        {
            string where = Machine ? "installed for all users" : "installed for your account";
            return "Prism " + (string.IsNullOrEmpty(Version) ? "" : Version + " ") + where + " in " + Dir;
        }
    }

    // Everything the installer needs to know before it starts copying.
    class Plan
    {
        public List<OldInstall> Old = new List<OldInstall>();
        public bool ReplaceOld = true;
        public bool Machine;
        public string PayloadApp, PayloadWebView, InstallDir, Notice;
        public List<FileItem> Files = new List<FileItem>();
        public long Total;

        public static Plan Build(Options o, string self)
        {
            Plan p = new Plan();
            p.Machine = !o.User;
            string payload = o.Payload ?? Path.Combine(Path.GetDirectoryName(self), "payload");
            p.PayloadApp = Path.Combine(payload, "app");
            p.PayloadWebView = Path.Combine(payload, "webview2");
            if (!File.Exists(Path.Combine(p.PayloadApp, "prism.exe")) || !File.Exists(Path.Combine(p.PayloadApp, "prism-engines", "ffmpeg.exe")))
                throw new SetupException("Setup can't find the Prism files.\n\nKeep Prism-Setup.exe in the same folder as its \"payload\" folder, then run it again. If you copied only the .exe, copy the whole Prism-Setup folder.", Exit.PayloadMissing);

            foreach (string f in Directory.GetFiles(p.PayloadApp, "*", SearchOption.AllDirectories))
            {
                FileItem item = new FileItem();
                item.Source = f;
                item.Relative = f.Substring(p.PayloadApp.TrimEnd('\\').Length + 1);
                item.Length = new FileInfo(f).Length;
                p.Files.Add(item);
                p.Total += item.Length;
            }

            string dir = o.Dir;
            if (dir == null)
            {
                dir = ExistingInstall(p.Machine);
                if (dir == null)
                    dir = p.Machine
                        ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Prism")
                        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Prism");
                dir = PickDriveWithSpace(dir, p);
            }
            p.InstallDir = Path.GetFullPath(dir);
            p.ReplaceOld = !o.KeepOld;
            p.Old = FindOld(p);
            return p;
        }

        static string Norm(string path)
        {
            try { return Path.GetFullPath(path).TrimEnd('\\'); } catch { return path.TrimEnd('\\'); }
        }

        static string DefaultDir(bool machine)
        {
            return machine
                ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Prism")
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Prism");
        }

        // Every other Prism install on this PC: both registry hives and both default folders.
        // The folder Setup is about to install into is not "old": that is a normal in-place update.
        static List<OldInstall> FindOld(Plan p)
        {
            List<OldInstall> found = new List<OldInstall>();
            string target = Norm(p.InstallDir);
            foreach (bool machine in new bool[] { true, false })
            {
                bool keyExists = false;
                string registered = null, version = null;
                try
                {
                    using (RegistryKey k = (machine ? Registry.LocalMachine : Registry.CurrentUser).OpenSubKey(Env.UninstallKey))
                    {
                        if (k != null)
                        {
                            keyExists = true;
                            registered = k.GetValue("InstallLocation") as string;
                            version = k.GetValue("DisplayVersion") as string;
                        }
                    }
                }
                catch (Exception ex) { Log.Write("Registry scan failed: " + ex.Message); }

                List<string> dirs = new List<string>();
                if (!string.IsNullOrEmpty(registered)) dirs.Add(Norm(registered));
                string def = Norm(DefaultDir(machine));
                if (File.Exists(Path.Combine(def, "prism.exe")) && !dirs.Exists(d => string.Equals(d, def, StringComparison.OrdinalIgnoreCase))) dirs.Add(def);

                bool sameKind = machine == p.Machine; // the new install overwrites a registry entry of its own kind
                bool listedKey = false;
                foreach (string d in dirs)
                {
                    if (string.Equals(d, target, StringComparison.OrdinalIgnoreCase)) continue;
                    bool exists = Directory.Exists(d);
                    if (!exists && sameKind) continue;
                    OldInstall o = new OldInstall();
                    o.Machine = machine; o.Dir = d; o.Version = version; o.FolderExists = exists;
                    found.Add(o);
                    listedKey = true;
                }
                // A leftover entry of the other kind whose folder is already gone still shows up in Apps.
                if (keyExists && !sameKind && !listedKey && !dirs.Exists(d => string.Equals(d, target, StringComparison.OrdinalIgnoreCase)))
                {
                    OldInstall o = new OldInstall();
                    o.Machine = machine; o.Dir = string.IsNullOrEmpty(registered) ? DefaultDir(machine) : registered; o.Version = version; o.FolderExists = false;
                    found.Add(o);
                }
            }
            return found;
        }

        static string ExistingInstall(bool machine)
        {
            using (RegistryKey k = (machine ? Registry.LocalMachine : Registry.CurrentUser).OpenSubKey(Env.UninstallKey))
            {
                string loc = k == null ? null : k.GetValue("InstallLocation") as string;
                return !string.IsNullOrEmpty(loc) && Directory.Exists(loc) ? loc : null;
            }
        }

        long Needed(string dir)
        {
            long need = Total + 512L * 1024 * 1024;
            foreach (FileItem f in Files)
            {
                string d = Path.Combine(dir, f.Relative);
                if (File.Exists(d) && new FileInfo(d).Length == f.Length) need -= f.Length;
            }
            return Math.Max(need, 64L * 1024 * 1024);
        }

        static string PickDriveWithSpace(string dir, Plan p)
        {
            long need = p.Needed(dir);
            try
            {
                DriveInfo home = new DriveInfo(Path.GetPathRoot(dir));
                if (home.AvailableFreeSpace >= need) return dir;
                DriveInfo best = null;
                foreach (DriveInfo d in DriveInfo.GetDrives())
                    if (d.DriveType == DriveType.Fixed && d.IsReady && d.AvailableFreeSpace >= need && (best == null || d.AvailableFreeSpace > best.AvailableFreeSpace)) best = d;
                if (best == null)
                    throw new SetupException("There isn't enough free space to install Prism.\n\nPrism needs about " + Env.FormatSize(need) + " free (it includes the AI models and the offline libraries). Free up some space and run Setup again.", Exit.NoSpace);
                string alt = Path.Combine(best.RootDirectory.FullName, "Prism");
                p.Notice = "Drive " + home.Name.TrimEnd('\\') + " is nearly full, so Prism will be installed on " + best.Name.TrimEnd('\\') + " instead.";
                return alt;
            }
            catch (ArgumentException) { return dir; }
        }

        public void CheckSpace()
        {
            long need = Needed(InstallDir);
            DriveInfo drive;
            try { drive = new DriveInfo(Path.GetPathRoot(InstallDir)); }
            catch (ArgumentException) { return; }
            if (drive.IsReady && drive.AvailableFreeSpace < need)
                throw new SetupException("There isn't enough free space on drive " + drive.Name.TrimEnd('\\') + " to install Prism.\n\nIt needs about " + Env.FormatSize(need) + ". Free up some space and run Setup again.", Exit.NoSpace);
        }
    }

    // The installation itself. Runs on a worker thread; the window (or silent mode) only reads the public fields.
    class Job
    {
        public volatile string Status = "Getting ready...";
        public volatile string Current = "";
        public volatile bool Indeterminate, Cancel, Finished, Cancelled;
        public volatile string Error, Warning, OldNote;
        public int Code;
        public long Total, Done, CopiedNow;
        public Stopwatch Clock = new Stopwatch();

        Plan plan;
        Options opt;
        string self;

        public Job(Plan plan, Options opt, string self) { this.plan = plan; this.opt = opt; this.self = self; Total = plan.Total; }

        public void Run()
        {
            Clock.Start();
            try
            {
                Execute();
                Status = "Prism is ready";
                Current = "";
            }
            catch (CancelledException)
            {
                Cancelled = true;
                Code = Exit.Cancelled;
                Status = "Setup stopped";
                Current = "Run Setup again to continue where it stopped.";
            }
            catch (SetupException ex) { Fail(ex.Message, ex.Code, ex); }
            catch (UnauthorizedAccessException ex)
            {
                Fail("Setup isn't allowed to write to " + plan.InstallDir + ".\n\nRun Setup again and choose Yes when Windows asks for permission.", Exit.Failed, ex);
            }
            catch (IOException ex)
            {
                int win32 = ex.HResult & 0xFFFF;
                if (win32 == 112 || win32 == 39)
                    Fail("The drive ran out of free space while copying. Free up some space and run Setup again; it continues where it stopped.", Exit.NoSpace, ex);
                else
                    Fail("Setup couldn't copy a file: " + ex.Message + "\n\nRun Setup again; it continues where it stopped.", Exit.Failed, ex);
            }
            catch (Exception ex) { Fail("Something unexpected went wrong: " + ex.Message, Exit.Failed, ex); }
            finally { Finished = true; }
        }

        void Fail(string message, int code, Exception ex)
        {
            Log.Write("ERROR " + ex);
            Error = message;
            Code = code;
            Status = "Setup couldn't finish";
        }

        void Check() { if (Cancel) throw new CancelledException(); }

        void Execute()
        {
            Log.Write("Install start. dir=" + plan.InstallDir + " machine=" + plan.Machine + " files=" + plan.Files.Count + " bytes=" + plan.Total);
            Status = "Checking your PC...";
            plan.CheckSpace();
            Check();
            Directory.CreateDirectory(plan.InstallDir);
            Env.StopProcesses(plan.InstallDir);

            if (!Env.WebViewInstalled())
            {
                Status = "Installing Microsoft Edge WebView2 (the window engine Prism uses)...";
                Current = "This is a one-time step.";
                Indeterminate = true;
                string installer = Directory.Exists(plan.PayloadWebView)
                    ? Directory.GetFiles(plan.PayloadWebView, "MicrosoftEdgeWebView2*.exe").FirstOrDefaultOrNull()
                    : null;
                if (installer == null)
                    throw new SetupException("This PC needs Microsoft Edge WebView2, but its installer is missing from the Prism-Setup folder.\n\nCopy the complete Prism-Setup folder and try again.", Exit.PayloadMissing);
                ProcessStartInfo psi = new ProcessStartInfo(installer, "/silent /install");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                using (Process p = Process.Start(psi))
                {
                    while (!p.WaitForExit(400)) Check();
                    Log.Write("WebView2 installer exit " + p.ExitCode);
                }
                Indeterminate = false;
                if (!Env.WebViewInstalled())
                    throw new SetupException("Setup couldn't install Microsoft Edge WebView2, which Prism needs. Restart the PC and run Setup again.", Exit.Failed);
            }
            Check();

            bool hasContent = Directory.Exists(Path.Combine(plan.PayloadApp, "prism-engines", "models"))
                || Directory.Exists(Path.Combine(plan.PayloadApp, "prism-engines", "zim"));
            Status = hasContent
                ? "Copying Prism, the AI models and the offline libraries..."
                : "Copying Prism and its local tools...";
            CopyFiles();
            Check();

            Status = "Checking the copied files...";
            Current = "";
            foreach (FileItem f in plan.Files)
            {
                string d = Path.Combine(plan.InstallDir, f.Relative);
                if (!File.Exists(d) || new FileInfo(d).Length != f.Length)
                    throw new SetupException("A file did not copy correctly: " + f.Relative + "\n\nRun Setup again; it will copy it once more.", Exit.Failed);
            }

            Status = "Creating shortcuts...";
            string exe = Path.Combine(plan.InstallDir, "prism.exe");
            string uninstaller = Path.Combine(plan.InstallDir, "Uninstall.exe");
            PayloadInfo.CopyStub(self, uninstaller); // never the packed files: Uninstall.exe stays small
            File.SetAttributes(uninstaller, FileAttributes.Normal);
            Env.MakeShortcut(Env.StartMenuLink(plan.Machine), exe, plan.InstallDir, "Prism - offline tools and study workspace");
            Env.MakeShortcut(Env.DesktopLink(plan.Machine), exe, plan.InstallDir, "Prism - offline tools and study workspace");
            WriteRegistration(exe, uninstaller);

            string oldNote = null;
            if (plan.ReplaceOld && plan.Old.Count > 0) oldNote = RemoveOld();

            Status = "Checking the tools...";
            Current = "";
            string smoke = SmokeTest();
            Warning = smoke;
            OldNote = oldNote;
            if (Warning != null) Log.Write("WARNING " + Warning);
            if (OldNote != null) Log.Write("NOTE " + OldNote);
            Log.Write("Install finished in " + Clock.Elapsed);
        }

        // Removes older Prism installs so only one entry is left in Apps and the Start menu. Runs after the new
        // copy is in place, so a failure never leaves the PC without a working Prism. The user's data (AppData) is
        // never touched. Returns a plain-words note when an old copy could not be removed, otherwise null.
        string RemoveOld()
        {
            Status = "Removing the old version...";
            List<string> notes = new List<string>();
            foreach (OldInstall old in plan.Old)
            {
                Check();
                Current = old.Dir;
                Log.Write("Replacing old install: " + old.Describe());
                try
                {
                    if (old.Machine && !Env.IsAdmin())
                    {
                        notes.Add("An older copy of Prism for all users (" + old.Dir + ") is still on this PC because removing it needs administrator permission, so Prism may appear twice in Apps and the Start menu. To remove it: open Settings > Apps > Installed apps, find the Prism entry that lists " + old.Dir + ", choose Uninstall and say Yes when Windows asks. Your files and settings are kept.");
                        Log.Write("Old all-users install left in place (no administrator rights): " + old.Dir);
                        continue;
                    }
                    if (old.FolderExists) { Env.StopProcesses(old.Dir); RescueContent(old.Dir); }
                    if (old.Machine != plan.Machine)
                    {
                        // The other kind of install has its own registry entry and shortcuts; ours were written above.
                        TryDelete(Env.StartMenuLink(old.Machine));
                        TryDelete(Env.DesktopLink(old.Machine));
                        (old.Machine ? Registry.LocalMachine : Registry.CurrentUser).DeleteSubKeyTree(Env.UninstallKey, false);
                    }
                    if (old.FolderExists) DeleteFolder(old.Dir);
                    Log.Write("Removed old install " + old.Dir);
                }
                catch (Exception ex)
                {
                    Log.Write("Could not remove old install " + old.Dir + ": " + ex);
                    notes.Add("An older copy of Prism could not be removed (" + old.Dir + "): " + ex.Message + " Close Prism if it is open, then remove it from Settings > Apps > Installed apps. Your files and settings are kept.");
                }
            }
            return notes.Count == 0 ? null : string.Join("\n", notes.ToArray());
        }

        // Keeps what the person downloaded into the old folder (AI models, offline libraries) by moving it into the new install.
        void RescueContent(string oldDir)
        {
            string oldEngines = Path.Combine(oldDir, "prism-engines");
            if (!Directory.Exists(oldEngines)) return;
            HashSet<string> shipped = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (FileItem f in plan.Files) shipped.Add(f.Relative);
            string newEngines = Path.Combine(plan.InstallDir, "prism-engines");
            foreach (string file in Directory.GetFiles(oldEngines, "*", SearchOption.AllDirectories))
            {
                string rel = file.Substring(oldDir.TrimEnd('\\').Length + 1);
                if (shipped.Contains(rel)) continue;
                string dest = Path.Combine(plan.InstallDir, rel);
                try
                {
                    if (File.Exists(dest)) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    try { File.Move(file, dest); }
                    catch (IOException) { File.Copy(file, dest); }
                    Log.Write("Kept " + rel);
                }
                catch (Exception ex) { Log.Write("Could not keep " + rel + ": " + ex.Message); }
            }
        }

        static void DeleteFolder(string dir)
        {
            for (int attempt = 0; ; attempt++)
            {
                try
                {
                    foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) { try { File.SetAttributes(f, FileAttributes.Normal); } catch { } }
                    Directory.Delete(dir, true);
                    return;
                }
                catch (DirectoryNotFoundException) { return; }
                catch (IOException) { if (attempt >= 5) throw; Thread.Sleep(500); }
            }
        }

        void CopyFiles()
        {
            byte[] buffer = new byte[4 * 1024 * 1024];
            foreach (FileItem f in plan.Files)
            {
                Check();
                string dest = Path.Combine(plan.InstallDir, f.Relative);
                Current = f.Relative;
                if (File.Exists(dest))
                {
                    FileInfo existing = new FileInfo(dest);
                    if (existing.Length == f.Length && Math.Abs((existing.LastWriteTimeUtc - File.GetLastWriteTimeUtc(f.Source)).TotalSeconds) < 3)
                    {
                        Done += f.Length;
                        continue;
                    }
                }
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                string part = dest + ".prism-part";
                FileStream input;
                try { input = new FileStream(f.Source, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20, FileOptions.SequentialScan); }
                catch (Exception ex) { throw new SetupException(ReadMessage(f, ex), Exit.Failed); }
                using (input)
                using (FileStream output = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20))
                {
                    while (true)
                    {
                        int n;
                        try { n = input.Read(buffer, 0, buffer.Length); }
                        catch (IOException ex) { throw new SetupException(ReadMessage(f, ex), Exit.Failed); }
                        if (n <= 0) break;
                        output.Write(buffer, 0, n);
                        Done += n;
                        CopiedNow += n;
                        if (Cancel) { output.Close(); TryDelete(part); throw new CancelledException(); }
                    }
                }
                File.SetLastWriteTimeUtc(part, File.GetLastWriteTimeUtc(f.Source));
                if (File.Exists(dest)) { File.SetAttributes(dest, FileAttributes.Normal); File.Delete(dest); }
                File.Move(part, dest);
                File.SetAttributes(dest, FileAttributes.Normal);
            }
        }

        static string ReadMessage(FileItem f, Exception ex)
        {
            Log.Write("Read error " + f.Source + ": " + ex.Message);
            return "Setup couldn't read " + f.Relative + " from the Prism-Setup folder.\n\nIf you are installing from a disc or a USB drive, copy the whole Prism-Setup folder to your PC first, then run Setup from there.";
        }

        static void TryDelete(string path) { try { File.Delete(path); } catch { } }

        void WriteRegistration(string exe, string uninstaller)
        {
            RegistryKey hive = plan.Machine ? Registry.LocalMachine : Registry.CurrentUser;
            using (RegistryKey k = hive.CreateSubKey(Env.UninstallKey))
            {
                k.SetValue("DisplayName", "Prism");
                k.SetValue("DisplayVersion", BuildInfo.Version);
                k.SetValue("Publisher", "Prism");
                k.SetValue("InstallLocation", plan.InstallDir);
                k.SetValue("DisplayIcon", exe + ",0");
                k.SetValue("UninstallString", "\"" + uninstaller + "\" /uninstall");
                k.SetValue("QuietUninstallString", "\"" + uninstaller + "\" /uninstall /silent");
                k.SetValue("EstimatedSize", (int)Math.Min(int.MaxValue, plan.Total / 1024), RegistryValueKind.DWord);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }

        // Starts each engine once. A tool that cannot start means a missing file on this PC, so say so now, not in the middle of a task.
        string SmokeTest()
        {
            string engines = Path.Combine(plan.InstallDir, "prism-engines");
            string[][] checks = new string[][] {
                new string[] { "ffmpeg.exe", "-version", "video and audio tools" },
                new string[] { "qpdf.exe", "--version", "PDF protection" },
                new string[] { "tesseract.exe", "--version", "text recognition" },
                new string[] { "kiwix-serve.exe", "--version", "offline libraries" },
                new string[] { "llama-server.exe", "--version", "AI assistant" } };
            List<string> bad = new List<string>();
            foreach (string[] c in checks)
            {
                string path = Path.Combine(engines, c[0]);
                if (!File.Exists(path) || !Env.LooksRunnable(path)) { bad.Add(c[2]); continue; }
                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo(path, c[1]);
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    psi.RedirectStandardOutput = true;
                    psi.RedirectStandardError = true;
                    psi.WorkingDirectory = engines;
                    using (Process p = Process.Start(psi))
                    {
                        p.OutputDataReceived += delegate { };
                        p.ErrorDataReceived += delegate { };
                        p.BeginOutputReadLine();
                        p.BeginErrorReadLine();
                        if (!p.WaitForExit(30000)) { try { p.Kill(); } catch { } bad.Add(c[2]); continue; }
                        Log.Write("Smoke " + c[0] + " exit " + p.ExitCode);
                        if (p.ExitCode != 0) bad.Add(c[2]);
                    }
                }
                catch (Exception ex) { Log.Write("Smoke " + c[0] + " failed: " + ex.Message); bad.Add(c[2]); }
            }
            return bad.Count == 0 ? null : "These parts could not start on this PC: " + string.Join(", ", bad.ToArray()) + ". Restart the PC and open Prism > Settings > Check engines.";
        }
    }

    static class Ext
    {
        public static string FirstOrDefaultOrNull(this string[] items) { return items.Length > 0 ? items[0] : null; }
    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            Env.QuietWindowsErrors();
            Options o = Options.Parse(args);
            Log.Write("---- Prism Setup started: " + string.Join(" ", args));
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try
            {
                string self = Assembly.GetExecutingAssembly().Location;
                bool uninstall = o.Uninstall || Path.GetFileName(self).StartsWith("uninstall", StringComparison.OrdinalIgnoreCase);
                return uninstall ? Uninstaller.Run(o, self) : Install(o, self);
            }
            catch (SetupException ex)
            {
                Log.Write("ERROR " + ex.Message);
                if (!o.Silent) MessageBox.Show(ex.Message, "Prism Setup", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return ex.Code;
            }
            catch (Exception ex)
            {
                Log.Write("FATAL " + ex);
                if (!o.Silent) MessageBox.Show("Prism Setup hit a problem:\n\n" + ex.Message + "\n\nA log was saved to " + Log.Path, "Prism Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return Exit.Failed;
            }
        }

        static int Install(Options o, string self)
        {
            if (!o.User)
            {
                int code;
                if (!Env.EnsureElevated(o, self, out code))
                {
                    if (code != Exit.Declined) return code;
                    if (o.Silent) return Exit.Declined;
                    DialogResult r = MessageBox.Show(
                        "Prism needs your permission to install for everyone on this PC, and Windows didn't get it.\n\nYou can also install Prism just for your own account. That doesn't need administrator permission.\n\nInstall just for me?",
                        "Prism Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                    if (r != DialogResult.Yes) return Exit.Declined;
                    o.User = true;
                }
            }

            bool created;
            using (Mutex mutex = new Mutex(true, "Global\\PrismSetupRunning", out created))
            {
                if (!created)
                {
                    if (!o.Silent) MessageBox.Show("Prism Setup is already running.", "Prism Setup", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return Exit.Failed;
                }
                Unpacker unpack = null;
                try
                {
                    unpack = EmbeddedPayload(o, self);
                    if (o.Silent)
                    {
                        if (unpack != null)
                        {
                            unpack.Run();
                            if (unpack.Error != null) throw new SetupException(unpack.Error, unpack.Code);
                            o.Payload = unpack.Root;
                        }
                        Plan plan = Plan.Build(o, self);
                        Job job = new Job(plan, o, self);
                        job.Run();
                        Log.Write(job.Error ?? "Done");
                        if (job.Error == null && !o.NoLaunch) Env.LaunchPrism(Path.Combine(plan.InstallDir, "prism.exe"));
                        return job.Error != null || job.Cancelled ? job.Code : Exit.Ok;
                    }
                    // With an embedded payload the window unpacks it first and builds the plan afterwards.
                    Plan shown = unpack == null ? Plan.Build(o, self) : null;
                    using (SetupForm form = new SetupForm(shown, o, self, unpack))
                    {
                        Application.Run(form);
                        return form.ExitCode;
                    }
                }
                finally
                {
                    if (unpack != null) unpack.CleanUp();
                }
            }
        }

        // The packed files inside this exe, ready to unpack, or null when Setup should use a payload folder.
        static Unpacker EmbeddedPayload(Options o, string self)
        {
            if (o.Payload != null) return null;
            if (Directory.Exists(Path.Combine(Path.GetDirectoryName(self), "payload", "app"))) return null;
            PayloadInfo info;
            try { info = PayloadInfo.Find(self); }
            catch (PayloadException ex) { throw new SetupException(ex.Message, Exit.PayloadMissing); }
            catch (IOException ex) { throw new SetupException("Setup couldn't read its own file: " + ex.Message + "\n\nCopy Prism-Setup to your PC (for example to Downloads) and run it from there.", Exit.PayloadMissing); }
            if (info == null)
            {
                // The plain setup program is well under 1 MB; a big exe without the end marker is a download that stopped early.
                if (new FileInfo(self).Length > 4L * 1024 * 1024)
                    throw new SetupException("This Prism Setup file is incomplete (the download may have stopped early).\n\nDownload Prism-Setup again and run the new copy.", Exit.PayloadMissing);
                return null;
            }
            Unpacker u = new Unpacker(info);
            try { u.Prepare(o); }
            catch (PayloadException ex) { u.CleanUp(); throw new SetupException(ex.Message, Exit.PayloadMissing); }
            catch { u.CleanUp(); throw; }
            return u;
        }
    }

    static class Uninstaller
    {
        public static int Run(Options o, string self)
        {
            string dir = Path.GetDirectoryName(self).TrimEnd('\\');
            bool machine = false;
            using (RegistryKey k = Registry.LocalMachine.OpenSubKey(Env.UninstallKey))
            {
                string loc = k == null ? null : k.GetValue("InstallLocation") as string;
                machine = loc != null && string.Equals(loc.TrimEnd('\\'), dir, StringComparison.OrdinalIgnoreCase);
            }
            if (machine)
            {
                int code;
                if (!Env.EnsureElevated(o, self, out code))
                {
                    if (code == Exit.Declined && !o.Silent)
                        MessageBox.Show("Windows needs your permission to remove Prism. Run Uninstall again and choose Yes.", "Prism Uninstall", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return code;
                }
            }

            if (!o.Silent && MessageBox.Show("Remove Prism from this PC?\n\nFiles you made with Prism are not touched.", "Prism Uninstall", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
                return Exit.Cancelled;
            bool purge = o.Purge || (!o.Silent && MessageBox.Show("Also delete Prism's saved settings, study sources and learning progress?\n\nChoose No to keep them in case you install Prism again.", "Prism Uninstall", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes);

            Env.StopProcesses(dir);
            TryDelete(Env.StartMenuLink(machine));
            TryDelete(Env.DesktopLink(machine));
            (machine ? Registry.LocalMachine : Registry.CurrentUser).DeleteSubKeyTree(Env.UninstallKey, false);
            if (purge)
            {
                string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                foreach (string d in new string[] { Path.Combine(local, "dev.prism.workspace"), Path.Combine(local, "Prism") })
                    try { if (Directory.Exists(d)) Directory.Delete(d, true); } catch (Exception ex) { Log.Write("Purge " + d + ": " + ex.Message); }
            }

            // This exe lives inside the folder, so a short-lived cmd deletes the folder after it exits.
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/c \"ping -n 3 127.0.0.1 >nul & rmdir /s /q \"" + dir + "\"\"");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            Process.Start(psi);
            Log.Write("Uninstalled " + dir);
            if (!o.Silent) MessageBox.Show("Prism has been removed from this PC.", "Prism Uninstall", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return Exit.Ok;
        }

        static void TryDelete(string path) { try { if (File.Exists(path)) File.Delete(path); } catch (Exception ex) { Log.Write("Delete " + path + ": " + ex.Message); } }
    }

    // ---- Window ----------------------------------------------------------------------------------------------

    class GlassBar : Control
    {
        public double Value;
        public bool Indeterminate;
        int phase;

        public GlassBar()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            Height = 12;
        }

        public void Advance() { phase = (phase + 7) % 140; Invalidate(); }

        static GraphicsPath Round(Rectangle r, int radius)
        {
            GraphicsPath p = new GraphicsPath();
            int d = radius * 2;
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle r = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath track = Round(r, Height / 2))
            {
                using (SolidBrush b = new SolidBrush(Color.FromArgb(46, 255, 255, 255))) g.FillPath(b, track);
                g.SetClip(track);
                int w = Indeterminate ? (int)(Width * 0.32) : (int)Math.Round(Width * Math.Max(0, Math.Min(1, Value)));
                int x = Indeterminate ? (int)((Width + w) * (phase / 140.0)) - w : 0;
                if (w > 2)
                    using (LinearGradientBrush b = new LinearGradientBrush(new Rectangle(x, 0, Math.Max(w, 2), Height), Color.FromArgb(45, 212, 191), Color.FromArgb(129, 140, 248), 0f))
                        g.FillRectangle(b, x, 0, w, Height);
                g.ResetClip();
            }
        }
    }

    class SetupForm : Form
    {
        static readonly Color Ink = Color.FromArgb(232, 237, 249);
        static readonly Color Muted = Color.FromArgb(154, 164, 199);
        static readonly Color Accent = Color.FromArgb(99, 102, 241);

        Plan plan;
        Options opt;
        string self;
        Job job;
        Thread worker;
        System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
        Label status, detail, stats, note;
        GlassBar bar;
        Button primary, secondary;
        Image logo;
        bool finishedShown, choosing, unpacking;
        Unpacker unpack;
        public int ExitCode = Exit.Failed;

        public SetupForm(Plan plan, Options opt, string self, Unpacker unpack)
        {
            this.plan = plan; this.opt = opt; this.self = self; this.unpack = unpack;
            AutoScaleMode = AutoScaleMode.Dpi;
            AutoScaleDimensions = new SizeF(96f, 96f);
            Text = "Prism Setup";
            ClientSize = new Size(640, 400);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(13, 18, 38);
            ForeColor = Ink;
            Font = new Font("Segoe UI", 9.5f);
            DoubleBuffered = true;
            try { Icon = Icon.ExtractAssociatedIcon(self); } catch { }
            try { using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png")) logo = Image.FromStream(s); } catch { }

            Label title = MakeLabel("Prism", new Font("Segoe UI Semibold", 24f), Ink, 112, 36, 400, 44);
            MakeLabel("Offline tools and study workspace", new Font("Segoe UI", 10.5f), Muted, 114, 80, 420, 24);
            status = MakeLabel("Getting ready...", new Font("Segoe UI Semibold", 13f), Ink, 40, 146, 560, 50);
            detail = MakeLabel("", new Font("Segoe UI", 9.5f), Muted, 40, 200, 560, 44);
            bar = new GlassBar();
            bar.SetBounds(40, 252, 560, 12);
            Controls.Add(bar);
            stats = MakeLabel("", new Font("Segoe UI", 9.5f), Muted, 40, 272, 560, 22);
            note = MakeLabel(plan != null ? KindNote() : "Setup first unpacks its files to a temporary folder. They are removed again when Setup finishes.", new Font("Segoe UI", 9f), Muted, 40, 312, 400, 60);

            primary = MakeButton("Open Prism", true);
            secondary = MakeButton("Cancel", false);
            primary.Visible = false;
            primary.Click += delegate { OnPrimary(); };
            secondary.Click += delegate { OnSecondary(); };
            LayoutButtons();
            // The first control in the list is drawn on top; the note label would hide the primary button otherwise.
            primary.BringToFront();
            secondary.BringToFront();

            timer.Interval = 120;
            timer.Tick += delegate { Tick(); };
            FormClosing += OnClosing;
            Shown += delegate { if (unpack != null) StartUnpack(); else BeginInstall(); };
        }

        string KindNote()
        {
            bool hasContent = Directory.Exists(Path.Combine(plan.PayloadApp, "prism-engines", "models"))
                || Directory.Exists(Path.Combine(plan.PayloadApp, "prism-engines", "zim"));
            return hasContent
                ? "Installs the app, the AI assistant and the offline libraries, about " + Env.FormatSize(plan.Total) + " in all, to " + plan.InstallDir + ". Prism then works without internet."
                : "Installs Prism and its 51 local tools (about " + Env.FormatSize(plan.Total) + ") to " + plan.InstallDir + ". Choose AI models and study libraries inside the app.";
        }

        void BeginInstall()
        {
            if (plan.Old.Count > 0 && plan.ReplaceOld) ShowChoice(); else StartJob();
        }

        void StartUnpack()
        {
            unpacking = true;
            status.Text = "Unpacking Prism Setup...";
            detail.Text = "Getting the files ready to install.";
            secondary.Text = "Cancel";
            secondary.Enabled = true;
            worker = new Thread(unpack.Run);
            worker.IsBackground = true;
            worker.Start();
            timer.Start();
        }

        void TickUnpack()
        {
            long total = Math.Max(1, unpack.Total);
            long done = Interlocked.Read(ref unpack.Done);
            bar.Indeterminate = false;
            bar.Value = done / (double)total;
            bar.Invalidate();
            if (!unpack.Finished)
            {
                if (secondary.Enabled) stats.Text = Env.FormatSize(done) + " of " + Env.FormatSize(unpack.Total);
                return;
            }
            timer.Stop();
            worker.Join();
            unpacking = false;
            if (unpack.Cancelled)
            {
                ExitCode = Exit.Cancelled;
                Close();
                return;
            }
            string error = unpack.Error;
            if (error == null)
            {
                opt.Payload = unpack.Root;
                try { plan = Plan.Build(opt, self); }
                catch (SetupException ex) { error = ex.Message; unpack.Code = ex.Code; }
            }
            if (error != null)
            {
                status.Text = "Setup couldn't finish";
                status.ForeColor = Color.FromArgb(252, 165, 165);
                detail.Text = error;
                stats.Text = "Details are saved in " + Log.Path;
                note.Text = "";
                secondary.Text = "Close";
                secondary.Enabled = true;
                ExitCode = unpack.Code;
                return;
            }
            stats.Text = "";
            note.Text = KindNote();
            BeginInstall();
        }

        Label MakeLabel(string text, Font font, Color color, int x, int y, int w, int h)
        {
            Label l = new Label();
            l.Text = text; l.Font = font; l.ForeColor = color; l.BackColor = Color.Transparent;
            l.SetBounds(x, y, w, h);
            Controls.Add(l);
            return l;
        }

        Button MakeButton(string text, bool isPrimary)
        {
            Button b = new Button();
            b.Text = text;
            b.Size = new Size(130, 38);
            b.FlatStyle = FlatStyle.Flat;
            b.FlatAppearance.BorderSize = isPrimary ? 0 : 1;
            b.FlatAppearance.BorderColor = Color.FromArgb(90, 255, 255, 255);
            b.BackColor = isPrimary ? Accent : Color.FromArgb(30, 36, 66);
            b.ForeColor = Color.White;
            b.Font = new Font("Segoe UI Semibold", 9.5f);
            b.Cursor = Cursors.Hand;
            Controls.Add(b);
            return b;
        }

        void LayoutButtons()
        {
            secondary.Location = new Point(ClientSize.Width - 40 - secondary.Width, 322);
            primary.Location = new Point(secondary.Left - 12 - primary.Width, 322);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            using (LinearGradientBrush b = new LinearGradientBrush(ClientRectangle, Color.FromArgb(14, 19, 42), Color.FromArgb(22, 27, 58), 70f))
                e.Graphics.FillRectangle(b, ClientRectangle);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (GraphicsPath glow = new GraphicsPath())
            {
                glow.AddEllipse(-120, -160, 420, 320);
                using (PathGradientBrush pg = new PathGradientBrush(glow))
                {
                    pg.CenterColor = Color.FromArgb(70, 99, 102, 241);
                    pg.SurroundColors = new Color[] { Color.FromArgb(0, 99, 102, 241) };
                    e.Graphics.FillPath(pg, glow);
                }
            }
            if (logo != null)
            {
                e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                e.Graphics.DrawImage(logo, new Rectangle(40, 34, 56, 56));
            }
            base.OnPaint(e);
        }

        // Another Prism is already on this PC: ask once. "Replace" is the default and leaves only one entry in Apps and Start.
        void ShowChoice()
        {
            choosing = true;
            status.Text = "Prism is already installed on this PC";
            StringBuilder sb = new StringBuilder();
            foreach (OldInstall o in plan.Old) sb.Append(o.Describe()).Append('\n');
            detail.Text = sb.ToString().TrimEnd();
            stats.Text = "Your files, settings and downloaded content are kept.";
            note.Text = "Replace the old version: removes the older copy and installs this one, so Prism appears only once in Apps and the Start menu.\nKeep both: installs next to it (two entries).";
            primary.Text = "Replace the old version";
            primary.Width = 200;
            primary.Visible = true;
            secondary.Text = "Keep both";
            secondary.Width = 130;
            LayoutButtons();
            primary.Focus();
        }

        void StartJob()
        {
            choosing = false;
            primary.Width = 130;
            LayoutButtons();
            finishedShown = false;
            job = new Job(plan, opt, self);
            primary.Visible = false;
            secondary.Text = "Cancel";
            secondary.Enabled = true;
            status.ForeColor = Ink;
            if (plan.Notice != null) note.Text = plan.Notice + "\n" + note.Text;
            worker = new Thread(job.Run);
            worker.IsBackground = true;
            worker.Start();
            timer.Start();
        }

        string Remaining()
        {
            double secs = job.Clock.Elapsed.TotalSeconds;
            if (secs < 6 || job.CopiedNow < 64L * 1024 * 1024) return "";
            double rate = job.CopiedNow / secs;
            double left = (job.Total - job.Done) / Math.Max(rate, 1);
            if (left < 60) return " - less than a minute left";
            return " - about " + Math.Ceiling(left / 60) + " min left";
        }

        void Tick()
        {
            if (unpacking) { TickUnpack(); return; }
            long total = Math.Max(1, job.Total);
            bar.Indeterminate = job.Indeterminate;
            bar.Value = job.Done / (double)total;
            if (job.Indeterminate) bar.Advance(); else bar.Invalidate();
            status.Text = job.Status;
            detail.Text = job.Current;
            if (!job.Finished)
            {
                stats.Text = job.Indeterminate ? "" : Env.FormatSize(job.Done) + " of " + Env.FormatSize(job.Total) + Remaining();
                return;
            }
            if (finishedShown) return;
            finishedShown = true;
            timer.Stop();
            worker.Join();
            Finish();
        }

        void Finish()
        {
            bar.Indeterminate = false;
            if (job.Error != null)
            {
                bar.Value = job.Done / (double)Math.Max(1, job.Total);
                status.ForeColor = Color.FromArgb(252, 165, 165);
                detail.Text = job.Error;
                stats.Text = "Details are saved in " + Log.Path;
                primary.Text = "Try again";
                primary.Visible = true;
                secondary.Text = "Close";
                secondary.Enabled = true;
                ExitCode = job.Code;
                return;
            }
            if (job.Cancelled)
            {
                primary.Text = "Continue";
                primary.Visible = true;
                secondary.Text = "Close";
                secondary.Enabled = true;
                stats.Text = "";
                ExitCode = Exit.Cancelled;
                return;
            }
            bar.Value = 1;
            status.Text = "Prism is ready";
            detail.Text = job.Warning != null
                ? job.Warning
                : "Open it from the Start menu or the Prism icon on your desktop. Everything works without internet.";
            stats.Text = "Installed to " + plan.InstallDir;
            note.Text = "";
            primary.Text = "Open Prism";
            primary.Visible = true;
            primary.Focus();
            secondary.Text = "Close";
            secondary.Enabled = true;
            ExitCode = Exit.Ok;
            if (job.OldNote != null) MessageBox.Show(this, job.OldNote, "Prism Setup", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        void OnPrimary()
        {
            if (choosing) { plan.ReplaceOld = true; StartJob(); return; }
            if (primary.Text == "Open Prism")
            {
                Env.LaunchPrism(Path.Combine(plan.InstallDir, "prism.exe"));
                Close();
            }
            else StartJob();
        }

        void OnSecondary()
        {
            if (choosing) { plan.ReplaceOld = false; Log.Write("Keeping the older install(s) next to the new one."); StartJob(); return; }
            if (unpacking)
            {
                if (!secondary.Enabled) return;
                if (MessageBox.Show(this, "Stop Prism Setup?\n\nNothing has been installed yet.", "Prism Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
                // Unpacking may have finished while the question was open: stop whatever runs now.
                if (unpacking) unpack.Cancel = true;
                else if (choosing) { ExitCode = Exit.Cancelled; Close(); return; }
                else if (job != null && !job.Finished) job.Cancel = true;
                else return;
                secondary.Enabled = false;
                status.Text = "Stopping...";
                return;
            }
            if (job != null && !job.Finished)
            {
                if (MessageBox.Show(this, "Stop installing Prism?\n\nYou can run Setup again later and it will continue where it stopped.", "Prism Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
                {
                    job.Cancel = true;
                    secondary.Enabled = false;
                    status.Text = "Stopping...";
                }
            }
            else Close();
        }

        void OnClosing(object sender, FormClosingEventArgs e)
        {
            if (choosing) { ExitCode = Exit.Cancelled; return; }
            if (unpacking) { e.Cancel = true; OnSecondary(); return; }
            if (job != null && !job.Finished)
            {
                e.Cancel = true;
                OnSecondary();
            }
        }
    }
}
