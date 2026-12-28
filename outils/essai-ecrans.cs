// Les écrans de la machine d'essai : liste, taille, place et échelle d'affichage, changées sans fermer la session.
//   ecrans.exe liste | taille <écran> l h | place <écran> x y | echelle <écran> <pour cent>
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;

static class Ecrans
{
    static readonly int[] Steps = { 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500 };
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Mode
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name; public short Spec, Driver, Size, Extra; public int Fields, X, Y, Turn, Fixed; public short Color, Duplex, YRes, TT, Collate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Form; public short LogPixels; public int Bits, W, H, Flags, Hz, a, b, c, d, e, f, g, h;
    }
    [StructLayout(LayoutKind.Sequential)] struct Head { public int Type, Size, Low, High, Id; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Named { public Head H; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Gdi; }
    [StructLayout(LayoutKind.Sequential)] struct Scale { public Head H; public int Min, Now, Max; }
    [StructLayout(LayoutKind.Sequential)] struct SetScale { public Head H; public int To; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string n, int i, ref Mode m);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string n, ref Mode m, IntPtr w, int f, IntPtr p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string n, IntPtr m, IntPtr w, int f, IntPtr p);
    [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(int f, out int p, out int m);
    [DllImport("user32.dll")] static extern int QueryDisplayConfig(int f, ref int p, byte[] paths, ref int m, byte[] modes, IntPtr t);
    [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref Named n);
    [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref Scale s);
    [DllImport("user32.dll")] static extern int DisplayConfigSetDeviceInfo(ref SetScale s);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);

    static Dictionary<string, Head> Sources()
    {
        int p, m; GetDisplayConfigBufferSizes(2, out p, out m);
        var paths = new byte[p * 72]; var modes = new byte[m * 64];
        var bad = QueryDisplayConfig(2, ref p, paths, ref m, modes, IntPtr.Zero);
        if (bad != 0) Console.WriteLine("QueryDisplayConfig " + bad);
        var all = new Dictionary<string, Head>();
        for (var i = 0; i < p; i++)
        {
            var h = new Head { Low = BitConverter.ToInt32(paths, i * 72), High = BitConverter.ToInt32(paths, i * 72 + 4), Id = BitConverter.ToInt32(paths, i * 72 + 8) };
            var n = new Named { H = h }; n.H.Type = 1; n.H.Size = Marshal.SizeOf(typeof(Named));
            if (DisplayConfigGetDeviceInfo(ref n) == 0) all[n.Gdi] = h;
        }
        return all;
    }
    static Scale Read(Head h) { var s = new Scale { H = h }; s.H.Type = -3; s.H.Size = Marshal.SizeOf(typeof(Scale)); var r = DisplayConfigGetDeviceInfo(ref s); if (r != 0) Console.WriteLine("lecture de l'échelle " + r); return s; }
    static Mode Current(string n) { var m = new Mode(); m.Size = (short)Marshal.SizeOf(typeof(Mode)); EnumDisplaySettings(n, -1, ref m); return m; }
    static int Apply(string n, Mode m) { var a = ChangeDisplaySettingsEx(n, ref m, IntPtr.Zero, 0x10000001, IntPtr.Zero); var b = ChangeDisplaySettingsEx(null, IntPtr.Zero, IntPtr.Zero, 0, IntPtr.Zero); Console.WriteLine(n + " : " + a + ", " + b); return a; }

    static int Main(string[] a)
    {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        var all = Sources();
        if (a[0] == "liste")
        {
            foreach (var s in all)
            {
                var m = Current(s.Key); var k = Read(s.Value); var top = Math.Min(-k.Min + k.Max, Steps.Length - 1);
                Console.WriteLine(string.Join("\t", s.Key, m.X, m.Y, m.W, m.H, Steps[Math.Max(0, Math.Min(-k.Min + k.Now, Steps.Length - 1))], Steps[Math.Max(0, top)]));
            }
            return 0;
        }
        var name = a[1].StartsWith("\\") ? a[1] : @"\\.\DISPLAY" + a[1];
        var mode = Current(name);
        switch (a[0])
        {
            case "taille": mode.W = int.Parse(a[2]); mode.H = int.Parse(a[3]); mode.Fields = 0x180000; return Apply(name, mode);
            case "place": mode.X = int.Parse(a[2]); mode.Y = int.Parse(a[3]); mode.Fields = 0x20; return Apply(name, mode);
            case "echelle":
                var now = Read(all[name]); var want = Array.IndexOf(Steps, int.Parse(a[2]));
                var set = new SetScale { H = all[name], To = want + now.Min }; set.H.Type = -4; set.H.Size = Marshal.SizeOf(typeof(SetScale));
                var r = DisplayConfigSetDeviceInfo(ref set); Console.WriteLine(name + " à " + a[2] + " % : " + r); return r;
        }
        return 2;
    }
}
