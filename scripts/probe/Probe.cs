// TEMPORARY: why is a second sharing never asked for? Removed before review.
using System; using System.Collections.Generic; using System.Drawing; using System.IO; using System.Linq;
using System.Runtime.InteropServices; using System.Security.Principal; using System.Threading.Tasks; using System.Windows.Forms;
using Windows.ApplicationModel.DataTransfer; using Windows.Foundation; using Windows.Storage; using Windows.Storage.Streams;
using System.Runtime.InteropServices.WindowsRuntime;
[ComImport, Guid("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IInterop { [return: MarshalAs(UnmanagedType.IUnknown)] object GetForWindow(IntPtr w, [In] ref Guid riid); void ShowShareUIForWindow(IntPtr w); }
static class Probe {
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder b, int n);
  static string Front() { uint p; var h = GetForegroundWindow(); GetWindowThreadProcessId(h, out p); var b = new System.Text.StringBuilder(200); GetClassName(h, b, 200); return System.Diagnostics.Process.GetProcessById((int)p).ProcessName + "/" + b; }
  static void Press(int x, int y) { Cursor.Position = new System.Drawing.Point(x, y); System.Threading.Thread.Sleep(150); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
  static StreamWriter log;
  static void Say(string s) { log.WriteLine(s); log.Flush(); }
  static string Read(string png) {
    var file = StorageFile.GetFileFromPathAsync(png).AsTask().Result;
    using (var s = file.OpenReadAsync().AsTask().Result) {
      var d = Windows.Graphics.Imaging.BitmapDecoder.CreateAsync(s).AsTask().Result;
      var b = d.GetSoftwareBitmapAsync().AsTask().Result;
      return Windows.Media.Ocr.OcrEngine.TryCreateFromUserProfileLanguages().RecognizeAsync(b).AsTask().Result.Text;
    }
  }
  [STAThread] static void Main(string[] a) {
    string mode = a[0], dir = a[2]; log = new StreamWriter(a[1]);
    try {
      Say("admin=" + new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator));
      var form = new Form { Text = "probe", Width = 500, Height = 400, StartPosition = FormStartPosition.Manual, Location = new System.Drawing.Point(0, 0) };
      var factory = (IInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(DataTransferManager));
      var id = new Guid("a5caee9b-8708-49d1-8d36-67d25a8da00c");
      int n = 0; DataTransferManager m = null; TypedEventHandler<DataTransferManager, DataRequestedEventArgs> last = null;
      form.MouseDown += (o, e) => { try {
        n++; int mine = n;
        if (m == null || mode.StartsWith("swap")) {
          m = (DataTransferManager)factory.GetForWindow(form.Handle, ref id);
          if (last != null) m.DataRequested -= last;
          last = (x, r) => { r.Request.Data.Properties.Title = "probe"; r.Request.Data.SetText("hello"); Say("asked, handler " + mine); };
          m.DataRequested += last;
        }
        factory.ShowShareUIForWindow(form.Handle); Say("press " + mine + ": shown");
      } catch (Exception x) { Say("press ERR " + x); } };
      form.Shown += async (o, e) => {
        try {
          SetForegroundWindow(form.Handle); await Task.Delay(500);
          for (int i = 1; i <= 4; i++) {
            Say("-- before press " + i + ": " + Front());
            Press(60, 250); await Task.Delay(5000);
            Say("after press " + i + ": " + Front());
            if (mode.EndsWith("esc")) { SendKeys.SendWait("{ESC}"); await Task.Delay(1500); Say("after escape: " + Front()); }
            if (mode.EndsWith("wait")) { SendKeys.SendWait("{ESC}"); await Task.Delay(8000); Say("after escape and 8 s: " + Front()); }
            if (mode.EndsWith("front")) { SetForegroundWindow(form.Handle); await Task.Delay(1500); Say("after coming back: " + Front()); }
          }
        } catch (Exception x) { Say("ERR " + x); }
        form.Close();
      };
      Application.Run(form);
    } catch (Exception x) { Say("ERR " + x); }
    Say("end");
  }
}
