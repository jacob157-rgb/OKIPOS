package com.tokobuoki.okipos;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class AppUpdateBridge {
    private static final String TAG = "OKIPOS_UPDATER";
    private final Activity activity;
    private final WebView webView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile File lastDownloadedApk = null;

    public AppUpdateBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @JavascriptInterface
    public String getVersionName() {
        try {
            PackageInfo info = activity.getPackageManager()
                    .getPackageInfo(activity.getPackageName(), 0);
            return info.versionName != null ? info.versionName : "1.1.0";
        } catch (Exception e) {
            return "1.1.0";
        }
    }

    @JavascriptInterface
    public long getVersionCode() {
        try {
            PackageInfo info = activity.getPackageManager()
                    .getPackageInfo(activity.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return info.getLongVersionCode();
            }
            return info.versionCode;
        } catch (Exception e) {
            return 2;
        }
    }

    @JavascriptInterface
    public boolean canRequestPackageInstalls() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return activity.getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    @JavascriptInterface
    public void openUnknownSourcesSettings() {
        mainHandler.post(() -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent intent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + activity.getPackageName())
                    );
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(intent);
                }
            } catch (Exception e) {
                Log.e(TAG, "Failed to open unknown sources settings", e);
            }
        });
    }

    @JavascriptInterface
    public void downloadAndInstall(final String apkUrl, final String versionName) {
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                emitEvent("downloading", 0, 0, 0, "Menghubungi GitHub Releases...");

                // Follow redirects manually (GitHub release assets redirect across hosts to AWS/Azure CDN)
                String currentUrl = apkUrl;
                int redirects = 0;
                while (redirects < 6) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "OKIPOS-Android-Updater/1.1");
                    conn.setRequestProperty("Accept", "application/octet-stream");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307 || code == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (location == null || location.isEmpty()) {
                            throw new RuntimeException("Redirect URL kosong dari GitHub");
                        }
                        currentUrl = location;
                        redirects++;
                    } else if (code >= 200 && code < 300) {
                        break;
                    } else {
                        throw new RuntimeException("HTTP " + code + " saat mengunduh APK");
                    }
                }

                if (conn == null) {
                    throw new RuntimeException("Koneksi gagal");
                }

                long totalBytes = conn.getContentLengthLong();
                File updatesDir = new File(activity.getCacheDir(), "updates");
                if (!updatesDir.exists()) {
                    updatesDir.mkdirs();
                }
                // Clean old cached APKs
                File[] existing = updatesDir.listFiles();
                if (existing != null) {
                    for (File f : existing) {
                        f.delete();
                    }
                }

                String safeVer = (versionName != null ? versionName : "latest")
                        .replaceAll("[^0-9A-Za-z._-]", "");
                File outFile = new File(updatesDir, "OKIPOS-" + safeVer + ".apk");

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[16384];
                    long downloaded = 0;
                    int lastPercent = -1;
                    int len;
                    while ((len = in.read(buf)) != -1) {
                        out.write(buf, 0, len);
                        downloaded += len;
                        int pct = totalBytes > 0
                                ? (int) Math.min(100, (downloaded * 100L) / totalBytes)
                                : 0;
                        if (pct != lastPercent) {
                            lastPercent = pct;
                            emitEvent("downloading", pct, downloaded, totalBytes,
                                    "Mengunduh OKIPOS " + safeVer + "...");
                        }
                    }
                    out.flush();
                }

                lastDownloadedApk = outFile;

                if (!canRequestPackageInstalls()) {
                    emitEvent("need_permission", 100, outFile.length(), outFile.length(),
                            "Izinkan OKIPOS memasang aplikasi lalu tekan Pasang Sekarang");
                    openUnknownSourcesSettings();
                    return;
                }

                emitEvent("installing", 100, outFile.length(), outFile.length(),
                        "Membuka installer pembaruan OKIPOS...");
                launchApkInstaller(outFile);
            } catch (Exception e) {
                Log.e(TAG, "Update download failed", e);
                emitEvent("error", 0, 0, 0, "Gagal update: " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @JavascriptInterface
    public boolean installDownloadedApk() {
        File file = lastDownloadedApk;
        if (file == null || !file.exists()) {
            emitEvent("error", 0, 0, 0, "File APK belum diunduh");
            return false;
        }
        if (!canRequestPackageInstalls()) {
            openUnknownSourcesSettings();
            return false;
        }
        launchApkInstaller(file);
        return true;
    }

    private void launchApkInstaller(final File apkFile) {
        mainHandler.post(() -> {
            try {
                Uri contentUri = FileProvider.getUriForFile(
                        activity,
                        activity.getPackageName() + ".fileprovider",
                        apkFile
                );
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
            } catch (Exception e) {
                Log.e(TAG, "Failed to launch APK installer", e);
                emitEvent("error", 0, 0, 0, "Gagal membuka installer: " + e.getMessage());
            }
        });
    }

    private void emitEvent(String status, int progress, long downloaded, long total, String message) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("status", status);
            obj.put("progress", progress);
            obj.put("downloadedBytes", downloaded);
            obj.put("totalBytes", total);
            obj.put("message", message);
            final String js = "window.__onAppUpdateEvent && window.__onAppUpdateEvent(" + obj.toString() + ");";
            mainHandler.post(() -> webView.evaluateJavascript(js, null));
        } catch (Exception ignored) {
        }
    }

    public void destroy() {
        executor.shutdownNow();
    }
}
