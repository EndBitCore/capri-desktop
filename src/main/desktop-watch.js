'use strict';
const { spawn } = require('node:child_process');

const WATCH = `if (-not ('CapriDrag' -as [type])) { Add-Type -ReferencedAssemblies UIAutomationClient,UIAutomationTypes,WindowsBase -TypeDefinition @'
using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Windows.Automation;
public static class CapriDrag {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X; public int Y; }
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder name, int capacity);
  [DllImport("user32.dll")] static extern uint GetDoubleClickTime();
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
  static string ClassName(IntPtr h) {
    var name = new StringBuilder(128);
    GetClassName(h, name, name.Capacity);
    return name.ToString();
  }
  static bool IsDesktopBackground(P p) {
    var view = WindowFromPoint(p);
    if (ClassName(view) != "SysListView32") return false;
    if (ClassName(GetAncestor(view, 1)) != "SHELLDLL_DefView") return false;
    var root = ClassName(GetAncestor(view, 2));
    if (root != "Progman" && root != "WorkerW") return false;
    try {
      var hit = AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y));
      var control = hit.Current.ControlType;
      return control == ControlType.List || control == ControlType.Pane;
    } catch { return false; }
  }
  static bool IsFile(P p) {
    try {
      var item = AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y));
      for (var e = item; e != null; e = TreeWalker.ControlViewWalker.GetParent(e)) {
        var type = e.Current.ControlType;
        if (type != ControlType.ListItem && type != ControlType.DataItem) continue;
        if (String.IsNullOrWhiteSpace(e.Current.Name)) return false;
        return Process.GetProcessById(e.Current.ProcessId).ProcessName.Equals("explorer", StringComparison.OrdinalIgnoreCase);
      }
    } catch { }
    return false;
  }
  public static void Run() {
    bool down = false, armed = false, file = false, tabDown = false; int sx = 0, sy = 0;
    bool desktopClick = false;
    int clickX = 0, clickY = 0;
    int toleranceX = Math.Max(2, GetSystemMetrics(36) / 2);
    int toleranceY = Math.Max(2, GetSystemMetrics(37) / 2);
    var clock = Stopwatch.StartNew();
    long lastDesktopClick = -GetDoubleClickTime() - 1L;
    long pressedAt = 0;
    while (true) {
      bool lb = (GetAsyncKeyState(1) & 0x8000) != 0, ct = (GetAsyncKeyState(0x11) & 0x8000) != 0, sp = (GetAsyncKeyState(0x20) & 0x8000) != 0;
      bool tab = (GetAsyncKeyState(0x09) & 0x8000) != 0, shift = (GetAsyncKeyState(0x10) & 0x8000) != 0;
      P p; GetCursorPos(out p);
      if (lb && !down) {
        down = true; armed = false; file = IsFile(p); sx = p.X; sy = p.Y;
        desktopClick = !file && !ct && !shift && GetAsyncKeyState(0x12) >= 0 && IsDesktopBackground(p);
        pressedAt = clock.ElapsedMilliseconds;
        if (!desktopClick) lastDesktopClick = -GetDoubleClickTime() - 1L;
        Console.Out.WriteLine("click " + p.X + " " + p.Y); Console.Out.Flush();
      }
      else if (lb && down && file && !armed && (ct || sp) && Math.Abs(p.X - sx) + Math.Abs(p.Y - sy) > 14) { armed = true; Console.Out.WriteLine("drag " + p.X + " " + p.Y + " " + (sp ? "space" : "ctrl")); Console.Out.Flush(); }
      else if (!lb && down) {
        down = false;
        if (armed) { Console.Out.WriteLine("up " + p.X + " " + p.Y); Console.Out.Flush(); }
        armed = false;
        var maxTime = GetDoubleClickTime();
        if (desktopClick && Math.Abs(p.X - sx) <= toleranceX && Math.Abs(p.Y - sy) <= toleranceY && clock.ElapsedMilliseconds - pressedAt <= maxTime) {
          if (pressedAt - lastDesktopClick <= maxTime && Math.Abs(sx - clickX) <= toleranceX && Math.Abs(sy - clickY) <= toleranceY) {
            Console.Out.WriteLine("desktop " + p.X + " " + p.Y); Console.Out.Flush();
            lastDesktopClick = -maxTime - 1L;
          } else {
            lastDesktopClick = pressedAt; clickX = sx; clickY = sy;
          }
        } else lastDesktopClick = -maxTime - 1L;
        desktopClick = false;
      }
      else if (desktopClick && (Math.Abs(p.X - sx) > toleranceX || Math.Abs(p.Y - sy) > toleranceY)) desktopClick = false;
      if (armed && tab && !tabDown) { Console.Out.WriteLine(shift ? "page 0 0" : "flip 0 0"); Console.Out.Flush(); }
      tabDown = tab;
      Thread.Sleep(down ? 16 : 40);
    }
  }
}
'@
}
[CapriDrag]::Run()`;

function watchDrags({ onDrag, onUp, onFlip = () => {}, onPage = () => {}, onClick = () => {}, onDesktopDoubleClick = () => {} }) {
  if (process.platform !== 'win32') return { stop() {} };
  let child = null;
  let stopped = false;
  let restarts = 0;
  const start = () => {
    child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(WATCH, 'utf16le').toString('base64')], { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let at;
      while ((at = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, at).trim();
        buf = buf.slice(at + 1);
        const m = /^(drag|up|flip|page|click|desktop)\s+(-?\d+)\s+(-?\d+)(?:\s+(space|ctrl))?$/.exec(line);
        if (!m) continue;
        const pt = { x: Number(m[2]), y: Number(m[3]) };
        if (m[1] === 'click') onClick(pt);
        else if (m[1] === 'desktop') onDesktopDoubleClick(pt);
        else if (m[1] === 'drag') onDrag(pt, m[4]);
        else if (m[1] === 'flip') onFlip();
        else if (m[1] === 'page') onPage();
        else onUp(pt);
      }
    });
    child.on('exit', () => { if (!stopped && restarts++ < 5) setTimeout(start, 2000); });
  };
  start();
  return { stop() { stopped = true; try { child?.kill(); } catch { /* gone */ } } };
}

module.exports = { watchDrags };
