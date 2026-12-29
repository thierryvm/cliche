// TEMPORARY: why does the share window say « Try that again »? Removed before review.
using System; using System.Collections.Generic; using System.Drawing; using System.IO; using System.Linq;
using System.Runtime.InteropServices; using System.Security.Principal; using System.Threading.Tasks; using System.Windows.Forms;
using Windows.ApplicationModel.DataTransfer; using Windows.Foundation; using Windows.Storage; using Windows.Storage.Streams;
using System.Runtime.InteropServices.WindowsRuntime;
[ComImport, Guid("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IInterop { [return: MarshalAs(UnmanagedType.IUnknown)] object GetForWindow(IntPtr w, [In] ref Guid riid); void ShowShareUIForWindow(IntPtr w); }
static class Probe {
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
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
      var pics = new List<string>();
      for (int i = 0; i < 2; i++) { var p = Path.Combine(dir, "pic" + mode + i + ".png"); using (var b = new Bitmap(300, 200)) { using (var g = Graphics.FromImage(b)) g.Clear(i == 0 ? Color.Red : Color.Blue); b.Save(p); } pics.Add(p); }
      var files = Task.Run(() => pics.Select(p => (IStorageItem)StorageFile.GetFileFromPathAsync(p).AsTask().Result).ToList()).Result;
      var form = new Form { Text = "probe", Width = 700, Height = 500, TopMost = true };
      form.Shown += async (o, e) => {
        try {
          SetForegroundWindow(form.Handle);
          var factory = (IInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(DataTransferManager));
          var id = new Guid("a5caee9b-8708-49d1-8d36-67d25a8da00c");
          var m = (DataTransferManager)factory.GetForWindow(form.Handle, ref id);
          m.DataRequested += (s, r) => { try {
            var d = r.Request.Data; d.Properties.Title = "probe " + mode;
            if (mode == "text") d.SetText("hello"); else if (mode == "file") d.SetStorageItems(files.Take(1)); else d.SetStorageItems(files);
            Say("asked"); } catch (Exception x) { Say("handler " + x); } };
          factory.ShowShareUIForWindow(form.Handle);
          await Task.Delay(7000);
          var area = Screen.PrimaryScreen.Bounds; var shot = Path.Combine(dir, "shot-" + mode + ".png");
          using (var b = new Bitmap(area.Width, area.Height)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(0, 0, 0, 0, b.Size); b.Save(shot); }
          Say("screen: " + await Task.Run(() => Read(shot)));
        } catch (Exception x) { Say("ERR " + x); }
        form.Close();
      };
      Application.Run(form);
    } catch (Exception x) { Say("ERR " + x); }
    Say("end");
  }
}
