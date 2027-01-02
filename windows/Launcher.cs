using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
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
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        Width = Math.Min(1280, area.Width);
        Height = Math.Min(820, area.Height);
        StartPosition = FormStartPosition.Manual;
        Location = new System.Drawing.Point(area.X + (area.Width - Width)/2, area.Y + (area.Height - Height)/2);
        game.DefaultBackgroundColor = System.Drawing.Color.FromArgb(9,20,40);
        game.Dock = DockStyle.Fill;
        Controls.Add(game);
        Shown += LoadGame;
        SetDisplay(true);
    }

    System.Drawing.Rectangle savedBounds;
    bool previouslyMaximized;

    void SetDisplay(bool full) {
        if (full == (FormBorderStyle == FormBorderStyle.None)) return;
        SuspendLayout();
        if (full) {
            previouslyMaximized = WindowState == FormWindowState.Maximized;
            savedBounds = previouslyMaximized ? RestoreBounds : Bounds;
            var monitor = Screen.FromControl(this);
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = monitor.Bounds;
        } else {
            FormBorderStyle = FormBorderStyle.Sizable;
            Bounds = savedBounds;
            if (previouslyMaximized) WindowState = FormWindowState.Maximized;
        }
        ResumeLayout();
    }

    static string Mime(string path) {
        switch (Path.GetExtension(path).ToLowerInvariant()) {
            case ".js": return "application/javascript; charset=utf-8";
            case ".woff2": return "font/woff2";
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
            view.Settings.AreHostObjectsAllowed = false;
            view.Settings.IsPasswordAutosaveEnabled = false;
            view.Settings.IsGeneralAutofillEnabled = false;
            view.Settings.AreBrowserAcceleratorKeysEnabled = false;
            view.PermissionRequested += (s,e) => e.State = CoreWebView2PermissionState.Deny;
            view.DownloadStarting += (s,e) => {
                string ext = Path.GetExtension(e.ResultFilePath).ToLowerInvariant();
                if (!e.DownloadOperation.Uri.StartsWith("blob:" + Origin + "/", StringComparison.Ordinal)
                    || (ext != ".json" && ext != ".png")) e.Cancel = true;
            };
            view.Settings.AreDevToolsEnabled = false;
            view.Settings.AreDefaultContextMenusEnabled = false;
            view.AddWebResourceRequestedFilter(Origin + "/*", CoreWebView2WebResourceContext.All);
            view.WebResourceRequested += (s,e) => {
                var path = Uri.UnescapeDataString(new Uri(e.Request.Uri).AbsolutePath);
                byte[] data;
                bool ok = files.TryGetValue(path, out data);
                e.Response = env.CreateWebResourceResponse(new MemoryStream(data ?? new byte[0], false),
                    ok ? 200 : 404, ok ? "OK" : "Not Found", "Content-Type: " + Mime(path) + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            };
            view.NavigationStarting += (s,e) => {
                e.Cancel = e.Uri != Origin + "/index.html";
            };
            view.NewWindowRequested += (s,e) => {
                e.Handled = true;
                if (e.IsUserInitiated && e.Uri.StartsWith("https://github.com/", StringComparison.Ordinal))
                    System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(e.Uri) { UseShellExecute = true });
            };
            view.WebMessageReceived += (s,e) => {
                if (e.Source != Origin + "/index.html") return;
                string msg;
                try { msg = e.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
                if (msg == "quit") {
                    BeginInvoke(new Action(() => {
                        if (downloading) MessageBox.Show("Дождитесь окончания загрузки обновления.", Text);
                        else Close();
                    }));
                } else if (msg == "fullscreen" || msg == "window") {
                    SetDisplay(msg == "fullscreen");
                } else if (Regex.IsMatch(msg, @"\Aupdate:[0-9a-f]{64}\z")) {
                    BeginInvoke(new Action(() => DownloadUpdate(msg.Substring(7))));
                }
            };
            view.Navigate(Origin + "/index.html");
        } catch (Exception ex) {
            if (IsDisposed) return;
            MessageBox.Show("Не удалось открыть игру. Проверьте установку Microsoft Edge WebView2 Runtime.\n" + ex.Message, Text);
            Close();
        }
    }

    async void DownloadUpdate(string expected) {
        if (downloading) return;
        downloading = true;
        try {
            using (var dialog = new SaveFileDialog { FileName = "FootballSimPro-Setup.msi", Filter = "Windows Installer|*.msi", DefaultExt = "msi", AddExtension = true }) {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                if (!String.Equals(Path.GetExtension(dialog.FileName), ".msi", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("Выберите расширение .msi");
                const int limit = 64 * 1024 * 1024;
                System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12;
                var request = (System.Net.HttpWebRequest)System.Net.WebRequest.Create(
                    "https://darks0ul018.github.io/football-sim/downloads/FootballSimPro-Setup.msi?update=" + DateTime.UtcNow.Ticks);
                request.AllowAutoRedirect = false;
                string temp = dialog.FileName + "." + Guid.NewGuid().ToString("N") + ".part";
                try {
                    using (var deadline = new System.Threading.CancellationTokenSource(120000))
                    using (deadline.Token.Register(request.Abort))
                    using (var response = (System.Net.HttpWebResponse)await request.GetResponseAsync())
                    using (var sha = SHA256.Create()) {
                        if (response.StatusCode != System.Net.HttpStatusCode.OK || response.ContentLength > limit)
                            throw new InvalidDataException("Сервер не вернул допустимый установщик.");
                        using (var input = response.GetResponseStream())
                        using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, true)) {
                            byte[] buffer = new byte[65536];
                            int total = 0, count;
                            while ((count = await input.ReadAsync(buffer, 0, buffer.Length, deadline.Token)) > 0) {
                                total += count;
                                if (total > limit) throw new InvalidDataException("Превышен размер обновления.");
                                sha.TransformBlock(buffer, 0, count, buffer, 0);
                                await output.WriteAsync(buffer, 0, count, deadline.Token);
                            }
                        }
                        sha.TransformFinalBlock(new byte[0], 0, 0);
                        var hash = BitConverter.ToString(sha.Hash).Replace("-", "").ToLowerInvariant();
                        if (hash != expected) throw new InvalidDataException("Файл не прошёл проверку.");
                    }
                    if (File.Exists(dialog.FileName)) File.Replace(temp, dialog.FileName, null);
                    else File.Move(temp, dialog.FileName);
                } finally {
                    if (File.Exists(temp)) File.Delete(temp);
                }
                MessageBox.Show("Закройте игру и запустите скачанный установщик.", Text);
            }
        } catch (Exception ex) { MessageBox.Show("Не удалось скачать обновление.\n" + ex.Message, Text); }
        finally { downloading = false; }
    }
}
