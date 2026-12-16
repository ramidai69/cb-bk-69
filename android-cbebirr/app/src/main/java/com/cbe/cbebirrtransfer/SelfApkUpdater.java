package com.cbe.cbebirrtransfer;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import org.json.JSONObject;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public final class SelfApkUpdater {
    public static final String APP_KEY = "cbebirr";
    public static final String EXTRA_APP_KEY = "cbe_app_key";
    private static final String ACTION_INSTALL = "com.cbe.cbebirrtransfer.alt.SELF_INSTALL_RESULT";
    private static final AtomicBoolean IS_BUSY = new AtomicBoolean(false);
    private static final ExecutorService POOL = Executors.newSingleThreadExecutor();

    private SelfApkUpdater() {}

    public static String getSelfAppInfoJson(Context ctx) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("appKey", APP_KEY);
            if (ctx != null) {
                String pkg = ctx.getPackageName();
                obj.put("packageName", pkg != null ? pkg : "");
                PackageInfo pi = ctx.getPackageManager().getPackageInfo(pkg, 0);
                long vCode = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : (long) pi.versionCode;
                obj.put("versionCode", vCode);
                obj.put("versionName", pi.versionName != null ? pi.versionName : "");
            }
        } catch (Throwable ignored) {}
        return obj.toString();
    }

    public static boolean canRequestPackageInstalls(Context ctx) {
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        try {
            return ctx.getPackageManager().canRequestPackageInstalls();
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static void openInstallUnknownAppsSettings(Context ctx) {
        if (ctx == null || Build.VERSION.SDK_INT < 26) return;
        try {
            Intent i = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + ctx.getPackageName())
            );
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        } catch (Throwable ignored) {}
    }

    public static void emitState(String status, int progress, long downloadedBytes, long totalBytes, String message) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("appKey", APP_KEY);
            obj.put("status", status != null ? status : "idle");
            obj.put("progress", Math.max(0, Math.min(100, progress)));
            obj.put("downloadedBytes", Math.max(0L, downloadedBytes));
            obj.put("totalBytes", Math.max(0L, totalBytes));
            obj.put("message", message != null ? message : "");
            obj.put("updatedAtMs", System.currentTimeMillis());
        } catch (Throwable ignored) {}
        MainActivity.dispatchApkInstallEvent(obj);
    }

    public static boolean startSelfUpdate(Context ctx, final String primaryUrl, final String fallbackUrl) {
        if (ctx == null) return false;
        final String pUrl = primaryUrl != null ? primaryUrl.trim() : "";
        final String fUrl = fallbackUrl != null ? fallbackUrl.trim() : "";
        if (pUrl.isEmpty() && fUrl.isEmpty()) return false;

        if (!canRequestPackageInstalls(ctx)) {
            emitState("needs_permission", 0, 0L, 0L, "Allow 'Install unknown apps' first");
            openInstallUnknownAppsSettings(ctx);
            return false;
        }

        if (!IS_BUSY.compareAndSet(false, true)) {
            return true;
        }

        final Context appCtx = ctx.getApplicationContext();
        emitState("downloading", 0, 0L, 0L, "Connecting...");

        POOL.execute(new Runnable() {
            @Override
            public void run() {
                PackageInstaller.Session session = null;
                boolean committed = false;
                HttpURLConnection conn = null;
                try {
                    conn = openApkStreamWithFallback(pUrl, fUrl);
                    long totalBytes = conn.getContentLengthLong();
                    PackageInstaller installer = appCtx.getPackageManager().getPackageInstaller();
                    PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                        PackageInstaller.SessionParams.MODE_FULL_INSTALL
                    );
                    if (totalBytes > 0L) {
                        params.setSize(totalBytes);
                    }
                    if (Build.VERSION.SDK_INT >= 31) {
                        params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                    }

                    int sessionId = installer.createSession(params);
                    session = installer.openSession(sessionId);

                    long downloaded = 0L;
                    int lastPct = -1;
                    long lastEmitMs = 0L;

                    try (
                        InputStream in = conn.getInputStream();
                        OutputStream out = session.openWrite("package.apk", 0L, totalBytes > 0L ? totalBytes : -1L)
                    ) {
                        byte[] buf = new byte[32 * 1024];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            out.write(buf, 0, n);
                            downloaded += n;
                            int pct = totalBytes > 0L
                                ? (int) Math.min(99L, (downloaded * 100L) / totalBytes)
                                : 0;
                            long now = System.currentTimeMillis();
                            if (pct != lastPct || (now - lastEmitMs) >= 220L) {
                                lastPct = pct;
                                lastEmitMs = now;
                                emitState("downloading", pct, downloaded, totalBytes, "Downloading update...");
                            }
                        }
                        session.fsync(out);
                    }

                    emitState("installing", 100, downloaded, totalBytes, "Preparing installer...");

                    Intent callbackIntent = new Intent(appCtx, SelfApkInstallReceiver.class);
                    callbackIntent.setAction(ACTION_INSTALL);
                    callbackIntent.putExtra(EXTRA_APP_KEY, APP_KEY);

                    int piFlags = Build.VERSION.SDK_INT >= 31
                        ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE)
                        : PendingIntent.FLAG_UPDATE_CURRENT;
                    PendingIntent pendingIntent = PendingIntent.getBroadcast(
                        appCtx,
                        9101,
                        callbackIntent,
                        piFlags
                    );

                    session.commit(pendingIntent.getIntentSender());
                    committed = true;
                } catch (Throwable err) {
                    if (session != null && !committed) {
                        try {
                            session.abandon();
                        } catch (Throwable ignored) {}
                    }
                    String msg = err.getMessage();
                    emitState(
                        "error",
                        0,
                        0L,
                        0L,
                        (msg != null && !msg.trim().isEmpty()) ? msg.trim() : "Update failed"
                    );
                } finally {
                    if (conn != null) {
                        try {
                            conn.disconnect();
                        } catch (Throwable ignored) {}
                    }
                    IS_BUSY.set(false);
                }
            }
        });
        return true;
    }

    private static HttpURLConnection openApkStreamWithFallback(String primaryUrl, String fallbackUrl) throws Exception {
        String[] candidates = (!primaryUrl.isEmpty() && !fallbackUrl.isEmpty() && !primaryUrl.equals(fallbackUrl))
            ? new String[]{ primaryUrl, fallbackUrl }
            : new String[]{ !primaryUrl.isEmpty() ? primaryUrl : fallbackUrl };

        Exception lastErr = null;
        for (String url : candidates) {
            HttpURLConnection conn = null;
            try {
                conn = openConnectionFollowingRedirects(url, 5);
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    throw new IllegalStateException("HTTP " + code);
                }
                String ctype = conn.getContentType();
                if (ctype != null) {
                    String lower = ctype.toLowerCase();
                    if (lower.startsWith("text/") || lower.contains("application/json")) {
                        throw new IllegalStateException("Invalid APK response");
                    }
                }
                return conn;
            } catch (Exception e) {
                lastErr = e;
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Throwable ignored) {}
                }
            }
        }
        throw lastErr != null ? lastErr : new IllegalStateException("Download failed");
    }

    private static HttpURLConnection openConnectionFollowingRedirects(String rawUrl, int maxRedirects) throws Exception {
        String current = rawUrl;
        for (int i = 0; i <= maxRedirects; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Cache-Control", "no-store, no-cache");
            conn.setRequestProperty("User-Agent", "CbeApkUpdater/1.0");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.trim().isEmpty()) {
                    throw new IllegalStateException("Empty redirect location");
                }
                current = new URL(new URL(current), loc.trim()).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects");
    }
}
