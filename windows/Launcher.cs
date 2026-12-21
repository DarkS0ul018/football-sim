using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class GameWindow : Form {
    const string Origin = "https://footballsim.example";
    readonly WebView2 game = new WebView2();
    readonly Dictionary<string, byte[]> files = new Dictionary<string, byte[]>();
    bool downloading;

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.Run(new GameWindow());
    }

    GameWindow() {
        Text = "Football Sim Pro";
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Width = 1280;
        Height = 820;
        StartPosition = FormStartPosition.CenterScreen;
        game.DefaultBackgroundColor = System.Drawing.Color.FromArgb(9,20,40);
        game.Dock = DockStyle.Fill;
        Controls.Add(game);
        Shown += LoadGame;
    }

    static string Mime(string path) {
        switch (Path.GetExtension(path).ToLowerInvariant()) {
            case ".js": return "application/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".json": case ".webmanifest": return "application/json";
            case ".html": return "text/html; charset=utf-8";
            case ".svg": return "image/svg+xml";
            case ".jpg": case ".jpeg": return "image/jpeg";
            case ".webp": return "image/webp";
            case ".png": return "image/png";
            default: return "application/octet-stream";
        }
    }

    async void LoadGame(object sender, EventArgs args) {
        try {
            using (var zip = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("Game.zip"))) {
                foreach (var entry in zip.Entries) {
                    using (var buffer = new MemoryStream()) {
                        using (Stream stream = entry.Open()) stream.CopyTo(buffer);
                        files["/" + entry.FullName.Replace('\\','/')] = buffer.ToArray();
                    }
                }
            }
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                          "Football Sim Pro Data", "WebView2");
            var env = await CoreWebView2Environment.CreateAsync(null, profile);
            if (IsDisposed) return;
            await game.EnsureCoreWebView2Async(env);
            var view = game.CoreWebView2;
            view.Settings.IsStatusBarEnabled = false;
            view.Settings.AreDevToolsEnabled = false;
            view.Settings.AreDefaultContextMenusEnabled = false;
            view.AddWebResourceRequestedFilter(Origin + "/*", CoreWebView2WebResourceContext.All);
            view.WebResourceRequested += (s,e) => {
                var path = Uri.UnescapeDataString(new Uri(e.Request.Uri).AbsolutePath);
                byte[] data;
                bool ok = files.TryGetValue(path, out data);
                e.Response = env.CreateWebResourceResponse(new MemoryStream(data ?? new byte[0], false),
                    ok ? 200 : 404, ok ? "OK" : "Not Found", "Content-Type: " + Mime(path) + "\r\nCache-Control: no-store");
            };
            view.NavigationStarting += (s,e) => {
                e.Cancel = e.Uri != Origin + "/index.html" && !e.Uri.StartsWith("blob:" + Origin + "/");
            };
            view.NewWindowRequested += (s,e) => {
                e.Handled = true;
                if (e.IsUserInitiated && e.Uri.StartsWith("https://github.com/", StringComparison.Ordinal))
                    System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(e.Uri) { UseShellExecute = true });
            };
            view.WebMessageReceived += (s,e) => {
                if (e.Source == Origin + "/index.html" && e.WebMessageAsJson == "\"update\"")
                    BeginInvoke(new Action(DownloadUpdate));
            };
            view.ContainsFullScreenElementChanged += (s,e) => {
                FormBorderStyle = view.ContainsFullScreenElement ? FormBorderStyle.None : FormBorderStyle.Sizable;
                WindowState = view.ContainsFullScreenElement ? FormWindowState.Maximized : FormWindowState.Normal;
            };
            view.Navigate(Origin + "/index.html");
        } catch (Exception ex) {
            if (IsDisposed) return;
            MessageBox.Show("Не удалось открыть игру. Проверьте установку Microsoft Edge WebView2 Runtime.\n" + ex.Message, Text);
            Close();
        }
    }

    async void DownloadUpdate() {
        if (downloading) return;
        downloading = true;
        try {
            using (var dialog = new SaveFileDialog { FileName = "FootballSimPro-Setup.msi", Filter = "Windows Installer|*.msi" }) {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                using (var client = new System.Net.WebClient()) {
                    byte[] data = await client.DownloadDataTaskAsync("https://darks0ul018.github.io/football-sim/downloads/FootballSimPro-Setup.msi?update=" + DateTime.UtcNow.Ticks);
                    File.WriteAllBytes(dialog.FileName, data);
                    MessageBox.Show("Закройте игру и запустите скачанный установщик.", Text);
                }
            }
        } catch (Exception ex) { MessageBox.Show("Не удалось скачать обновление.\n" + ex.Message, Text); }
        finally { downloading = false; }
    }
}
