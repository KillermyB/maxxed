// Les mains et les yeux de l'essai Windows : souris, clavier, fenêtres, captures. Une commande par lancement.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Forms;

static class Essai
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, int d, IntPtr e);
    [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, IntPtr e);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr p);
    delegate bool Each(IntPtr w, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder t, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder t, int n);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Rect r);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr w, out Rect r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr w, ref Point p);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr w, IntPtr a, int x, int y, int cx, int cy, uint f);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr w);
    struct Rect { public int L, T, R, B; }

    static void Glide(int x, int y)
    {
        var from = Cursor.Position;
        for (var i = 1; i <= 12; i++) { SetCursorPos(from.X + (x - from.X) * i / 12, from.Y + (y - from.Y) * i / 12); Thread.Sleep(12); }
        Thread.Sleep(60);
    }

    [STAThread]
    static int Main(string[] a)
    {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Console.OutputEncoding = new UTF8Encoding(false);
        switch (a[0])
        {
            case "clic": case "droit":
                Glide(int.Parse(a[1]), int.Parse(a[2]));
                mouse_event(a[0] == "clic" ? 2u : 8u, 0, 0, 0, IntPtr.Zero); Thread.Sleep(50); mouse_event(a[0] == "clic" ? 4u : 16u, 0, 0, 0, IntPtr.Zero);
                return 0;
            case "survol": Glide(int.Parse(a[1]), int.Parse(a[2])); return 0;
            case "molette": mouse_event(0x800, 0, 0, int.Parse(a[1]), IntPtr.Zero); return 0;
            case "touches": // touches ctrl alt t
                var keys = a.Skip(1).Select(k => (byte)(k == "ctrl" ? 0x11 : k == "alt" ? 0x12 : k == "maj" ? 0x10 : k == "echap" ? 0x1b : k == "entree" ? 0x0d : k == "virgule" ? 0xbc : char.ToUpper(k[0]))).ToArray();
                foreach (var k in keys) { keybd_event(k, 0, 0, IntPtr.Zero); Thread.Sleep(30); }
                foreach (var k in keys.Reverse()) { keybd_event(k, 0, 2, IntPtr.Zero); Thread.Sleep(30); }
                return 0;
            case "texte": SendKeys.SendWait(Regex.Replace(a[1], @"[+^%~(){}\[\]]", "{$0}")); return 0;
            case "capture":
                var all = SystemInformation.VirtualScreen;
                using (var b = new Bitmap(all.Width, all.Height)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(all.Location, Point.Empty, all.Size); b.Save(a[1], ImageFormat.Png); }
                return 0;
            case "place": // place <fenêtre> x y largeur hauteur
                SetWindowPos(new IntPtr(long.Parse(a[1])), IntPtr.Zero, int.Parse(a[2]), int.Parse(a[3]), int.Parse(a[4]), int.Parse(a[5]), 0x14); return 0;
            case "fenetres": // celles des processus nommés, ou toutes
                var front = GetForegroundWindow();
                var rows = new List<string>();
                EnumWindows((w, _) =>
                {
                    if (!IsWindowVisible(w)) return true;
                    uint pid; GetWindowThreadProcessId(w, out pid);
                    string name; try { name = Process.GetProcessById((int)pid).ProcessName; } catch { return true; }
                    if (a.Length > 1 && name != a[1]) return true;
                    var t = new StringBuilder(300); GetWindowText(w, t, 300); var c = new StringBuilder(300); GetClassName(w, c, 300);
                    Rect r, k; GetWindowRect(w, out r); GetClientRect(w, out k); var o = new Point(); ClientToScreen(w, ref o);
                    if (r.R - r.L < 2) return true;
                    rows.Add(string.Join("\t", w.ToInt64(), pid, name, c, t, r.L, r.T, r.R - r.L, r.B - r.T, o.X, o.Y, k.R, k.B, w == front ? "devant" : "", IsIconic(w) ? "reduite" : "", GetDpiForWindow(w)));
                    return true;
                }, IntPtr.Zero);
                Console.WriteLine(string.Join("\n", rows));
                return 0;
            case "cherche": // un élément d'accessibilité de tout l'écran, par motif : nom, type, rectangle
                var motif = new Regex(a[1]);
                var roots = AutomationElement.RootElement.FindAll(TreeScope.Children, Condition.TrueCondition).Cast<AutomationElement>().Where(e => a.Length < 3 || Regex.IsMatch(e.Current.ClassName, a[2])).ToList();
                // Windows 11 ne range pas toujours ses icônes cachées parmi les fenêtres du bureau
                var island = a.Length < 3 ? IntPtr.Zero : FindWindow("TopLevelWindowForOverflowXamlIsland", null);
                if (island != IntPtr.Zero && !roots.Any(e => e.Current.NativeWindowHandle == island.ToInt32())) roots.Add(AutomationElement.FromHandle(island));
                var n = 0;
                foreach (var root in roots)
                {
                    AutomationElementCollection found; try { found = root.FindAll(TreeScope.Subtree, a.Length < 3 ? new OrCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text)) : Condition.TrueCondition); } catch { continue; }
                    foreach (AutomationElement e in found)
                    {
                        try { if (!motif.IsMatch(e.Current.Name)) continue; var r = e.Current.BoundingRectangle; if (r.IsEmpty) continue; Console.WriteLine(string.Join("\t", e.Current.Name.Replace("\n", " | "), e.Current.ControlType.ProgrammaticName, (int)r.X, (int)r.Y, (int)r.Width, (int)r.Height, e.Current.IsOffscreen)); n++; } catch { }
                    }
                }
                return n > 0 ? 0 : 1;
        }
        return 2;
    }
}
