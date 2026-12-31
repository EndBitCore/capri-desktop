'use strict';
const { spawn } = require('node:child_process');

const WATCH = `if (-not ('CapriDrag' -as [type])) { Add-Type -ReferencedAssemblies UIAutomationClient,UIAutomationTypes,WindowsBase -TypeDefinition @'
using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Windows.Automation;
public static class CapriDrag {
  enum GetAncestorFlags : uint { Root = 2 }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X; public int Y; }
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint processId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder name, int capacity);
  [DllImport("user32.dll")] static extern uint GetDoubleClickTime();
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct MonitorInfo { public int Size; public Rect Bounds, Work; public int Flags; }
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int index);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect rect);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
  static bool RustyDesktop(IntPtr h) {
    if ((GetWindowLong(h, -20) & 0x88) != 0x80) return false;
    Rect r;
    var m = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
    if (!GetWindowRect(h, out r) || !GetMonitorInfo(MonitorFromWindow(h, 0), ref m)) return false;
    if (Math.Abs(r.Left-m.Bounds.Left)>2 || Math.Abs(r.Top-m.Bounds.Top)>2 ||
        Math.Abs(r.Right-m.Bounds.Right)>2 || Math.Abs(r.Bottom-m.Bounds.Bottom)>2) return false;
    uint pid;
    if (GetWindowThreadProcessId(h, out pid)==0) return false;
    try { using (var process=Process.GetProcessById((int)pid))
      return process.ProcessName.Equals("rustyfiles", StringComparison.OrdinalIgnoreCase);
    } catch { return false; }
  }
  static string ClassName(IntPtr h) {
    var name = new StringBuilder(128);
    GetClassName(h, name, name.Capacity);
    return name.ToString();
  }
  static bool IsDesktopBackground(P p) {
    var view = WindowFromPoint(p);
    var handle = GetAncestor(view, 2);
    var root = ClassName(handle);
    if (root == "GPUI::Window" && RustyDesktop(handle)) {
      try {
        var hit = AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y));
        var type = hit.Current.ControlType;
        return type == ControlType.Window || type == ControlType.Pane || type == ControlType.List || type == ControlType.Group;
      } catch { return false; }
    }
    if (root != "Progman" && root != "WorkerW") return false;
    var child = ClassName(view);
    if (child == "Progman" || child == "WorkerW" || child == "SHELLDLL_DefView") return true;
    if (child != "SysListView32" || ClassName(GetAncestor(view, 1)) != "SHELLDLL_DefView") return false;
    try {
      var hit = AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y));
      var control = hit.Current.ControlType;
      return control == ControlType.List || control == ControlType.Pane;
    } catch { return false; }
  }
  static bool IsFile(P p) {
    try {
      var root = GetAncestor(WindowFromPoint(p), (uint)GetAncestorFlags.Root);
      uint processId;
      if (root == IntPtr.Zero || GetWindowThreadProcessId(root, out processId) == 0 || processId == 0) return false;
      using (var process = Process.GetProcessById((int)processId))
        if (!process.ProcessName.Equals("explorer", StringComparison.OrdinalIgnoreCase) &&
            !process.ProcessName.Equals("rustyfiles", StringComparison.OrdinalIgnoreCase)) return false;
      var item = AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y));
      for (var e = item; e != null; e = TreeWalker.ControlViewWalker.GetParent(e)) {
        var type = e.Current.ControlType;
        if (type != ControlType.ListItem && type != ControlType.DataItem) continue;
        if (String.IsNullOrWhiteSpace(e.Current.Name)) return false;
        return e.Current.ProcessId == processId;
      }
    } catch { }
    return false;
  }
  public static void Run() {
    bool down = false, armed = false, file = false, fileChecked = false, tabDown = false; int sx = 0, sy = 0;
    int[] mouseKeys = new int[] { 1, 2, 4, 5, 6 };
    string[] mouseNames = new string[] { "MouseLeft", "MouseRight", "MouseMiddle", "Mouse4", "Mouse5" };
    bool[] mouseWasDown = new bool[5];
    bool desktopDown = false, desktopClick = false, desktopDouble = false; int desktopX = 0, desktopY = 0; long desktopPressedAt = 0;
    int clickX = 0, clickY = 0;
    int lastSelectionX = 0, lastSelectionY = 0; long lastSelectionClick = -GetDoubleClickTime() - 1L;
    bool spaceDown = false;
    bool selectionDouble = false, selectionShift = false, selectionKeysDown = false;
    int toleranceX = Math.Max(2, GetSystemMetrics(36) / 2);
    int toleranceY = Math.Max(2, GetSystemMetrics(37) / 2);
    var clock = Stopwatch.StartNew();
    long lastDesktopClick = -GetDoubleClickTime() - 1L;
    while (true) {
      short left = GetAsyncKeyState(1);
      bool lb = (left & 0x8000) != 0, ct = (GetAsyncKeyState(0x11) & 0x8000) != 0, sp = (GetAsyncKeyState(0x20) & 0x8000) != 0;
      bool tab = (GetAsyncKeyState(0x09) & 0x8000) != 0, shift = (GetAsyncKeyState(0x10) & 0x8000) != 0;
      if (spaceDown && !sp && !ct && !shift && GetAsyncKeyState(0x12) >= 0 && !lb) {
        Console.Out.WriteLine("word-boundary"); Console.Out.Flush();
      }
      spaceDown = sp;
      P p; GetCursorPos(out p);
      for (int i = 0; i < mouseKeys.Length; i++) {
        short state = i == 0 ? left : GetAsyncKeyState(mouseKeys[i]);
        bool held = (state & 0x8000) != 0;
        if (held && !mouseWasDown[i] || (state & 0x0001) != 0) {
          var modifiers = new StringBuilder();
          if (ct) modifiers.Append("Control+");
          if (GetAsyncKeyState(0x12) < 0) modifiers.Append("Alt+");
          if (shift) modifiers.Append("Shift+");
          if ((GetAsyncKeyState(0x5B) & 0x8000) != 0 || (GetAsyncKeyState(0x5C) & 0x8000) != 0) modifiers.Append("Super+");
          Console.Out.WriteLine("mouse " + mouseNames[i] + " " + (modifiers.Length > 0 ? modifiers.ToString(0, modifiers.Length - 1) : "-")); Console.Out.Flush();
          if (i == 0 && !held && !down) {
            Console.Out.WriteLine("click " + p.X + " " + p.Y); Console.Out.Flush();
          } else if (i == 1 || i == 2) {
            Console.Out.WriteLine("effect " + p.X + " " + p.Y); Console.Out.Flush();
          }
        }
        mouseWasDown[i] = held;
      }
      if (lb && !down) {
        down = true; armed = false; file = false; fileChecked = false; sx = p.X; sy = p.Y;
        selectionShift = shift;
        selectionDouble = clock.ElapsedMilliseconds - lastSelectionClick <= GetDoubleClickTime()
          && Math.Abs(p.X - lastSelectionX) <= toleranceX && Math.Abs(p.Y - lastSelectionY) <= toleranceY;
        Console.Out.WriteLine("click " + p.X + " " + p.Y); Console.Out.Flush();
      }
      else if (lb && down && !armed && (ct || sp) && Math.Abs(p.X - sx) + Math.Abs(p.Y - sy) > 14) {
        if (!fileChecked) { fileChecked = true; file = IsFile(new P { X = sx, Y = sy }); }
        if (file) { armed = true; Console.Out.WriteLine("drag " + p.X + " " + p.Y + " " + (sp ? "space" : "ctrl")); Console.Out.Flush(); }
      }
      else if (!lb && down) {
        down = false;
        if (armed) { Console.Out.WriteLine("up " + p.X + " " + p.Y); Console.Out.Flush(); }
        else if (selectionDouble || selectionShift || shift || Math.Abs(p.X - sx) + Math.Abs(p.Y - sy) > 5) {
          Console.Out.WriteLine("select " + p.X + " " + p.Y + " " + sx + " " + sy); Console.Out.Flush();
        }
        if (Math.Abs(p.X - sx) <= toleranceX && Math.Abs(p.Y - sy) <= toleranceY) {
          lastSelectionClick = clock.ElapsedMilliseconds; lastSelectionX = p.X; lastSelectionY = p.Y;
        } else lastSelectionClick = -GetDoubleClickTime() - 1L;
        armed = false; fileChecked = false; file = false;
      }
      if (lb && !desktopDown) {
        desktopDown = true; desktopX = p.X; desktopY = p.Y; desktopPressedAt = clock.ElapsedMilliseconds;
        desktopClick = !ct && !shift && GetAsyncKeyState(0x12) >= 0 && IsDesktopBackground(p);
        desktopDouble = desktopClick
          && desktopPressedAt - lastDesktopClick <= GetDoubleClickTime()
          && Math.Abs(desktopX - clickX) <= toleranceX && Math.Abs(desktopY - clickY) <= toleranceY;
      } else if (!lb && desktopDown) {
        desktopDown = false;
        var maxTime = GetDoubleClickTime();
        if (desktopClick && Math.Abs(p.X - desktopX) <= toleranceX && Math.Abs(p.Y - desktopY) <= toleranceY && clock.ElapsedMilliseconds - desktopPressedAt <= maxTime) {
          if (desktopDouble) {
            Console.Out.WriteLine("desktop " + p.X + " " + p.Y); Console.Out.Flush();
            lastDesktopClick = -maxTime - 1L;
          } else { lastDesktopClick = desktopPressedAt; clickX = desktopX; clickY = desktopY; }
        } else lastDesktopClick = -maxTime - 1L;
        desktopClick = false; desktopDouble = false;
      }
      if (armed && tab && !tabDown) { Console.Out.WriteLine(shift ? "page 0 0" : "flip 0 0"); Console.Out.Flush(); }
      tabDown = tab;
      bool selectionKey = (ct && GetAsyncKeyState(0x41) < 0) || (shift && (GetAsyncKeyState(0x25) < 0 || GetAsyncKeyState(0x26) < 0 || GetAsyncKeyState(0x27) < 0 || GetAsyncKeyState(0x28) < 0 || GetAsyncKeyState(0x23) < 0 || GetAsyncKeyState(0x24) < 0 || GetAsyncKeyState(0x21) < 0 || GetAsyncKeyState(0x22) < 0));
      if (!selectionKey && selectionKeysDown) { Console.Out.WriteLine("select " + p.X + " " + p.Y); Console.Out.Flush(); }
      selectionKeysDown = selectionKey;
      Thread.Sleep(down || desktopDown || clock.ElapsedMilliseconds - lastDesktopClick <= GetDoubleClickTime() ? 10 : 24);
    }
  }
}
'@
}
[CapriDrag]::Run()`;

