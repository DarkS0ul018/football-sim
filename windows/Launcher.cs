using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
using Microsoft.Win32;
using System.Reflection;

[assembly: AssemblyTitle("Football Sim Pro")]
[assembly: AssemblyProduct("Football Sim Pro")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class Launcher {
    private const string Game = "https://darks0ul018.github.io/football-sim/";
    private const string Choice = @"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice";
    private const string AppKey = @"HKEY_CURRENT_USER\Software\Football Sim Pro";

    private static string Browser(string file) {
        foreach (var root in new[] { Environment.SpecialFolder.ProgramFilesX86,
                Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.LocalApplicationData }) {
            string path = Path.Combine(Environment.GetFolderPath(root), file);
            if (File.Exists(path)) return path;
        }
        return null;
    }

    [STAThread]
    public static void Main() {
        string edge = Browser(@"Microsoft\Edge\Application\msedge.exe");
        string chrome = Browser(@"Google\Chrome\Application\chrome.exe");
        string preferred = Registry.GetValue(AppKey, "Browser", "") as string;
        if (String.IsNullOrEmpty(preferred)) {
            using (var key = Registry.CurrentUser.OpenSubKey(Choice)) {
                string app = key == null ? "" : Convert.ToString(key.GetValue("ProgId"));
                preferred = app.StartsWith("Chrome", StringComparison.OrdinalIgnoreCase) ? "Chrome" : "Edge";
            }
        }
        if (chrome != null && edge != null && (Control.ModifierKeys & Keys.Shift) != 0) {
            var answer = MessageBox.Show("Открывать игру в Chrome?\n\nДа — Chrome\nНет — Microsoft Edge\n\nВыберите браузер, в котором уже есть ваши сохранения.",
                "Football Sim Pro", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question);
            if (answer == DialogResult.Cancel) return;
            preferred = answer == DialogResult.Yes ? "Chrome" : "Edge";
            Registry.SetValue(AppKey, "Browser", preferred);
        }
        string browser = preferred == "Chrome" ? chrome ?? edge : edge ?? chrome;
        try {
            if (browser == null) Process.Start(new ProcessStartInfo(Game) { UseShellExecute = true });
            else Process.Start(new ProcessStartInfo(browser, "--app=" + Game) { UseShellExecute = false });
        } catch (Exception ex) {
            MessageBox.Show("Не удалось запустить игру. Откройте " + Game + "\n\n" + ex.Message,
                "Football Sim Pro", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}
