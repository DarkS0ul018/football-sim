package io.github.darks0ul018.footballsim.game;

import android.app.Activity;
import android.view.View;
import android.view.WindowInsetsController;
import java.net.URL;
import java.net.HttpURLConnection;
import java.security.MessageDigest;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;

public final class GameActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String APK = "https://darks0ul018.github.io/football-sim/downloads/FootballSimPro.apk";
    private static final int OPEN = 10, SAVE = 11;
    private WebView game;
    private ValueCallback<Uri[]> chooser;
    private byte[] pending;
    private boolean immersive = true, updating;

    @SuppressWarnings("deprecation")
    private void displayMode() {
        View decor = getWindow().getDecorView();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = decor.getWindowInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (immersive) c.hide(WindowInsets.Type.systemBars());
            else c.show(WindowInsets.Type.systemBars());
        } else {
            decor.setSystemUiVisibility(immersive ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY |
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION : View.SYSTEM_UI_FLAG_VISIBLE);
        }
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) displayMode();
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff091428);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        game = new WebView(this);
        game.setBackgroundColor(0xff091428);
        root.addView(game);
        setContentView(root);
        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setSafeBrowsingEnabled(true);
        settings.setGeolocationEnabled(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        game.addJavascriptInterface(new Files(), "FootballDevice");
        game.setWebViewClient(new LocalGame());
        game.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result,
                    FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = result;
                String type = "application/json";
                for (String t : params.getAcceptTypes()) if (t.startsWith("image/")) type = "image/*";
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType(type), OPEN);
                } catch (RuntimeException ex) {
                    result.onReceiveValue(null);
                    chooser = null;
                    message("Не удалось открыть выбор файла.");
                }
                return true;
            }
        });
        game.loadUrl("https://" + HOST + "/index.html");
    }

    private static String mime(String file) {
        if (file.endsWith(".js")) return "application/javascript";
        if (file.endsWith(".css")) return "text/css";
        if (file.endsWith(".json") || file.endsWith(".webmanifest")) return "application/json";
        if (file.endsWith(".html")) return "text/html";
        if (file.endsWith(".svg")) return "image/svg+xml";
        if (file.endsWith(".jpg") || file.endsWith(".jpeg")) return "image/jpeg";
        if (file.endsWith(".webp")) return "image/webp";
        if (file.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    private final class LocalGame extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame() || !"GET".equals(request.getMethod()) || request.isRedirect()) return true;
            if ("https".equals(url.getScheme()) && HOST.equals(url.getEncodedAuthority())
                    && "/index.html".equals(url.getEncodedPath())) return false;
            if (request.hasGesture() && "https".equals(url.getScheme()) && "github.com".equals(url.getEncodedAuthority())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                catch (RuntimeException ex) { message("Не удалось открыть ссылку."); }
            }
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getPath();
            boolean read = "GET".equals(request.getMethod());
            if ("https".equals(url.getScheme()) && !request.isForMainFrame() && !request.isRedirect() && path != null
                    && (("api.github.com".equals(url.getEncodedAuthority()) && path.startsWith("/repos/")) ||
                       (read && "darks0ul018.github.io".equals(url.getEncodedAuthority())
                        && "/football-sim/downloads/release.json".equals(url.getPath())))) return null;
            if (read && "https".equals(url.getScheme()) && HOST.equals(url.getEncodedAuthority()) && path != null
                    && (!request.isForMainFrame() || "/index.html".equals(url.getEncodedPath()))
                    && path.startsWith("/") && !path.contains("..") && !path.contains("\\")) {
                try {
                    String type = mime(path);
                    return new WebResourceResponse(type, type.startsWith("image/") ? null : "UTF-8",
                        200, "OK", Collections.singletonMap("Cache-Control", "no-store"),
                        getAssets().open(path.substring(1)));
                } catch (IOException ignored) { }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }

    private void message(String text) {
        runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_LONG).show());
    }

    public final class Files {
        @JavascriptInterface public void save(String name, String data) {
            if (data == null || data.length() > 24000000 || name == null
                    || !name.matches("[a-zA-Z0-9_-]{1,96}\\.(json|png)")) {
                message("Не удалось подготовить файл.");
                return;
            }
            final byte[] bytes;
            try { bytes = Base64.decode(data, Base64.DEFAULT); }
            catch (IllegalArgumentException ex) { message("Ошибка данных."); return; }
            runOnUiThread(() -> {
                if (pending != null) return;
                pending = bytes;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(name.endsWith(".png") ? "image/png" : "application/json")
                        .putExtra(Intent.EXTRA_TITLE, name), SAVE);
                } catch (RuntimeException ex) { pending = null; message("Не удалось открыть выбор папки."); }
            });
        }

        @JavascriptInterface public void quit() {
            runOnUiThread(() -> {
                if (updating || pending != null) { message("Дождитесь завершения работы с файлом."); return; }
                finishAndRemoveTask();
            });
        }

        @JavascriptInterface public void fullscreen(boolean full) {
            runOnUiThread(() -> { immersive = full; displayMode(); });
        }

        @JavascriptInterface public void update(String hash) {
            if (hash == null || !hash.matches("[a-f0-9]{64}")) return;
            runOnUiThread(() -> new android.app.AlertDialog.Builder(GameActivity.this)
                .setTitle("Обновление Football Sim Pro")
                .setMessage("Скачать и проверить APK? После проверки выберите папку и откройте файл для установки.")
                .setNegativeButton("Позже", null)
                .setPositiveButton("Скачать", (dialog, button) -> {
                    if (updating || pending != null) return;
                    updating = true;
                    message("Загружаем обновление…");
                    new Thread(() -> download(hash)).start();
                }).show());
        }
    }

    private void download(String expected) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection)new URL(APK + "?update=" + System.currentTimeMillis()).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            if (conn.getResponseCode() != 200 || conn.getContentLengthLong() > 32*1024*1024) throw new IOException();
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            try (InputStream stream = conn.getInputStream()) {
                byte[] buffer = new byte[16384];
                for (int n; (n = stream.read(buffer)) != -1;) {
                    if (body.size() + n > 32*1024*1024) throw new IOException();
                    digest.update(buffer, 0, n);
                    body.write(buffer, 0, n);
                }
            }
            StringBuilder actual = new StringBuilder();
            for (byte b : digest.digest()) actual.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
            if (!actual.toString().equals(expected)) {
                message("Файл не прошёл проверку. Загрузка отменена.");
                return;
            }
            byte[] apk = body.toByteArray();
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed() || pending != null) return;
                pending = apk;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/vnd.android.package-archive")
                        .putExtra(Intent.EXTRA_TITLE, "FootballSimPro.apk"), SAVE);
                } catch (RuntimeException e) { pending = null; message("Не удалось выбрать папку."); }
            });
        } catch (Exception ex) { message("Ошибка загрузки. Повторите попытку позже."); }
        finally {
            if (conn != null) conn.disconnect();
            runOnUiThread(() -> updating = false);
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (requestCode == OPEN && chooser != null) {
            chooser.onReceiveValue(uri == null ? null : new Uri[]{uri});
            chooser = null;
        }
        if (requestCode == SAVE) {
            final byte[] bytes = pending;
            final Uri dest = uri;
            pending = null;
            if (dest != null && bytes != null) new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(dest, "wt")) {
                    if (out == null) throw new IOException();
                    out.write(bytes);
                } catch (IOException | RuntimeException e) { message("Не удалось записать файл."); return; }
                message("Файл сохранён.");
            }).start();
        }
    }

    @Override public void onBackPressed() {
        game.evaluateJavascript("(function(){const d=document.querySelector('dialog.game-panel[open]')||Array.from(document.querySelectorAll('dialog[open]')).pop();"
            + "if(d){if(d.classList.contains('game-wait')||d.hasAttribute('aria-busy'))return true;if(d.id==='entry-screen')return false;d.close();return true;}"
            + "if(history.state?.overlay){history.back();return true;}"
            + "if(typeof isFieldFullscreen==='function'&&isFieldFullscreen()){exitFieldFullscreen();return true;}"
            + "const b=document.querySelector('.screen.active .btn-back:not(:disabled)');"
            + "if(b&&b.offsetWidth){b.click();return true;}return false;})()",
            handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }
    @Override protected void onPause() { game.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); game.onResume(); }
    @Override protected void onDestroy() { game.destroy(); super.onDestroy(); }
}