function watchDrags({ onDrag, onUp, onFlip = () => {}, onPage = () => {}, onClick = () => {}, onClickEffect = () => {}, onDesktopDoubleClick = () => {}, onMouseBinding = () => {}, onWordBoundary = () => {}, onSelection = () => {} }) {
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
        if (line === "word-boundary") { onWordBoundary(); continue; }
        const mouse = /^mouse\s+(MouseLeft|MouseRight|MouseMiddle|Mouse4|Mouse5)\s+(-|[\w+]+)$/.exec(line);
        if (mouse) { onMouseBinding(`${mouse[2] === '-' ? '' : mouse[2] + '+'}${mouse[1]}`); continue; }
        const selected = /^select\s+(-?\d+)\s+(-?\d+)(?:\s+(-?\d+)\s+(-?\d+))?$/.exec(line);
        if (selected) {
          onSelection({x:Number(selected[1]), y:Number(selected[2])}, selected[3] === undefined ? null : {x:Number(selected[3]), y:Number(selected[4])});
          continue;
        }
        const m = /^(drag|up|flip|page|click|effect|desktop)\s+(-?\d+)\s+(-?\d+)(?:\s+(space|ctrl))?$/.exec(line);
        if (!m) continue;
        const pt = { x: Number(m[2]), y: Number(m[3]) };
        if (m[1] === 'click') onClick(pt);
        else if (m[1] === 'effect') onClickEffect(pt);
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
