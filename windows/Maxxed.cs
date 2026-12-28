// L'app Windows : une fenêtre, une icône près de l'horloge et un widget, autour du même service que l'app Mac.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace Maxxed
{
    static class Program
    {
        public static readonly string Home = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        public static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Maxxed");
        public static readonly string Version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
        public static bool Again;

        [STAThread]
        static int Main(string[] args)
        {
            if (args.Contains("--installer")) return Install();
            using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Maxxed-ouvrir"))
            using (var quit = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Maxxed-quitter"))
            using (var one = new Mutex(true, @"Local\Maxxed", out var first))
            {
                // Une seule app à la fois : la deuxième montre la fenêtre de la première.
                if (!first) { Native.AllowSetForegroundWindow(-1); open.Set(); return 0; }
                quit.Reset();
                // Pas dans le dossier de l'app : une mise à jour doit pouvoir le renommer.
                Directory.SetCurrentDirectory(Environment.SystemDirectory);
                Directory.CreateDirectory(Data);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                var shell = new Shell(args.Contains("--discret"));
                ThreadPool.RegisterWaitForSingleObject(open, (_, __) => shell.Later(shell.Reveal), null, -1, false);
                ThreadPool.RegisterWaitForSingleObject(quit, (_, __) => shell.Later(shell.Quit), null, -1, false);
                Application.Run();
                one.ReleaseMutex();
            }
            if (Again) Process.Start(new ProcessStartInfo(Application.ExecutablePath) { UseShellExecute = true });
            return 0;
        }

        /// <summary>Maxxed.exe --installer : range l'app à sa place depuis son dossier décompressé, sans fenêtre ni téléchargement. C'est ce que lance winget (windows/winget.mjs).</summary>
        static int Install()
        {
            var info = Script(Path.Combine(Home, "install.ps1"));
            info.EnvironmentVariables["MAXXED_DOSSIER"] = Home;
            info.EnvironmentVariables["MAXXED_OUVRIR"] = "rouvrir";
            info.EnvironmentVariables["MAXXED_LANGUE"] = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "fr" ? "fr" : "en";
            using (var p = Process.Start(info)) { p.WaitForExit(); return p.ExitCode; }
        }
        /// <summary>install.ps1, lancé sans fenêtre par le PowerShell de Windows.</summary>
        public static ProcessStartInfo Script(string path)
        {
            var info = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"), "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + path + "\"") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() };
            info.EnvironmentVariables.Remove("PSModulePath"); // Celui de PowerShell 7, s'il a ouvert l'app, cache ses propres commandes à Windows PowerShell.
            return info;
        }
    }

    /// <summary>Le service Node livré avec l'app. Il s'arrête avec elle, même si elle plante.</summary>
    sealed class Engine
    {
        readonly Process node = new Process();
        readonly StringBuilder trace = new StringBuilder();
        IntPtr job;
        bool stopping;
        /// <summary>La clé du service, neuve à chaque ouverture : sans elle, un autre compte ou une autre app du PC n'obtient rien de lui.</summary>
        public readonly string Key = Draw();
        static string Draw() { var b = new byte[32]; using (var r = RandomNumberGenerator.Create()) r.GetBytes(b); return BitConverter.ToString(b).Replace("-", ""); }
        public event Action<Uri> Ready;
        public event Action<string> Failed;
        public string Trace { get { lock (trace) return trace.ToString(); } }

        public void Start()
        {
            var exe = Path.Combine(Program.Home, "node.exe");
            if (!File.Exists(exe)) { Failed?.Invoke(Words.Say("Node est absent de l'app.", "Node is missing from the app.")); return; }
            node.StartInfo = new ProcessStartInfo(exe, "\"" + Path.Combine(Program.Home, @"app\src\server.js") + "\"")
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
            };
            node.StartInfo.EnvironmentVariables["TMT_PARENT"] = "1";
            node.StartInfo.EnvironmentVariables["TMT_CLE"] = Key;
            // Pour une installation neuve seulement : la langue de Windows.
            node.StartInfo.EnvironmentVariables["TMT_LANGUE"] = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "fr" ? "fr" : "en";
            node.EnableRaisingEvents = true;
            node.OutputDataReceived += (_, e) => { var m = Regex.Match(e.Data ?? "", @"http://127\.0\.0\.1:\d+$"); if (m.Success) Ready?.Invoke(new Uri(m.Value)); };
            node.ErrorDataReceived += (_, e) => { lock (trace) { trace.AppendLine(e.Data); if (trace.Length > 4000) trace.Remove(0, trace.Length - 4000); } };
            node.Exited += async (_, __) => { if (stopping) return; await Task.Delay(300); Failed?.Invoke(Words.Say("Le moteur s'est arrêté.", "The engine stopped.")); };
            try { node.Start(); } catch (Exception e) { Failed?.Invoke(Words.Say("Le moteur ne se lance pas : ", "The engine won't start: ") + e.Message); return; }
            job = Native.KillWithMe(node.Handle);
            node.BeginOutputReadLine();
            node.BeginErrorReadLine();
        }

        public void Stop()
        {
            stopping = true;
            try { node.StandardInput.Close(); if (!node.WaitForExit(1500)) node.Kill(); }
            catch (Exception e) when (e is InvalidOperationException || e is IOException || e is System.ComponentModel.Win32Exception) { /* jamais lancé, déjà fini, ou en train de finir : Windows refuse alors de l'arrêter */ }
        }
    }

    /// <summary>L'ouverture avec Windows, au même endroit que toutes les apps : la personne la retrouve dans Applications, Démarrage.</summary>
    static class Startup
    {
        const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run", Approved = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
        static string Command => "\"" + Application.ExecutablePath + "\" --discret";
        public static string State
        {
            get
            {
                using (var run = Registry.CurrentUser.OpenSubKey(Run))
                using (var approved = Registry.CurrentUser.OpenSubKey(Approved))
                {
                    if ((run?.GetValue("Maxxed") as string) != Command) return "non";
                    // Un premier octet impair : coupé depuis les réglages de Windows.
                    return approved?.GetValue("Maxxed") is byte[] b && b.Length > 0 && (b[0] & 1) == 1 ? "attente" : "oui";
                }
            }
        }
        public static void Set(bool on)
        {
            using (var run = Registry.CurrentUser.CreateSubKey(Run)) { if (on) run.SetValue("Maxxed", Command); else run.DeleteValue("Maxxed", false); }
        }
    }

    /// <summary>L'installation lancée par le bouton « Installer » : install.ps1, celui de la commande de PowerShell.</summary>
    sealed class Updater
    {
        // Un fichier et pas un tuyau : l'app se ferme au milieu, et le script doit pouvoir continuer d'écrire.
        static readonly string Journal = Path.Combine(Path.GetTempPath(), "maxxed-maj.log");
        Process running;
        public string Missed = "";
        public bool Busy => running != null;
        public static readonly bool Able = CanReplace();

        public Updater() { Missed = Read().error ?? ""; Forget(); }

        static bool CanReplace()
        {
            if (!File.Exists(Path.Combine(Program.Home, "install.ps1"))) return false;
            var trial = Path.Combine(Path.GetDirectoryName(Program.Home) ?? "", ".maxxed-" + Process.GetCurrentProcess().Id);
            try { Directory.CreateDirectory(trial); Directory.Delete(trial); return true; } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { return false; }
        }
        static void Forget() { try { File.Delete(Journal); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { /* encore tenu : il sera réécrit */ } }

        public void Start(bool again, Action<Action> later)
        {
            if (Busy || !Able) return;
            Missed = "";
            // Le script est copié avant de partir : son dossier disparaît avec l'ancienne app.
            var script = Path.Combine(Path.GetTempPath(), "maxxed-maj.ps1");
            File.Copy(Path.Combine(Program.Home, "install.ps1"), script, true);
            File.WriteAllText(Journal, "");
            var info = Program.Script(script);
            // Ces deux-là servent aux essais dans un terminal : hérités ici, ils feraient venir la mise à jour d'ailleurs.
            foreach (var name in new[] { "MAXXED_BASE", "MAXXED_DOSSIER" }) info.EnvironmentVariables.Remove(name);
            info.EnvironmentVariables["MAXXED_APP"] = "oui";
            info.EnvironmentVariables["MAXXED_FORCER"] = again ? "oui" : "non";
            info.EnvironmentVariables["MAXXED_LANGUE"] = Words.Say("fr", "en");
            info.EnvironmentVariables["MAXXED_DEST"] = Program.Home;
            info.EnvironmentVariables["MAXXED_JOURNAL"] = Journal;
            var p = new Process { StartInfo = info, EnableRaisingEvents = true };
            p.Exited += (_, __) => later(() =>
            {
                running = null;
                if (p.ExitCode != 0) Missed = Read().error ?? Words.Say("L'installation s'est arrêtée. Rien n'a changé, réessaie.", "The installation stopped. Nothing changed, try again.");
                Forget();
            });
            running = p;
            try { p.Start(); } catch { running = null; Forget(); throw; }
        }

        /// <summary>install.ps1 parle la langue de l'app : ses repères se lisent dans les deux.</summary>
        public (string step, double part, string error) Read()
        {
            string text;
            try { using (var f = new FileStream(Journal, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) using (var r = new StreamReader(f, Encoding.UTF8)) text = r.ReadToEnd(); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { return ("", 0, null); }
            var lines = text.Split('\r', '\n');
            var error = lines.Select(l => Regex.Match(l, "^Maxxed ?: (.*)")).LastOrDefault(m => m.Success)?.Groups[1].Value;
            if (!string.IsNullOrEmpty(error)) error = char.ToUpper(error[0]) + error.Substring(1);
            var done = lines.Any(l => l.Contains("je lui demande de quitter") || l.Contains("asking it to quit"));
            var percent = Regex.Match(lines.LastOrDefault(l => l.Contains("%")) ?? "", @"\d+(?= ?%)").Value;
            return (done ? "pose" : lines.Any(l => l.StartsWith("Téléchargement") || l.StartsWith("Downloading")) ? "telechargement" : "recherche", done ? 1 : percent == "" ? 0 : int.Parse(percent) / 100.0, error);
        }
    }

    /// <summary>Une question ou une panne, aux couleurs de l'app.</summary>
    sealed class Notice : Form
    {
        Notice(Screen screen, string title, string text, string[] buttons, bool dark)
        {
            // Mesurée pour l'écran où elle s'ouvre : DeviceDpi et les polices de Windows restent à l'échelle du démarrage de l'app.
            var k = (float)Native.Scale(screen);
            Font = Native.Scaled(SystemFonts.MessageBoxFont, k);
            (Text, FormBorderStyle, MaximizeBox, MinimizeBox, ShowInTaskbar, StartPosition) = ("Maxxed", FormBorderStyle.FixedDialog, false, false, false, FormStartPosition.Manual);
            Location = new Point(screen.WorkingArea.Left + screen.WorkingArea.Width / 2, screen.WorkingArea.Top + screen.WorkingArea.Height / 2);
            (BackColor, ForeColor) = (Theme.Paper(dark), Theme.Ink(dark));
            (AutoSize, AutoSizeMode, Padding) = (true, AutoSizeMode.GrowAndShrink, new Padding((int)(22 * k)));
            var stack = new TableLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, ColumnCount = 1, Location = new Point((int)(22 * k), (int)(22 * k)) };
            var width = new Size((int)(420 * k), 0);
            stack.Controls.Add(new Label { Text = title, AutoSize = true, MaximumSize = width, Font = new Font(Font.FontFamily, Font.Size * 1.25f, FontStyle.Bold, GraphicsUnit.Pixel), Margin = new Padding(0, 0, 0, (int)(8 * k)), UseMnemonic = false });
            if (text != "") stack.Controls.Add(new Label { Text = text, AutoSize = true, MaximumSize = width, UseMnemonic = false });
            var row = new FlowLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Anchor = AnchorStyles.Right, Margin = new Padding(0, (int)(18 * k), 0, 0), WrapContents = false };
            for (var i = 0; i < buttons.Length; i++)
            {
                var b = new Button { Text = buttons[i], AutoSize = true, DialogResult = i == 0 ? DialogResult.OK : i == buttons.Length - 1 ? DialogResult.Cancel : DialogResult.Yes, FlatStyle = FlatStyle.Flat, Padding = new Padding((int)(10 * k), (int)(4 * k), (int)(10 * k), (int)(4 * k)), Margin = new Padding((int)(8 * k), 0, 0, 0), UseMnemonic = false };
                (b.BackColor, b.ForeColor) = i == 0 ? (Theme.Ink(dark), Theme.Paper(dark)) : (Theme.Chip(dark), Theme.Ink(dark));
                b.FlatAppearance.BorderSize = 0;
                row.Controls.Add(b);
                if (i == 0) AcceptButton = b;
                if (i == buttons.Length - 1) CancelButton = b;
            }
            stack.Controls.Add(row);
            Controls.Add(stack);
            HandleCreated += (_, __) => Native.Dress(Handle, dark, Theme.Paper(dark), null);
        }
        public static DialogResult Ask(IWin32Window owner, string title, string text, bool dark, params string[] buttons)
        {
            var form = owner as Form;
            var screen = form == null ? Screen.PrimaryScreen : Screen.FromControl(form);
            using (var n = new Notice(screen, title, text, buttons, dark))
            {
                n.Load += (_, __) =>
                {
                    Rectangle area = screen.WorkingArea, about = form == null || form.WindowState == FormWindowState.Minimized ? area : form.Bounds;
                    n.Location = new Point(Math.Max(area.Left, Math.Min(about.Left + (about.Width - n.Width) / 2, area.Right - n.Width)), Math.Max(area.Top, Math.Min(about.Top + (about.Height - n.Height) / 2, area.Bottom - n.Height)));
                };
                if (owner == null) { n.ShowInTaskbar = true; n.TopMost = true; }
                return n.ShowDialog(owner);
            }
        }
    }

    static class Theme
    {
        public static Color Paper(bool dark) => dark ? Color.FromArgb(0x0a, 0x0a, 0x0a) : Color.White;
        public static Color Line(bool dark) => dark ? Color.FromArgb(0x2b, 0x2b, 0x2b) : Color.FromArgb(0xde, 0xdc, 0xd4);
        public static Color Ink(bool dark) => dark ? Color.FromArgb(0xf2, 0xf0, 0xe9) : Color.FromArgb(0x17, 0x17, 0x14);
        public static Color Chip(bool dark) => dark ? Color.FromArgb(0x2b, 0x2b, 0x2b) : Color.FromArgb(0xe6, 0xe5, 0xe1);
        static bool Light(string name) { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")) return !(k?.GetValue(name) is int v) || v != 0; }
        public static bool SystemDark => !Light("AppsUseLightTheme");
        public static bool TaskbarDark => !Light("SystemUsesLightTheme");
    }

    /// <summary>Les écrans changent pendant que l'app tourne : échelle, écran débranché, bureau à distance. Une place notée hier doit tenir dans l'écran d'aujourd'hui.</summary>
    static class Screens
    {
        /// <summary>La même place, à l'échelle de son écran et sans en dépasser. scale : l'échelle quand elle a été notée, 0 si c'est celle de maintenant.</summary>
        public static Rectangle Fit(Rectangle r, double scale)
        {
            var screen = Screen.FromRectangle(r);
            var area = screen.WorkingArea;
            double k = Native.Scale(screen), z = scale > 0 ? k / scale : 1;
            var rim = (int)(8 * k); // le bord invisible d'une fenêtre, qui dépasse quand elle est collée à un côté
            var size = new Size(Math.Min((int)Math.Round(r.Width * z), area.Width + 2 * rim), Math.Min((int)Math.Round(r.Height * z), area.Height + rim));
            if (!area.IntersectsWith(r)) return Middle(area, size);
            return new Rectangle(new Point(Math.Max(area.Left - rim, Math.Min(r.X, area.Right + rim - size.Width)), Math.Max(area.Top, Math.Min(r.Y, area.Bottom + rim - size.Height))), size);
        }
        public static Rectangle Middle(Rectangle area, Size size)
        {
            size = new Size(Math.Min(size.Width, area.Width), Math.Min(size.Height, area.Height));
            return new Rectangle(area.Left + (area.Width - size.Width) / 2, area.Top + (area.Height - size.Height) / 2, size.Width, size.Height);
        }
        /// <summary>La plus petite fenêtre utile, sans jamais demander plus que l'écran.</summary>
        public static Size Least(Rectangle place)
        {
            var screen = Screen.FromRectangle(place);
            var k = Native.Scale(screen);
            return new Size(Math.Min((int)(496 * k), screen.WorkingArea.Width), Math.Min((int)(600 * k), screen.WorkingArea.Height));
        }
    }

    /// <summary>Le widget : une petite fenêtre sans cadre, au coin de l'horloge. Un clic ailleurs la ferme.</summary>
    sealed class Widget : Form
    {
        public readonly WebView2 Web = new WebView2 { Dock = DockStyle.Fill };
        double height = 462;
        readonly Stopwatch closed = new Stopwatch(); // pas l'heure du PC : elle recule parfois, au réveil ou à la main
        public Widget()
        {
            (FormBorderStyle, ShowInTaskbar, TopMost, StartPosition, AutoScaleMode, Text) = (FormBorderStyle.None, false, true, FormStartPosition.Manual, AutoScaleMode.None, "Maxxed, widget");
            Padding = new Padding(1); // le contour : la couleur du fond de la fenêtre, autour de la page
            Controls.Add(Web);
            ActiveControl = Web; // sinon Windows cherche un premier bouton à cercler
            Deactivate += (_, __) => Dismiss();
            DpiChanged += (_, __) => BeginInvoke((Action)Replace);
        }
        /// <summary>L'écran a changé sous le widget ouvert.</summary>
        public void Replace() { if (Visible) Place(); }
        protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80; p.ClassStyle |= 0x20000; return p; } } // hors d'Alt+Tab, avec une ombre
        /// <summary>Le clic sur l'icône retire d'abord le focus au widget : sans ce délai il se rouvrirait aussitôt.</summary>
        public bool JustClosed => closed.IsRunning && closed.ElapsedMilliseconds < 300;
        public void Tall(double css) { height = css; Replace(); }
        void Place()
        {
            var screen = Screen.PrimaryScreen;
            var area = screen.WorkingArea;
            double k = Native.Scale(screen), gap = 12 * k;
            var size = new Size((int)Math.Round(320 * k) + 2, Math.Min((int)Math.Round(height * k) + 2, area.Height - (int)(2 * gap)));
            var top = area.Top > screen.Bounds.Top ? area.Top + (int)gap : area.Bottom - size.Height - (int)gap;
            Bounds = new Rectangle(new Point(area.Left > screen.Bounds.Left ? area.Left + (int)gap : area.Right - size.Width - (int)gap, top), size);
        }
        public void Present()
        {
            Place();
            Show();
            Place();
            Native.SetForegroundWindow(Handle);
            Activate();
            Web.Focus();
        }
        /// <summary>Alt+F4 : comme un clic ailleurs. Détruit, le widget ne se rouvrirait plus.</summary>
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Dismiss(); }
            base.OnFormClosing(e);
        }
        public void Dismiss()
        {
            if (!Visible) return;
            closed.Restart();
            Hide();
            Web.CoreWebView2?.ExecuteScriptAsync("window.regarde = false; document.activeElement?.blur()");
        }
    }

    sealed class Shell : Form
    {
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        static readonly string Bridge = ReadBridge(), Memory = Path.Combine(Program.Data, "fenetre.txt");
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
        readonly Widget widget = new Widget();
        readonly NotifyIcon tray = new NotifyIcon();
        readonly Engine engine = new Engine();
        readonly Updater updater = new Updater();
        readonly HttpClient http = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(10) };
        readonly System.Windows.Forms.Timer minute = new System.Windows.Forms.Timer { Interval = 60_000 };
        readonly List<string> pending = new List<string>();
        readonly HashSet<string> warned = new HashSet<string>();
        CoreWebView2Environment environment;
        Uri origin;
        string theme = "clair";
        bool loading, loaded, told, leaving, gone, failed, wide;

        /// <summary>Agrandie, ou réduite depuis cet état : elle le retrouve en revenant.</summary>
        bool Wide => WindowState == FormWindowState.Maximized || WindowState == FormWindowState.Minimized && wide;
        bool Dark => theme == "sombre" || theme == "auto" && Theme.SystemDark;

        public Shell(bool quiet)
        {
            (Text, AutoScaleMode, KeyPreview, StartPosition) = ("Maxxed", AutoScaleMode.None, true, FormStartPosition.Manual);
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("Maxxed.ico")) Icon = new Icon(s);
            var k = Native.Scale(Screen.PrimaryScreen);
            Bounds = Screens.Middle(Screen.PrimaryScreen.WorkingArea, new Size((int)(1296 * k), (int)(900 * k)));
            Recall();
            MinimumSize = Screens.Least(Bounds);
            Controls.Add(web);
            Dress();
            _ = Handle; // la fenêtre existe sans se montrer : le raccourci et les messages ont besoin d'elle
            Native.RegisterHotKey(Handle, 1, 0x4003, 'T'); // Ctrl+Alt+T, sans répétition
            Resize += (_, __) => { if (WindowState != FormWindowState.Minimized) wide = Wide; TellVisible(); };
            DpiChanged += (_, e) => { MinimumSize = Screens.Least(e.SuggestedRectangle); Later(Settle); };
            SystemEvents.DisplaySettingsChanged += Rearranged;
            SystemEvents.UserPreferenceChanged += Repaint;
            Native.RegisterSuspendResumeNotification(Handle, 0);
            BuildMenu();
            BuildTray();
            http.DefaultRequestHeaders.Add("Maxxed-Cle", engine.Key);
            engine.Ready += url => Later(() => { origin = url; Fill(); });
            engine.Failed += cause => Later(() => Fail(cause));
            minute.Tick += (_, __) => Refresh(null);
            if (!quiet) Reveal();
            Begin();
        }

        public void Later(Action what) { try { BeginInvoke(what); } catch (InvalidOperationException) { /* l'app se ferme */ } }

        async void Begin()
        {
            engine.Start();
            try { environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Data, "WebView2"), new CoreWebView2EnvironmentOptions { Language = Words.Say("fr", "en") }); }
            catch (WebView2RuntimeNotFoundException)
            {
                failed = true;
                if (Notice.Ask(null, Words.Say("Il manque WebView2", "WebView2 is missing"), Words.Say("Maxxed s'affiche avec ce composant gratuit de Microsoft, absent de ce PC. Installe-le, puis rouvre Maxxed.", "Maxxed is displayed with this free Microsoft component, which isn't on this PC. Install it, then reopen Maxxed."), Dark, Words.Say("Ouvrir la page de Microsoft", "Open the Microsoft page"), Words.Say("Quitter", "Quit")) == DialogResult.OK) External("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
                Quit();
                return;
            }
            catch (Exception e) { Fail(Words.Say("WebView2 ne se lance pas : ", "WebView2 won't start: ") + e.Message); return; }
            Fill();
        }

        /// <summary>La page et le widget se chargent quand le service et WebView2 sont prêts tous les deux.</summary>
        async void Fill()
        {
            if (origin == null || environment == null) return;
            if (Visible) LoadPage();
            try
            {
                if (widget.Web.CoreWebView2 == null) { _ = widget.Handle; await Prepare(widget.Web); widget.Web.CoreWebView2.Navigate(Opening("/widget.html")); Dress(); Refresh(null); minute.Start(); await Task.Delay(5000); Refresh(null); }
            }
            catch (Exception e) { if (!leaving) Fail(Words.Say("Le widget ne s'ouvre pas : ", "The widget won't open: ") + e.Message); }
        }
        async void LoadPage()
        {
            if (loading || origin == null || environment == null) return;
            loading = true;
            try
            {
                await Prepare(web);
                web.CoreWebView2.DownloadStarting += Save;
                web.CoreWebView2.ScriptDialogOpening += Confirm;
                web.CoreWebView2.NavigationCompleted += (_, __) => { loaded = true; TellVisible(); foreach (var s in pending) web.CoreWebView2.ExecuteScriptAsync(s); pending.Clear(); };
                web.CoreWebView2.Navigate(Opening("/"));
                Dress();
                web.Focus();
            }
            catch (Exception e) { if (!leaving) Fail(Words.Say("La fenêtre ne s'ouvre pas : ", "The window won't open: ") + e.Message); }
        }

        async Task Prepare(WebView2 view)
        {
            await view.EnsureCoreWebView2Async(environment);
            var core = view.CoreWebView2;
            var s = core.Settings;
            (s.AreDevToolsEnabled, s.AreBrowserAcceleratorKeysEnabled, s.IsStatusBarEnabled, s.IsZoomControlEnabled, s.IsSwipeNavigationEnabled, s.IsPasswordAutosaveEnabled, s.IsGeneralAutofillEnabled, s.AreDefaultScriptDialogsEnabled) = (false, false, false, false, false, false, false, false);
            await core.AddScriptToExecuteOnDocumentCreatedAsync(Bridge);
            core.WebMessageReceived += (_, e) => { if (Ours(e.Source)) Heard(core, (Dictionary<string, object>)Json.DeserializeObject(e.WebMessageAsJson)); };
            core.NavigationStarting += (_, e) => { if (!Ours(e.Uri) && e.Uri != "about:blank") { e.Cancel = true; External(e.Uri); } };
            core.NewWindowRequested += (_, e) => { e.Handled = true; External(e.Uri); };
            core.PermissionRequested += (_, e) => e.State = Ours(e.Uri) && e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            // Une page arrêtée resterait blanche ; sans le navigateur entier, seule une relance la ramène.
            core.ProcessFailed += (_, e) =>
            {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited || e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) core.Reload();
                else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited && !leaving) { Program.Again = true; Quit(); }
            };
        }
        /// <summary>Le service échange la clé contre un cookie, puis renvoie vers la même page sans elle.</summary>
        string Opening(string page) => new Uri(origin, page + "?cle=" + engine.Key).AbsoluteUri;
        bool Ours(string url) => Uri.TryCreate(url, UriKind.Absolute, out var u) && origin != null && u.GetLeftPart(UriPartial.Authority) == origin.GetLeftPart(UriPartial.Authority);
        void External(string url)
        {
            try { if (Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == "https") Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); }
            catch (Exception e) when (e is System.ComponentModel.Win32Exception || e is FileNotFoundException)
            {
                // Aucun navigateur par défaut, ou il a été désinstallé. Hors de l'événement de la page : une question n'y a pas sa place.
                var address = new Uri(url).AbsoluteUri;
                Later(() => { if (Notice.Ask(Visible ? this : null, Words.Say("Aucun navigateur ne s'est ouvert", "No browser opened"), address, Dark, Words.Say("Copier l'adresse", "Copy the address"), Words.Say("Fermer", "Close")) == DialogResult.OK) Copy(address); });
            }
        }
        /// <summary>Une autre app tient parfois le presse-papiers un instant.</summary>
        static void Copy(string text) { try { Clipboard.SetDataObject(text, true, 10, 100); } catch (ExternalException) { /* tenu trop longtemps */ } }
        static string ReadBridge() { using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("pont.js")) using (var r = new StreamReader(s, Encoding.UTF8)) return r.ReadToEnd(); }

        // --- Ce que disent les pages ---

        void Heard(CoreWebView2 from, Dictionary<string, object> said)
        {
            var body = said["body"];
            switch (said["to"] as string)
            {
                case "theme": theme = body as string ?? "clair"; Dress(); break;
                case "touche": Press(body as string); break;
                case "widget":
                    if (body is Dictionary<string, object> d && d.TryGetValue("hauteur", out var tall)) { var css = Convert.ToDouble(tall); if (css >= 200) widget.Tall(Math.Min(css, 700)); }
                    else if (body as string == "chiffres") Refresh(null);
                    else { widget.Dismiss(); if (body as string != "fermer") Press(body as string); } // Échap ferme le widget, pas la fenêtre derrière
                    break;
                case "mac":
                    string error = null;
                    try { Do((Dictionary<string, object>)body); } catch (Exception e) { error = e.Message; }
                    var (step, part, _) = updater.Read();
                    from.PostWebMessageAsJson(Json.Serialize(new { id = said["id"], error, state = new { installe = Updater.Able, occupe = updater.Busy, part, etape = step, echec = updater.Missed, ouverture = Startup.State } }));
                    break;
            }
        }
        void Press(string key)
        {
            switch (key)
            {
                case "ouvrir": Reveal(); break;
                case "reglages": Ask("document.getElementById('onglet-reglages')?.click()"); break;
                case "analyse": Ask("document.getElementById('onglet-analyse')?.click()"); break;
                case "partager": Ask("window.partageJour?.()"); break;
                case "widget": Toggle(); break;
                case "recharger": web.CoreWebView2?.Reload(); break;
                case "fermer": if (Visible) Close(); break;
                case "quitter": Later(Quit); break; // hors de l'événement de la page, que Quit détruit
            }
        }
        void Do(Dictionary<string, object> ask)
        {
            bool Yes(string name) => ask.TryGetValue(name, out var v) && v is bool b && b;
            switch (ask["action"] as string)
            {
                case "installer": updater.Start(Yes("encore"), Later); break;
                case "ouverture": Startup.Set(Yes("oui")); break;
                case "reglages": Process.Start(new ProcessStartInfo("ms-settings:startupapps") { UseShellExecute = true }); break;
                case "vu": updater.Missed = ""; break;
                case "barre": Refresh(null); break;
            }
        }
        void Ask(string script)
        {
            Reveal();
            if (loaded) web.CoreWebView2.ExecuteScriptAsync(script); else pending.Add(script);
        }

        // --- Fenêtre, icône et widget ---

        public void Reveal()
        {
            if (WindowState == FormWindowState.Minimized) WindowState = wide ? FormWindowState.Maximized : FormWindowState.Normal;
            Settle(); // cachée, elle a pu rester sur un écran débranché
            Show();
            Native.SetForegroundWindow(Handle);
            Activate();
            foreach (var asked in OwnedForms) asked.Activate(); // une question attend : c'est elle qui reçoit le clavier
            LoadPage();
            TellVisible();
        }
        void TellVisible()
        {
            var seen = Visible && WindowState != FormWindowState.Minimized ? "true" : "false";
            if (loaded) web.CoreWebView2.ExecuteScriptAsync("window.regarde = " + seen + "; if (" + seen + ") window.revient?.(); 0");
        }
        void Toggle()
        {
            if (widget.Visible) { widget.Dismiss(); return; }
            if (widget.JustClosed || widget.Web.CoreWebView2 == null) return;
            widget.Present();
            widget.Web.CoreWebView2.ExecuteScriptAsync("window.ouvre?.()");
            Refresh(null);
        }
        double menuScale;
        void BuildMenu()
        {
            // Windows garde au menu la taille de son premier affichage : sa police suit l'écran principal, celui de l'horloge.
            menuScale = Native.Scale(Screen.PrimaryScreen);
            var menu = new ContextMenuStrip { ShowImageMargin = false, Font = Native.Scaled(SystemFonts.MenuFont, menuScale) };
            void Add(string label, Action what, string keys = null) => menu.Items.Add(new ToolStripMenuItem(label, null, (_, __) => what()) { ShortcutKeyDisplayString = keys });
            Add(Words.Say("Ouvrir Maxxed", "Open Maxxed"), Reveal);
            menu.Items[0].Font = new Font(menu.Font, FontStyle.Bold);
            Add("Widget", Toggle, "Ctrl+Alt+T");
            Add(Words.Say("Analyse", "Analysis"), () => Press("analyse"));
            menu.Items.Add("-");
            Add(Words.Say("Réglages", "Settings"), () => Press("reglages"));
            Add(Words.Say("Vérifier les mises à jour", "Check for updates"), () => Ask("window.verifieMaj?.()"));
            Add(Words.Say("Maxxed sur GitHub", "Maxxed on GitHub"), () => External("https://github.com/KillermyB/maxxed"));
            menu.Items.Add("-");
            Add(Words.Say("Quitter Maxxed", "Quit Maxxed"), Quit);
            var old = tray.ContextMenuStrip;
            tray.ContextMenuStrip = menu;
            old?.Dispose();
        }
        void BuildTray()
        {
            tray.Text = "Maxxed";
            tray.Icon = Glyph();
            tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) Toggle(); };
            tray.MouseDown += (_, e) => { if (e.Button == MouseButtons.Right && menuScale != Native.Scale(Screen.PrimaryScreen)) BuildMenu(); };
            tray.BalloonTipClicked += (_, __) => Reveal();
            tray.Visible = true;
        }
        /// <summary>La langue a changé dans les réglages : le menu suit aussitôt, WebView2 à la prochaine ouverture.</summary>
        void Speak(bool english)
        {
            if (english == Words.English) return;
            Words.English = english;
            BuildMenu();
            Remember();
        }
        /// <summary>Le jeton rond du logo, réduit à cinq colonnes, clair ou foncé selon la barre des tâches.</summary>
        static Icon Glyph()
        {
            var n = Native.SmallIcon();
            var k = n / 16f;
            using (var image = new Bitmap(n, n))
            {
                using (var g = Graphics.FromImage(image))
                using (var round = new GraphicsPath())
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    round.AddEllipse(0, 0, n, n);
                    var ink = Theme.TaskbarDark ? Color.White : Color.Black;
                    using (var full = new SolidBrush(ink)) using (var pale = new SolidBrush(Color.FromArgb(80, ink)))
                    {
                        var heights = new[] { 3, 4, 3, 6, 5 };
                        for (var c = 0; c < 5; c++) for (var r = 0; r < 7; r++)
                        {
                            using (var cell = new Region(new RectangleF(c * 3.3f * k, n - (0.1f + r * 2.3f + 1.8f) * k, 2.8f * k, 1.8f * k))) { cell.Intersect(round); g.FillRegion(r < heights[c] ? full : pale, cell); }
                        }
                    }
                }
                var handle = image.GetHicon();
                try { using (var icon = Icon.FromHandle(handle)) return (Icon)icon.Clone(); } finally { Native.DestroyIcon(handle); }
            }
        }
        void Redraw() { var old = tray.Icon; tray.Icon = Glyph(); old?.Dispose(); }
        void Repaint(object s, UserPreferenceChangedEventArgs e) { if (e.Category == UserPreferenceCategory.General) Later(() => { Dress(); Redraw(); }); }

        // --- Écrans et veille ---

        bool dragged;
        void Rearranged(object s, EventArgs e) => Later(() => { Settle(); widget.Replace(); Redraw(); });
        /// <summary>Remet la fenêtre dans l'écran s'il a rétréci ou disparu. Jamais pendant que la personne la déplace.</summary>
        void Settle()
        {
            if (dragged || WindowState != FormWindowState.Normal) return;
            MinimumSize = Screens.Least(Bounds);
            var place = Screens.Fit(Bounds, 0);
            if (place != Bounds) Bounds = place;
        }
        /// <summary>Le PC sort de veille : l'heure a sauté, les chiffres et l'icône se remettent à jour sans attendre la minute.</summary>
        void Woke() { Refresh(null); TellVisible(); Rearranged(null, null); }

        /// <summary>La page choisit clair, sombre ou « comme Windows » ; la barre de titre et le widget suivent.</summary>
        void Dress()
        {
            var paper = Theme.Paper(Dark);
            var wanted = theme == "sombre" ? CoreWebView2PreferredColorScheme.Dark : theme == "auto" ? CoreWebView2PreferredColorScheme.Auto : CoreWebView2PreferredColorScheme.Light;
            foreach (var (form, view) in new[] { ((Form)this, web), (widget, widget.Web) })
            {
                (form.BackColor, view.DefaultBackgroundColor) = (form == widget ? Theme.Line(Dark) : paper, paper);
                Native.Dress(form.Handle, Dark, paper, form == widget ? form.BackColor : (Color?)null);
                if (view.CoreWebView2 != null && view.CoreWebView2.Profile.PreferredColorScheme != wanted) view.CoreWebView2.Profile.PreferredColorScheme = wanted;
            }
        }

        // --- Fichiers et questions ---

        CoreWebView2DownloadOperation saving;
        /// <summary>L'app a pu quitter pendant la question : sa page n'attend plus de réponse.</summary>
        void Finish(CoreWebView2Deferral wait) { try { wait.Complete(); } catch (Exception) when (gone) { } }
        /// <summary>Image ou vidéo à partager : l'emplacement est choisi par la personne.</summary>
        void Save(object s, CoreWebView2DownloadStartingEventArgs e)
        {
            e.Handled = true;
            var wait = e.GetDeferral();
            Later(() =>
            {
                try
                {
                    var name = Path.GetFileName(e.ResultFilePath);
                    var kind = Path.GetExtension(name).TrimStart('.');
                    using (var box = new SaveFileDialog { FileName = name, DefaultExt = kind, AddExtension = true, Filter = kind.ToUpper() + "|*." + kind })
                    {
                        // Le fichier à remplacer est peut-être ouvert ailleurs, ou protégé : la boîte revient, rien n'est perdu.
                        for (var free = false; !free;)
                        {
                            if (box.ShowDialog(this) != DialogResult.OK || leaving) { e.Cancel = true; return; }
                            try { File.Delete(box.FileName); free = true; }
                            catch (Exception x) when (x is IOException || x is UnauthorizedAccessException)
                            {
                                Notice.Ask(this, Words.Say("Ce fichier ne peut pas être remplacé", "This file can't be replaced"), Words.Say("Il est ouvert dans une autre app, ou protégé. Ferme-le, ou choisis un autre nom.", "It's open in another app, or protected. Close it, or pick another name."), Dark, "OK");
                                box.FileName = Path.GetFileName(box.FileName);
                            }
                        }
                        e.ResultFilePath = box.FileName;
                    }
                    saving = e.DownloadOperation;
                    saving.StateChanged += (_, __) =>
                    {
                        if (saving?.State == CoreWebView2DownloadState.Interrupted && saving.InterruptReason != CoreWebView2DownloadInterruptReason.UserCanceled)
                            Later(() => Notice.Ask(this, Words.Say("Le fichier n'a pas été enregistré", "The file wasn't saved"), Words.Say("Vérifie la place sur le disque et l'accès au dossier, puis réessaie.", "Check the disk space and access to the folder, then try again."), Dark, "OK"));
                    };
                }
                finally { Finish(wait); }
            });
        }
        void Confirm(object s, CoreWebView2ScriptDialogOpeningEventArgs e)
        {
            var wait = e.GetDeferral();
            var text = e.Message;
            Later(() => { try { if (Notice.Ask(this, text, "", Dark, "OK", Words.Say("Annuler", "Cancel")) == DialogResult.OK && !gone) e.Accept(); } finally { Finish(wait); } });
        }

        // --- L'icône dit la journée ---

        async Task<object> Fetch(string path) => Json.DeserializeObject(await http.GetStringAsync(new Uri(origin, path)));
        static double Number(object o, string key) => o is Dictionary<string, object> d && d.TryGetValue(key, out var v) && v != null ? Convert.ToDouble(v, CultureInfo.InvariantCulture) : 0;
        async void Refresh(object _)
        {
            if (origin == null || leaving) return;
            try
            {
                var day = DateTime.Now.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                var settings = (Dictionary<string, object>)await Fetch("/api/settings");
                Speak(settings.TryGetValue("language", out var spoken) && spoken as string == "en");
                var totals = ((Dictionary<string, object>)await Fetch("/api/overview?from=" + day + "&to=" + day))["totals"];
                var rate = Number(settings, "fxRate");
                var line = Words.Amount(Number(totals, "cost") * (rate > 0 ? rate : 1), settings["displayCurrency"] as string) + ", " + Words.Tokens(Number(totals, "tokens")) + " tokens";
                // Le quota le plus entamé : c'est lui qui bloque en premier.
                var now = (DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                var top = ((object[])await Fetch("/api/limits")).Where(l => Number(l, "resetsAt") == 0 || Number(l, "resetsAt") > now).OrderByDescending(l => Number(l, "used")).FirstOrDefault() as Dictionary<string, object>;
                if (top != null) line += "\nQuota " + (top["provider"] as string == "anthropic" ? "Claude" : top["provider"] as string == "openai" ? "ChatGPT" : "Gemini") + Words.Say(" à ", " at ") + Math.Round(Number(top, "used")) + Words.Say(" %", "%");
                line = Words.Say("Aujourd'hui : ", "Today: ") + line;
                tray.Text = line.Length > 63 ? line.Substring(0, 63) : line;
                await Warn();
            }
            catch (Exception e) when (e is HttpRequestException || e is TaskCanceledException || e is KeyNotFoundException) { /* le service redémarre : la minute suivante le dira */ }
        }

        /// <summary>Une alerte de quota. Le service dit quoi annoncer, une fois par seuil et par semaine ; une à la fois, car Windows remplace la précédente.</summary>
        async Task Warn()
        {
            if (!(((object[])await Fetch("/api/alertes")).FirstOrDefault() is Dictionary<string, object> alert)) return;
            var id = (string)alert["id"];
            if (warned.Add(id)) tray.ShowBalloonTip(10_000, (string)alert["title"], (string)alert["text"], ToolTipIcon.None);
            using (var body = new StringContent(Json.Serialize(new { id }), Encoding.UTF8, "application/json")) (await http.PostAsync(new Uri(origin, "/api/alertes"), body)).Dispose();
        }

        // --- Fermer, quitter, tomber en panne ---

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!leaving && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                Remember();
                Hide();
                TellVisible();
                if (!told) { told = true; Remember(); tray.ShowBalloonTip(6000, Words.Say("Maxxed reste ouvert ici", "Maxxed stays open here"), Words.Say("Clic pour le widget, clic droit pour quitter.", "Click for the widget, right-click to quit."), ToolTipIcon.None); }
                return;
            }
            base.OnFormClosing(e);
            if (e.CloseReason != CloseReason.WindowsShutDown) Quit(); // Windows demande seulement : une autre app peut encore tout annuler, WndProc attend la réponse
        }
        public void Quit()
        {
            if (gone) return;
            leaving = gone = true;
            Remember();
            tray.Visible = false;
            SystemEvents.UserPreferenceChanged -= Repaint;
            SystemEvents.DisplaySettingsChanged -= Rearranged;
            Native.UnregisterHotKey(Handle, 1);
            Hide(); widget.Hide(); // d'abord : le moteur prend jusqu'à une seconde et demie s'il contrôle ou copie une grosse base
            try { engine.Stop(); web.Dispose(); widget.Web.Dispose(); } finally { Application.Exit(); } // quoi qu'il arrive : Quit ne passe qu'une fois
        }
        /// <summary>La cause ne sort que par le bouton, pour un rapport de problème.</summary>
        void Fail(string cause)
        {
            if (failed || leaving) return;
            failed = true;
            // Le moteur a parfois déjà la bonne phrase : « Maxxed n’a pas le droit d’écrire… »
            var known = Regex.Match(engine.Trace, @"(?<=Error: )Maxxed [^\r\n]+").Value;
            var advice = (origin == null ? Words.Say("Relance l'installation de Maxxed.", "Run the Maxxed installer again.") : Words.Say("Rouvre l'app.", "Reopen the app.")) + Words.Say(" Si ça recommence, copie le détail et ouvre un ticket sur GitHub. Tes données restent en place.", " If it happens again, copy the details and open an issue on GitHub. Your data stays in place.");
            var answer = Notice.Ask(Visible ? this : null, origin == null ? Words.Say("Maxxed n'a pas pu démarrer", "Maxxed couldn't start") : Words.Say("Maxxed s'est arrêté", "Maxxed stopped"), known != "" ? known : advice, Dark, Words.Say("Quitter", "Quit"), Words.Say("Copier le détail et quitter", "Copy the details and quit"), Words.Say("Fermer", "Close"));
            if (answer == DialogResult.Yes) Copy("Maxxed " + Program.Version + " (Windows " + Environment.OSVersion.Version + ")\r\n" + cause + "\r\n" + engine.Trace);
            Quit();
        }

        // La place de la fenêtre, le thème, le mot déjà dit et la langue, d'une ouverture à l'autre.
        void Recall()
        {
            try
            {
                var m = File.ReadAllLines(Memory);
                Words.English = m.Length > 3 && m[3] == "en";
                var n = m[0].Split(' ').Select(int.Parse).ToArray();
                var r = new Rectangle(n[0], n[1], n[2], n[3]);
                Bounds = Screens.Fit(r, n.Length > 5 ? n[5] / 96.0 : 0);
                if (n[4] == 1) WindowState = FormWindowState.Maximized;
                (theme, told) = (m[1], m[2] == "dit");
            }
            catch (Exception e) when (e is IOException || e is IndexOutOfRangeException || e is FormatException || e is OverflowException || e is UnauthorizedAccessException) { /* première ouverture */ }
        }
        void Remember()
        {
            var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            try { File.WriteAllLines(Memory, new[] { r.X + " " + r.Y + " " + r.Width + " " + r.Height + " " + (Wide ? 1 : 0) + " " + Math.Round(Native.Scale(Screen.FromRectangle(r)) * 96), theme, told ? "dit" : "", Words.Say("fr", "en") }); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { /* la fenêtre reprendra sa place d'origine */ }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x0312) Toggle(); // WM_HOTKEY
            else if (m.Msg == 0x0218 && (int)m.WParam == 0x12) Later(Woke); // WM_POWERBROADCAST, PBT_APMRESUMEAUTOMATIC
            else if (m.Msg == 0x0231 || m.Msg == 0x0232) dragged = m.Msg == 0x0231; // WM_ENTERSIZEMOVE, WM_EXITSIZEMOVE
            else if (m.Msg == 0x0011) { leaving = true; Remember(); } // WM_QUERYENDSESSION : le service peut s'arrêter avant l'app, ce n'est pas une panne
            else if (m.Msg == 0x0016) // WM_ENDSESSION
            {
                if (m.WParam != IntPtr.Zero) { Quit(); return; }
                leaving = gone;
                Refresh(null);
            }
            base.WndProc(ref m);
        }
    }

    static class Words
    {
        static readonly CultureInfo French = CultureInfo.GetCultureInfo("fr-FR"), American = CultureInfo.GetCultureInfo("en-US");
        static CultureInfo Culture => English ? American : French;
        /// <summary>La langue choisie dans la page. Gardée d'une ouverture à l'autre : le menu et les pannes parlent avant que le service réponde.</summary>
        public static bool English;
        public static string Say(string french, string english) => English ? english : french;
        /// <summary>Un montant écrit comme dans la page : 4,59 $, 1 503 $, 25,4 M CHF ; en anglais $4.59, $1,503, CHF 25.4M.</summary>
        public static string Amount(double value, string currency)
        {
            var (div, unit) = value >= 999.5e6 ? (1e9, Say(" Md", "B")) : value >= 1e7 ? (1e6, Say(" M", "M")) : (1.0, "");
            var v = value / div;
            var text = v.ToString(v == 0 || v >= 100 ? "N0" : div == 1 ? "N2" : "0.#", Culture) + unit;
            var sign = currency == "EUR" ? "€" : currency == "USD" || currency == null ? "$" : null;
            return English ? (sign ?? currency + " ") + text : text + " " + (sign ?? currency);
        }
        public static string Tokens(double value)
        {
            var (div, unit) = value >= 999.5e6 ? (1e9, Say(" Md", "B")) : value >= 999.5e3 ? (1e6, Say(" M", "M")) : value >= 999.5 ? (1e3, Say(" k", "K")) : (1.0, "");
            return (value / div).ToString(value / div >= 100 ? "0" : "0.#", Culture) + unit;
        }
    }

    static class Native
    {
        [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr window, int id);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int process);
        [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr icon);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point point, uint flags);
        [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int kind, out uint x, out uint y);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int name, ref int value, int size);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr security, string name);
        [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, IntPtr info, uint size);
        [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

        [DllImport("user32.dll")] static extern int GetSystemMetricsForDpi(int name, uint dpi);
        [DllImport("user32.dll")] public static extern IntPtr RegisterSuspendResumeNotification(IntPtr window, int kind);

        /// <summary>Échelle d'un écran en ce moment : 1,5 pour 150 %.</summary>
        public static double Scale(Screen screen) =>
            GetDpiForMonitor(MonitorFromPoint(new Point(screen.Bounds.Left + 1, screen.Bounds.Top + 1), 2), 0, out var x, out _) == 0 ? x / 96.0 : 1;
        /// <summary>Une police de Windows, à l'échelle d'un écran.</summary>
        public static Font Scaled(Font font, double scale) => new Font(font.FontFamily, (float)(font.SizeInPoints * 96 / 72 * scale), GraphicsUnit.Pixel);
        /// <summary>Côté d'une icône près de l'horloge, à l'échelle de l'écran principal.</summary>
        public static int SmallIcon() => GetSystemMetricsForDpi(49, (uint)Math.Round(Scale(Screen.PrimaryScreen) * 96));

        /// <summary>Barre de titre claire ou sombre, de la couleur de la page, et coins ronds pour le widget. Un Windows plus ancien ignore ce qu'il ne connaît pas.</summary>
        public static void Dress(IntPtr window, bool dark, Color paper, Color? line)
        {
            int on = dark ? 1 : 0, color = paper.R | paper.G << 8 | paper.B << 16, corner = 2;
            DwmSetWindowAttribute(window, 20, ref on, 4);
            DwmSetWindowAttribute(window, 35, ref color, 4);
            if (!(line is Color l)) return;
            int edge = l.R | l.G << 8 | l.B << 16;
            DwmSetWindowAttribute(window, 33, ref corner, 4);
            DwmSetWindowAttribute(window, 34, ref edge, 4);
        }

        /// <summary>Un groupe de programmes que Windows arrête quand l'app disparaît, quelle qu'en soit la raison.</summary>
        public static IntPtr KillWithMe(IntPtr process)
        {
            var job = CreateJobObject(IntPtr.Zero, null);
            const int size = 144; // JOBOBJECT_EXTENDED_LIMIT_INFORMATION en 64 bits
            var info = Marshal.AllocHGlobal(size);
            try
            {
                for (var i = 0; i < size; i += 4) Marshal.WriteInt32(info, i, 0);
                Marshal.WriteInt32(info, 16, 0x2000); // LimitFlags : JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                SetInformationJobObject(job, 9, info, size);
            }
            finally { Marshal.FreeHGlobal(info); }
            AssignProcessToJobObject(job, process);
            return job;
        }
    }
}
