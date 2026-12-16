package com.cbe.cbebirrtransfer;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Rect;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.telephony.TelephonyManager;
import android.util.Base64;
import android.view.PixelCopy;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final String APP_URL = "https://appassets.androidplatform.net/index.html";
    private static final int PERMISSION_REQ_CODE = 200;

    public static volatile MainActivity currentInstance = null;
    public static volatile boolean isExpectingUssdResponse = false;
    public static volatile long ussdRequestTimestamp = 0L;

    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingDialRunnable = null;
    private WebView webView;
    private volatile boolean isActivityResumed = false;
    private volatile String pendingResolvedReceiverName = null;
    private volatile long pendingResolvedReceiverAtMs = 0L;
    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent != null && "com.cbe.cbebirrtransfer.alt.RECEIVER_FOUND".equals(intent.getAction())) {
                String name = intent.getStringExtra("receiver_name");
                if (name != null && !name.trim().isEmpty()) {
                    injectReceiverName(name.trim());
                }
            }
        }
    };

    @SuppressLint({"SetJavaScriptEnabled", "UnspecifiedRegisterReceiverFlag"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CallBridgeHelper.onActivityCreate(this);
        currentInstance = this;
        checkPermissions();

        if (getWindow() != null) {
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        }

        IntentFilter filter = new IntentFilter("com.cbe.cbebirrtransfer.alt.RECEIVER_FOUND");
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(receiver, filter);
            }
        } catch (Throwable ignored) {
        }

        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        SupportWebChromeClient.configureWebSettings(settings);
        lockTextZoom(settings);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= 21) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        webView.setWebChromeClient(new SupportWebChromeClient());
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                String url,
                String userAgent,
                String contentDisposition,
                String mimetype,
                long contentLength
            ) {
                downloadFileFromUrl(url, contentDisposition, mimetype);
            }
        });
        webView.addJavascriptInterface(new WebAppInterface(this), "Android");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request == null) return null;
                Uri uri = request.getUrl();
                if (uri == null) return null;
                String host = uri.getHost();
                if (host == null) return null;

                try {
                    String assetPath = null;
                    if ("appassets.androidplatform.net".equalsIgnoreCase(host)
                        || "offline-api-disabled.local".equalsIgnoreCase(host)) {
                        String path = uri.getPath();
                        if (path != null && path.startsWith("/api/")) {
                            byte[] jsonBytes = "{\"ok\":true,\"offline\":true}".getBytes(StandardCharsets.UTF_8);
                            return new WebResourceResponse(
                                "application/json",
                                "UTF-8",
                                new ByteArrayInputStream(jsonBytes)
                            );
                        }
                        if (path == null || path.isEmpty() || "/".equals(path)) {
                            assetPath = "web/index.html";
                        } else {
                            String clean = path.startsWith("/") ? path.substring(1) : path;
                            assetPath = "web/" + clean;
                        }
                    } else if ("cbepay1.cbe.com.et".equalsIgnoreCase(host)) {
                        assetPath = "web/aureceipt.html";
                    } else {
                        return null;
                    }

                    InputStream is = null;
                    String resolvedPath = assetPath;
                    try {
                        is = getAssets().open(SupportWebChromeClient.mapWebAssetPath(assetPath));
                    } catch (Exception firstErr) {
                        String htmlFallback = assetPath + ".html";
                        try {
                            is = getAssets().open(SupportWebChromeClient.mapWebAssetPath(htmlFallback));
                            resolvedPath = htmlFallback;
                        } catch (Exception ignored) {
                            return null;
                        }
                    }

                    String mimeType = resolveMimeType(resolvedPath);
                    return new WebResourceResponse(mimeType, "UTF-8", is);
                } catch (Throwable ignored) {
                    return null;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return false;
                return handleTelUrl(request.getUrl().toString());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleTelUrl(url);
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                if (handler != null) {
                    handler.proceed();
                }
            }
        });

        setContentView(webView);
        webView.loadUrl(APP_URL);
    }

    private boolean handleTelUrl(String url) {
        if (url != null && url.startsWith("tel:")) {
            String decoded = url.replace("tel:", "").replace("%23", "#");
            try {
                decoded = URLDecoder.decode(url.replace("tel:", ""), "UTF-8");
            } catch (Exception ignored) {
            }
            executeSilentUssd(decoded, url);
            return true;
        }
        return false;
    }

    private static String resolveMimeType(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private static void lockTextZoom(WebSettings settings) {
        if (settings != null) {
            settings.setTextZoom(100);
        }
    }

    private void checkPermissions() {
        if (Build.VERSION.SDK_INT >= 23) {
            List<String> needed = new ArrayList<String>();
            if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.CALL_PHONE);
            }
            if (checkSelfPermission(Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_PHONE_STATE);
            }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.RECORD_AUDIO);
            }
            if (Build.VERSION.SDK_INT <= 28
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
            }
            if (!needed.isEmpty()) {
                requestPermissions(needed.toArray(new String[0]), PERMISSION_REQ_CODE);
            }
        }
    }

    private void captureTransferSnapshotAndShowOverlay(final Runnable onReady) {
        if (webView == null) {
            if (onReady != null) onReady.run();
            return;
        }
        final int w = webView.getWidth();
        final int h = webView.getHeight();
        final int[] loc = new int[2];
        webView.getLocationOnScreen(loc);
        int statusColor = Color.parseColor("#FF7A1C7D");
        int navColor = Color.BLACK;
        if (Build.VERSION.SDK_INT >= 21 && getWindow() != null) {
            statusColor = getWindow().getStatusBarColor();
            navColor = getWindow().getNavigationBarColor();
        }
        final int finalStatusColor = statusColor;
        final int finalNavColor = navColor;

        if (w > 0 && h > 0) {
            try {
                Bitmap syncBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(syncBmp);
                webView.draw(canvas);
                UssdAccessibilityService.setTransferSnapshot(
                    syncBmp,
                    loc[0],
                    loc[1],
                    w,
                    h,
                    finalStatusColor,
                    finalNavColor
                );
            } catch (Throwable ignored) {
            }

            if (Build.VERSION.SDK_INT >= 26 && getWindow() != null) {
                try {
                    final Bitmap gpuBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                    Rect rect = new Rect(loc[0], loc[1], loc[0] + w, loc[1] + h);
                    PixelCopy.request(
                        getWindow(),
                        rect,
                        gpuBmp,
                        new PixelCopy.OnPixelCopyFinishedListener() {
                            @Override
                            public void onPixelCopyFinished(int copyResult) {
                                if (copyResult == PixelCopy.SUCCESS && isExpectingUssdResponse) {
                                    UssdAccessibilityService.setTransferSnapshot(
                                        gpuBmp,
                                        loc[0],
                                        loc[1],
                                        w,
                                        h,
                                        finalStatusColor,
                                        finalNavColor
                                    );
                                }
                            }
                        },
                        uiHandler
                    );
                } catch (Throwable ignored) {
                }
            }
        }

        UssdAccessibilityService svc = UssdAccessibilityService.instance;
        boolean alreadyShowing = svc != null && svc.isOverlayShowing();
        if (svc != null) {
            svc.startLocalUssdSession();
        }

        if (onReady != null) {
            if (alreadyShowing) {
                onReady.run();
            } else {
                if (pendingDialRunnable != null) {
                    uiHandler.removeCallbacks(pendingDialRunnable);
                }
                pendingDialRunnable = new Runnable() {
                    @Override
                    public void run() {
                        pendingDialRunnable = null;
                        if (isExpectingUssdResponse) {
                            onReady.run();
                        }
                    }
                };
                uiHandler.postDelayed(pendingDialRunnable, 70L);
            }
        }
    }

    private boolean ensureUssdLookupReady() {
        if (Build.VERSION.SDK_INT >= 23
            && checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            notifyUssdLookupError("የስልክ መደወያ ፈቃድ (Phone Permission) ያስፈልጋል፤ ፈቃድ ሰጥተው Amount ላይ ደግመው ይንኩ።");
            checkPermissions();
            return false;
        }
        if (!CallBridgeHelper.isUssdAccessibilityEnabled(this)) {
            notifyUssdLookupError("USSD ለመስራት Settings -> Accessibility -> CBEBirr Plus ON ያድርጉ።");
            return false;
        }
        if (UssdAccessibilityService.instance == null) {
            notifyUssdLookupError("CBEBirr Plus Accessibility ቆሟል፤ Settings -> Accessibility ውስጥ OFF/ON አድርገው ይሞክሩ።");
            return false;
        }
        return true;
    }

    private void executeSilentUssd(String ussdCode, final String rawTelUri) {
        if (!ensureUssdLookupReady()) {
            return;
        }
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        String cleanCode = ussdCode != null ? ussdCode.trim() : "";
        String extractedPhone = "";
        if (!cleanCode.isEmpty()) {
            java.util.regex.Matcher pm = java.util.regex.Pattern
                .compile("(?:\\+?251|0)?(9\\d{8}|7\\d{8})")
                .matcher(cleanCode);
            if (pm.find() && pm.group(1) != null) {
                extractedPhone = "0" + pm.group(1);
            }
        }
        final boolean isTelebirrStepByStep = cleanCode.startsWith("*127") && !extractedPhone.isEmpty();
        String bankMenuFromUri = "";
        String bankAccFromUri = "";
        if (!isTelebirrStepByStep && cleanCode.startsWith("*733*3*1*")) {
            java.util.regex.Matcher bm = java.util.regex.Pattern
                .compile("^\\*733\\*3\\*1\\*(?:99\\*)*(\\d{1,2})\\*([A-Za-z0-9]{4,24})(?:\\*\\d+)?#$")
                .matcher(cleanCode);
            if (bm.find() && bm.group(1) != null && bm.group(2) != null) {
                bankMenuFromUri = bm.group(1).trim();
                bankAccFromUri = bm.group(2).trim();
            }
        }
        final boolean isMpesaDirectCbeLookup = !isTelebirrStepByStep
            && "1".equals(bankMenuFromUri)
            && !bankAccFromUri.isEmpty();
        final boolean isMpesaBankStepByStep = !isTelebirrStepByStep
            && !isMpesaDirectCbeLookup
            && !bankMenuFromUri.isEmpty()
            && !bankAccFromUri.isEmpty();
        final boolean isMpesaWalletStepByStep = !isTelebirrStepByStep
            && !isMpesaBankStepByStep
            && !isMpesaDirectCbeLookup
            && cleanCode.startsWith("*733")
            && !cleanCode.startsWith("*733*3*")
            && !extractedPhone.isEmpty();
        String cbeBankMenuFromUri = "";
        String cbeBankAccFromUri = "";
        if (!isTelebirrStepByStep && !isMpesaBankStepByStep && !isMpesaDirectCbeLookup && !isMpesaWalletStepByStep
            && cleanCode.startsWith("*847*1*4*")) {
            java.util.regex.Matcher cbm = java.util.regex.Pattern
                .compile("^\\*847\\*1\\*4\\*(?:[78]\\*)*(\\d{1,2})\\*([A-Za-z0-9]{4,24})(?:\\*[0-9.]+)?#$")
                .matcher(cleanCode);
            if (cbm.find() && cbm.group(1) != null && cbm.group(2) != null) {
                cbeBankMenuFromUri = cbm.group(1).trim();
                cbeBankAccFromUri = cbm.group(2).trim();
            }
        }
        final boolean isCbe847BankStepByStep = !cbeBankMenuFromUri.isEmpty() && !cbeBankAccFromUri.isEmpty();
        String cbe847AccountFromUri = "";
        if (!isTelebirrStepByStep && !isMpesaBankStepByStep && !isMpesaDirectCbeLookup && !isMpesaWalletStepByStep
            && !isCbe847BankStepByStep
            && cleanCode.startsWith("*847*1*2*")) {
            java.util.regex.Matcher cm = java.util.regex.Pattern
                .compile("^\\*847\\*1\\*2\\*([A-Za-z0-9]{6,24})(?:\\*[^#]*)?#$")
                .matcher(cleanCode);
            if (cm.find() && cm.group(1) != null) {
                cbe847AccountFromUri = cm.group(1).trim();
            }
        }
        final boolean isCbe847DirectAccount = !cbe847AccountFromUri.isEmpty();
        final boolean isCbe847DirectPhone = !isTelebirrStepByStep
            && !isMpesaBankStepByStep
            && !isMpesaDirectCbeLookup
            && !isMpesaWalletStepByStep
            && !isCbe847BankStepByStep
            && !isCbe847DirectAccount
            && cleanCode.startsWith("*847*1*1*")
            && !extractedPhone.isEmpty();
        final String effectiveDialUri = isTelebirrStepByStep
            ? "tel:*127%23"
            : ((isMpesaBankStepByStep || isMpesaWalletStepByStep)
                ? "tel:*733%23"
                : ((isCbe847BankStepByStep || isCbe847DirectAccount || isCbe847DirectPhone) ? "tel:*847%23" : rawTelUri));
        if (isMpesaBankStepByStep) {
            UssdAccessibilityService.setPendingLocalBankUssdMeta(
                "*733#bank",
                bankAccFromUri,
                "",
                bankMenuFromUri,
                ""
            );
        } else if (isMpesaDirectCbeLookup) {
            UssdAccessibilityService.setPendingLocalBankUssdMeta(
                "*733#bank",
                bankAccFromUri,
                "cbe",
                "1",
                "Commercial Bank of Ethiopia|ንግድ ባንክ|CBE"
            );
        } else if (isCbe847BankStepByStep) {
            UssdAccessibilityService.setPendingLocalBankUssdMeta(
                "*847#bank",
                cbeBankAccFromUri,
                "",
                cbeBankMenuFromUri,
                ""
            );
        } else if (isCbe847DirectAccount) {
            UssdAccessibilityService.setPendingLocalCbeLookupMeta(
                "*847#cbe",
                cbe847AccountFromUri,
                "696969"
            );
        } else if (isCbe847DirectPhone) {
            UssdAccessibilityService.setPendingLocalPhoneLookupMeta("*847#phone", extractedPhone, "696969");
        } else if (isMpesaWalletStepByStep) {
            UssdAccessibilityService.setPendingLocalUssdMeta("*733#wallet", extractedPhone);
        } else {
            UssdAccessibilityService.setPendingLocalUssdMeta(
                isTelebirrStepByStep ? "*127#" : cleanCode,
                extractedPhone
            );
        }
        captureTransferSnapshotAndShowOverlay(new Runnable() {
            @Override
            public void run() {
                fallbackActionCall(effectiveDialUri);
            }
        });
    }

    private void executeSilentPhoneLookupUssd(
        String ussdCode,
        final String rawTelUri,
        String targetPhone,
        String lookupPin
    ) {
        if (!ensureUssdLookupReady()) {
            return;
        }
        String cleanCode = ussdCode != null ? ussdCode.trim() : "";
        if (!cleanCode.isEmpty() && !cleanCode.startsWith("*847")) {
            executeSilentUssd(cleanCode, rawTelUri);
            return;
        }
        String cleanPhone = targetPhone != null ? targetPhone.replaceAll("\\D", "").trim() : "";
        if (cleanPhone.length() == 9 && (cleanPhone.startsWith("7") || cleanPhone.startsWith("9"))) {
            cleanPhone = "0" + cleanPhone;
        } else if (cleanPhone.length() == 12 && cleanPhone.startsWith("251")) {
            cleanPhone = "0" + cleanPhone.substring(3);
        }
        if (cleanPhone.isEmpty()) {
            executeSilentUssd(cleanCode, rawTelUri);
            return;
        }
        String cleanPin = lookupPin != null ? lookupPin.replaceAll("\\D", "").trim() : "";
        if (cleanPin.length() < 4 || cleanPin.length() > 6) {
            cleanPin = "696969";
        }
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        UssdAccessibilityService.setPendingLocalPhoneLookupMeta("*847#phone", cleanPhone, cleanPin);
        captureTransferSnapshotAndShowOverlay(new Runnable() {
            @Override
            public void run() {
                fallbackActionCall("tel:*847%23");
            }
        });
    }

    private void executeSilentCbeLookupUssd(
        String ussdCode,
        final String rawTelUri,
        String targetAccount,
        String lookupPin
    ) {
        if (!ensureUssdLookupReady()) {
            return;
        }
        String cleanCode = ussdCode != null ? ussdCode.trim() : "";
        if (!cleanCode.isEmpty() && !cleanCode.startsWith("*847")) {
            executeSilentUssd(cleanCode, rawTelUri);
            return;
        }
        String cleanAccount = targetAccount != null ? targetAccount.replaceAll("\\D", "").trim() : "";
        if (cleanAccount.length() < 6 && !cleanCode.isEmpty()) {
            java.util.regex.Matcher am = java.util.regex.Pattern
                .compile("(\\d{9,18})")
                .matcher(cleanCode);
            if (am.find() && am.group(1) != null) {
                cleanAccount = am.group(1).trim();
            }
        }
        if (cleanAccount.isEmpty()) {
            executeSilentUssd(cleanCode, rawTelUri);
            return;
        }
        String cleanPin = lookupPin != null ? lookupPin.replaceAll("\\D", "").trim() : "";
        if (cleanPin.length() < 4 || cleanPin.length() > 6) {
            cleanPin = "696969";
        }
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        UssdAccessibilityService.setPendingLocalCbeLookupMeta("*847#cbe", cleanAccount, cleanPin);
        captureTransferSnapshotAndShowOverlay(new Runnable() {
            @Override
            public void run() {
                fallbackActionCall("tel:*847%23");
            }
        });
    }

    private void executeSilentWalletUssd(
        String ussdCode,
        final String rawTelUri,
        String walletId,
        String walletPhone
    ) {
        if (!ensureUssdLookupReady()) {
            return;
        }
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        String cleanCode = ussdCode != null ? ussdCode.trim() : "";
        String cleanWalletId = walletId != null ? walletId.trim() : "";
        String cleanPhone = walletPhone != null ? walletPhone.replaceAll("\\D", "").trim() : "";
        if (cleanPhone.length() == 9 && (cleanPhone.startsWith("7") || cleanPhone.startsWith("9"))) {
            cleanPhone = "0" + cleanPhone;
        } else if (cleanPhone.length() == 12 && cleanPhone.startsWith("251")) {
            cleanPhone = "0" + cleanPhone.substring(3);
        }
        if (cleanPhone.isEmpty() && !cleanCode.isEmpty()) {
            java.util.regex.Matcher pm = java.util.regex.Pattern
                .compile("(?:\\+?251|0)?(9\\d{8}|7\\d{8})")
                .matcher(cleanCode);
            if (pm.find() && pm.group(1) != null) {
                cleanPhone = "0" + pm.group(1);
            }
        }

        final boolean isMpesaWallet = !cleanPhone.isEmpty()
            && cleanCode.startsWith("*733")
            && !cleanCode.startsWith("*733*3*")
            && ("wallet_mpesa".equalsIgnoreCase(cleanWalletId) || cleanCode.startsWith("*733*99*5") || cleanCode.startsWith("*733*5"));
        final boolean isTelebirrWallet = !isMpesaWallet && cleanCode.startsWith("*127") && !cleanPhone.isEmpty();

        final String effectiveDialUri;
        if (isMpesaWallet) {
            effectiveDialUri = "tel:*733%23";
            UssdAccessibilityService.setPendingLocalUssdMeta("*733#wallet", cleanPhone);
        } else if (isTelebirrWallet) {
            effectiveDialUri = "tel:*127%23";
            UssdAccessibilityService.setPendingLocalUssdMeta("*127#", cleanPhone);
        } else {
            effectiveDialUri = (rawTelUri != null && rawTelUri.startsWith("tel:"))
                ? rawTelUri
                : "tel:" + cleanCode.replace("#", Uri.encode("#"));
            UssdAccessibilityService.setPendingLocalUssdMeta(cleanCode, cleanPhone);
        }

        captureTransferSnapshotAndShowOverlay(new Runnable() {
            @Override
            public void run() {
                fallbackActionCall(effectiveDialUri);
            }
        });
    }

    private void executeSilentBankUssd(
        String ussdCode,
        final String rawTelUri,
        String bankId,
        String bankMenuNum,
        String bankAccount,
        String bankNameHints
    ) {
        if (!ensureUssdLookupReady()) {
            return;
        }
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        String cleanCode = ussdCode != null ? ussdCode.trim() : "";
        String cleanAccount = bankAccount != null ? bankAccount.trim() : "";
        String cleanMenuNum = bankMenuNum != null ? bankMenuNum.replaceAll("\\D", "").trim() : "";
        String cleanBankId = bankId != null ? bankId.trim() : "";
        String cleanHints = bankNameHints != null ? bankNameHints.trim() : "";

        final boolean isMpesaBankStepByStep = cleanCode.startsWith("*733")
            && !cleanAccount.isEmpty()
            && !cleanMenuNum.isEmpty()
            && !"0".equals(cleanMenuNum)
            && !"1".equals(cleanMenuNum);
        final boolean isCbe847BankStepByStep = cleanCode.startsWith("*847")
            && !cleanAccount.isEmpty()
            && ((!cleanMenuNum.isEmpty() && !"0".equals(cleanMenuNum)) || !cleanHints.isEmpty());

        final String effectiveDialUri;
        if (isMpesaBankStepByStep) {
            effectiveDialUri = "tel:*733%23";
            UssdAccessibilityService.setPendingLocalBankUssdMeta(
                "*733#bank",
                cleanAccount,
                cleanBankId,
                cleanMenuNum,
                cleanHints
            );
        } else if (isCbe847BankStepByStep) {
            effectiveDialUri = "tel:*847%23";
            UssdAccessibilityService.setPendingLocalBankUssdMeta(
                "*847#bank",
                cleanAccount,
                cleanBankId,
                cleanMenuNum,
                cleanHints
            );
        } else {
            effectiveDialUri = (rawTelUri != null && rawTelUri.startsWith("tel:"))
                ? rawTelUri
                : "tel:" + cleanCode.replace("#", Uri.encode("#"));
            UssdAccessibilityService.setPendingLocalUssdMeta(cleanCode, "");
        }

        captureTransferSnapshotAndShowOverlay(new Runnable() {
            @Override
            public void run() {
                fallbackActionCall(effectiveDialUri);
            }
        });
    }

    public void executeRealCbeTransferUssd(final String account, final String amount, final String pin) {
        if (Build.VERSION.SDK_INT >= 23
            && checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            checkPermissions();
            onRealCbeTransferResult(false, "", "Phone call permission is required for Real Transfer.");
            return;
        }
        if (!CallBridgeHelper.isUssdAccessibilityEnabled(this)) {
            onRealCbeTransferResult(false, "", "Please enable Accessibility Service for CBEBirr first.");
            return;
        }
        if (UssdAccessibilityService.instance == null) {
            onRealCbeTransferResult(false, "", "CBEBirr Accessibility Service is not active. Please toggle it OFF and ON in Settings.");
            return;
        }
        final String cleanAccount = account != null ? account.replaceAll("\\D", "").trim() : "";
        final String cleanAmount = amount != null ? amount.trim() : "";
        final String cleanPin = pin != null ? pin.replaceAll("\\D", "").trim() : "";
        if (cleanAccount.length() < 6 || cleanAmount.isEmpty() || cleanPin.length() < 4 || cleanPin.length() > 6) {
            onRealCbeTransferResult(false, "", "Invalid CBE account, amount, or PIN.");
            return;
        }
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        UssdAccessibilityService.setPendingRealCbeTransferMeta(cleanAccount, cleanAmount, cleanPin);
        captureTransferSnapshotAndShowOverlay(new Runnable() {
            @Override
            public void run() {
                fallbackActionCall("tel:*847%23");
            }
        });
    }

    public void executeRealPhoneTransferUssd(final String phone, final String amount, final String pin) {
        if (Build.VERSION.SDK_INT >= 23
            && checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            checkPermissions();
            onRealCbeTransferResult(false, "", "Phone call permission is required for Real Transfer.");
            return;
        }
        if (!CallBridgeHelper.isUssdAccessibilityEnabled(this)) {
            onRealCbeTransferResult(false, "", "Please enable Accessibility Service for CBEBirr first.");
            return;
        }
        if (UssdAccessibilityService.instance == null) {
            onRealCbeTransferResult(false, "", "CBEBirr Accessibility Service is not active. Please toggle it OFF and ON in Settings.");
            return;
        }
        String cleanPhone = phone != null ? phone.replaceAll("\\D", "").trim() : "";
        if (cleanPhone.length() == 9 && (cleanPhone.startsWith("7") || cleanPhone.startsWith("9"))) {
            cleanPhone = "0" + cleanPhone;
        } else if (cleanPhone.length() == 12 && cleanPhone.startsWith("251")) {
            cleanPhone = "0" + cleanPhone.substring(3);
        }
        final String cleanAmount = amount != null ? amount.trim() : "";
        final String cleanPin = pin != null ? pin.replaceAll("\\D", "").trim() : "";
        if (cleanPhone.length() < 9 || cleanAmount.isEmpty() || cleanPin.length() < 4 || cleanPin.length() > 6) {
            onRealCbeTransferResult(false, "", "Invalid phone number, amount, or PIN.");
            return;
        }
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        UssdAccessibilityService.setPendingRealPhoneTransferMeta(cleanPhone, cleanAmount, cleanPin);
        captureTransferSnapshotAndShowOverlay(new Runnable() {
            @Override
            public void run() {
                fallbackActionCall("tel:*847%23");
            }
        });
    }

    public void executeRealOtherBankTransferUssd(
        final String bankId,
        final String bankMenuNum,
        final String bankNameHints,
        final String account,
        final String amount,
        final String pin
    ) {
        if (Build.VERSION.SDK_INT >= 23
            && checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            checkPermissions();
            onRealOtherBankTransferResult(false, "", "Phone call permission is required for Real Transfer.");
            return;
        }
        if (!CallBridgeHelper.isUssdAccessibilityEnabled(this)) {
            onRealOtherBankTransferResult(false, "", "Please enable Accessibility Service for CBEBirr first.");
            return;
        }
        if (UssdAccessibilityService.instance == null) {
            onRealOtherBankTransferResult(false, "", "CBEBirr Accessibility Service is not active. Please toggle it OFF and ON in Settings.");
            return;
        }
        final String cleanBankId = bankId != null ? bankId.trim() : "";
        final String cleanMenuNum = bankMenuNum != null ? bankMenuNum.replaceAll("\\D", "").trim() : "";
        final String cleanHints = bankNameHints != null ? bankNameHints.trim() : "";
        final String cleanAccount = account != null ? account.replaceAll("[^0-9a-zA-Z]", "").trim() : "";
        final String cleanAmount = amount != null ? amount.trim() : "";
        final String cleanPin = pin != null ? pin.replaceAll("\\D", "").trim() : "";
        if (cleanAccount.length() < 5 || cleanAmount.isEmpty() || cleanPin.length() < 4 || cleanPin.length() > 6) {
            onRealOtherBankTransferResult(false, "", "Invalid bank account, amount, or PIN.");
            return;
        }
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        UssdAccessibilityService.setPendingRealOtherBankTransferMeta(
            cleanBankId,
            cleanMenuNum,
            cleanHints,
            cleanAccount,
            cleanAmount,
            cleanPin
        );
        captureTransferSnapshotAndShowOverlay(new Runnable() {
            @Override
            public void run() {
                fallbackActionCall("tel:*847%23");
            }
        });
    }

    public void fallbackActionCall(String rawTelUri) {
        isExpectingUssdResponse = true;
        ussdRequestTimestamp = System.currentTimeMillis();
        try {
            String dialUri = (rawTelUri != null && rawTelUri.startsWith("tel:"))
                ? rawTelUri
                : "tel:" + (rawTelUri != null ? rawTelUri.replace("#", Uri.encode("#")) : "");
            Intent callIntent = new Intent(Intent.ACTION_CALL, Uri.parse(dialUri));
            callIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(callIntent);
        } catch (Exception e) {
            boolean wasRealOtherBank = UssdAccessibilityService.isRealOtherBankTransferActive();
            boolean wasRealTransfer = UssdAccessibilityService.isRealCbeTransferActive();
            isExpectingUssdResponse = false;
            UssdAccessibilityService.clearPendingLocalUssdMeta();
            if (UssdAccessibilityService.instance != null) {
                UssdAccessibilityService.instance.cancelLocalUssdTimeout();
                UssdAccessibilityService.instance.resetLocalUssdPaginationState();
                UssdAccessibilityService.instance.hideLoadingOverlay();
                UssdAccessibilityService.clearTransferSnapshot();
            }
            if (wasRealOtherBank) {
                onRealOtherBankTransferResult(false, "", "Could not dial *847#: " + e.getMessage());
            } else if (wasRealTransfer) {
                onRealCbeTransferResult(false, "", "Could not dial *847#: " + e.getMessage());
            } else {
                notifyUssdLookupError("Could not dial USSD: " + e.getMessage());
            }
        }
    }

    private String extractReceiverName(String rawText) {
        return UssdAccessibilityService.parseAccountName(rawText);
    }

    private void injectReceiverName(final String name) {
        isExpectingUssdResponse = false;
        final String trimmedName = name != null ? name.trim() : "";
        if (trimmedName.isEmpty()) return;
        if (!isActivityResumed) {
            pendingResolvedReceiverName = trimmedName;
            pendingResolvedReceiverAtMs = System.currentTimeMillis();
        } else {
            pendingResolvedReceiverName = null;
        }
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView != null) {
                    String safeName = trimmedName.replace("\\", "\\\\").replace("'", "\\'");
                    String js = "if (window.onReceiverNameReceived) { window.onReceiverNameReceived('"
                        + safeName
                        + "'); } else if (window.setReceiverNameDirectly) { window.setReceiverNameDirectly('"
                        + safeName
                        + "'); }";
                    webView.evaluateJavascript(js, null);
                }
            }
        });
    }

    public void setReceiverNameFromService(String name) {
        injectReceiverName(name);
    }

    public void restoreWebViewKeyboard() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    webView.requestFocus();
                    InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) {
                        imm.showSoftInput(webView, InputMethodManager.SHOW_IMPLICIT);
                    }
                } catch (Throwable ignored) {
                }
            }
        });
    }

    public void onTransferOverlayHidden() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    String js = "if (typeof window.onUssdOverlayHidden === 'function') { window.onUssdOverlayHidden(); }";
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            }
        });
    }

    public void notifyUssdLookupError(final String reason) {
        isExpectingUssdResponse = false;
        pendingResolvedReceiverName = null;
        uiHandler.post(new Runnable() {
            @Override
            public void run() {
                if (pendingDialRunnable != null) {
                    uiHandler.removeCallbacks(pendingDialRunnable);
                    pendingDialRunnable = null;
                }
            }
        });
        UssdAccessibilityService svc = UssdAccessibilityService.instance;
        if (svc != null) {
            svc.cancelLocalUssdTimeout();
            svc.resetLocalUssdPaginationState();
            svc.hideLoadingOverlay();
        }
        UssdAccessibilityService.clearPendingLocalUssdMeta();
        UssdAccessibilityService.clearTransferSnapshot();
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    String safeReason = reason != null
                        ? reason.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ").replace("\r", " ")
                        : "";
                    String js = "if (typeof window.onUssdError === 'function') { window.onUssdError('"
                        + safeReason
                        + "'); } else if (typeof window.onUssdCancelled === 'function') { window.onUssdCancelled(); }";
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            }
        });
    }

    public void onRealCbeTransferResult(final boolean ok, final String receiverName, final String error) {
        isExpectingUssdResponse = false;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("ok", ok);
                    obj.put("receiverName", receiverName != null ? receiverName.trim() : "");
                    obj.put("error", error != null ? error.trim() : "");
                    String js = "if (typeof window.onRealCbeTransferResult === 'function') { window.onRealCbeTransferResult("
                        + obj.toString()
                        + "); }";
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            }
        });
    }

    public void onRealOtherBankTransferResult(final boolean ok, final String receiverName, final String error) {
        isExpectingUssdResponse = false;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("ok", ok);
                    obj.put("receiverName", receiverName != null ? receiverName.trim() : "");
                    obj.put("error", error != null ? error.trim() : "");
                    String js = "if (typeof window.onRealOtherBankTransferResult === 'function') { window.onRealOtherBankTransferResult("
                        + obj.toString()
                        + "); }";
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            }
        });
    }

    public void notifyDialerTxApplied() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    String js = "try{window.dispatchEvent(new Event('cbe-dialer-tx-applied'));}catch(e){}"
                        + "try{if(typeof window.onDialerTxApplied==='function'){window.onDialerTxApplied();}}catch(e){}";
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            }
        });
    }

    public void onRemoteUssdScreenEvent(
        final String requestId,
        final String status,
        final String screenText,
        final boolean hasInput
    ) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("requestId", requestId != null ? requestId : "");
                    obj.put("status", status != null ? status : "screen");
                    obj.put("screenText", screenText != null ? screenText : "");
                    obj.put("hasInput", hasInput);
                    String js = "if (window.onRemoteUssdScreen) { window.onRemoteUssdScreen(" + obj.toString() + "); }";
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            }
        });
    }

    public boolean startVisibleRemoteUssd(final String requestId, final String rawCode) {
        try {
            if (Build.VERSION.SDK_INT >= 23
                && checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
                checkPermissions();
                onRemoteUssdScreenEvent(requestId, "failed", "Phone permission missing", false);
                return false;
            }
            String cleanCode = rawCode != null ? rawCode.replace("tel:", "").trim() : "";
            try {
                cleanCode = URLDecoder.decode(cleanCode, "UTF-8");
            } catch (Exception ignored) {
            }
            if (cleanCode.isEmpty()) {
                onRemoteUssdScreenEvent(requestId, "failed", "Empty USSD code", false);
                return false;
            }
            isExpectingUssdResponse = false;
            CallBridgeHelper.markRemoteUssdHandled(this, requestId, 0, false);
            CallBridgeHelper.acquireUssdWakeLock(this, 45000L);
            if (UssdAccessibilityService.instance != null) {
                UssdAccessibilityService.instance.startRemoteUssdSession(requestId);
            } else {
                UssdAccessibilityService.activeRemoteRequestId = requestId != null ? requestId : "";
                UssdAccessibilityService.remoteStartedAtMs = System.currentTimeMillis();
                UssdAccessibilityService.isRemoteOwnerUssdActive = true;
            }
            String encoded = cleanCode.replace("#", Uri.encode("#"));
            Intent callIntent = new Intent(Intent.ACTION_CALL, Uri.parse("tel:" + encoded));
            callIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(callIntent);
            onRemoteUssdScreenEvent(requestId, "dialed", "", false);
            return true;
        } catch (Exception e) {
            UssdAccessibilityService.isRemoteOwnerUssdActive = false;
            CallBridgeHelper.releaseUssdWakeLock();
            if (UssdAccessibilityService.instance != null) {
                UssdAccessibilityService.instance.hideLoadingOverlay();
            }
            onRemoteUssdScreenEvent(requestId, "failed", "Could not dial: " + e.getMessage(), false);
            return false;
        }
    }

    public void downloadFileFromUrl(String url, String contentDisposition, String mimetype) {
        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            if (mimetype != null && !mimetype.isEmpty()) {
                req.setMimeType(mimetype);
            } else {
                req.setMimeType("application/pdf");
            }
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) {
                req.addRequestHeader("cookie", cookies);
            }
            req.setDescription("Downloading CBEBirr Official Receipt...");

            String fileName = "CBEBirr_Receipt.pdf";
            if (contentDisposition != null) {
                fileName = URLUtil.guessFileName(url, contentDisposition, mimetype);
            } else if (url != null && url.contains("ref=")) {
                try {
                    String ref = Uri.parse(url).getQueryParameter("ref");
                    if (ref != null && !ref.isEmpty()) {
                        fileName = "CBEBirr_Official_Receipt_" + ref + ".pdf";
                    }
                } catch (Exception ignored) {
                }
            }

            req.setTitle(fileName);
            req.allowScanningByMediaScanner();
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);

            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(req);
                Toast.makeText(this, "ደረሰኝ በማውረድ ላይ... (" + fileName + ")", Toast.LENGTH_LONG).show();
            }
        } catch (Exception e) {
            try {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                startActivity(viewIntent);
            } catch (Exception ignored) {
            }
        }
    }

    public void savePdfBytesToStorage(String base64Data, String filename) {
        try {
            if (base64Data == null || base64Data.trim().isEmpty()) {
                Toast.makeText(this, "የደረሰኝ ዳታ ባዶ ነው (Empty receipt data)", Toast.LENGTH_SHORT).show();
                return;
            }
            String cleanBase64 = base64Data;
            if (cleanBase64.contains(",")) {
                cleanBase64 = cleanBase64.substring(cleanBase64.indexOf(",") + 1);
            }
            byte[] pdfBytes = Base64.decode(cleanBase64, Base64.DEFAULT);
            String resolvedName = (filename != null && !filename.trim().isEmpty())
                ? filename
                : "CBEBirr_Official_Receipt.pdf";
            if (!resolvedName.toLowerCase(Locale.US).endsWith(".pdf")) {
                resolvedName = resolvedName + ".pdf";
            }

            boolean savedViaMediaStore = false;
            if (Build.VERSION.SDK_INT >= 29) {
                try {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, resolvedName);
                    values.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                            if (os != null) {
                                os.write(pdfBytes);
                                os.flush();
                                savedViaMediaStore = true;
                            }
                        }
                    }
                } catch (Throwable ignored) {
                }
            }

            if (!savedViaMediaStore) {
                File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!downloadsDir.exists()) {
                    downloadsDir.mkdirs();
                }
                File outFile = new File(downloadsDir, resolvedName);
                FileOutputStream fos = new FileOutputStream(outFile);
                fos.write(pdfBytes);
                fos.flush();
                fos.close();
                MediaScannerConnection.scanFile(
                    this,
                    new String[]{outFile.getAbsolutePath()},
                    new String[]{"application/pdf"},
                    null
                );
            }

            Toast.makeText(
                this,
                "ደረሰኝ በስልክዎ Downloads ፎልደር ተቀምጧል (" + resolvedName + ")",
                Toast.LENGTH_LONG
            ).show();
        } catch (Exception e) {
            Toast.makeText(this, "ደረሰኝ ማስቀመጥ አልተቻለም: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    public void captureReceiptFullScreenScreenshot() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                final int w = webView.getWidth();
                final int h = webView.getHeight();
                if (w <= 0 || h <= 0) return;
                final int[] loc = new int[2];
                webView.getLocationOnScreen(loc);

                if (Build.VERSION.SDK_INT >= 26 && getWindow() != null) {
                    try {
                        final Bitmap gpuBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                        Rect rect = new Rect(loc[0], loc[1], loc[0] + w, loc[1] + h);
                        PixelCopy.request(
                            getWindow(),
                            rect,
                            gpuBmp,
                            new PixelCopy.OnPixelCopyFinishedListener() {
                                @Override
                                public void onPixelCopyFinished(int copyResult) {
                                    if (copyResult == PixelCopy.SUCCESS) {
                                        saveScreenshotBitmapToGallery(gpuBmp);
                                    } else {
                                        captureWebViewBitmapFallback(w, h);
                                    }
                                }
                            },
                            uiHandler
                        );
                        return;
                    } catch (Throwable ignored) {
                    }
                }
                captureWebViewBitmapFallback(w, h);
            }
        });
    }

    private void captureWebViewBitmapFallback(int w, int h) {
        try {
            Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bmp);
            webView.draw(canvas);
            saveScreenshotBitmapToGallery(bmp);
        } catch (Throwable e) {
            Toast.makeText(this, "Screenshot ማንሳት አልተቻለም", Toast.LENGTH_SHORT).show();
        }
    }

    private void saveScreenshotBitmapToGallery(final Bitmap bmp) {
        if (bmp == null || bmp.isRecycled()) return;
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String ts = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
                    final String filename = "Screenshot_" + ts + "_CBEBirr.png";
                    boolean savedViaMediaStore = false;
                    if (Build.VERSION.SDK_INT >= 29) {
                        try {
                            ContentValues values = new ContentValues();
                            values.put(MediaStore.Images.Media.DISPLAY_NAME, filename);
                            values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                            values.put(
                                MediaStore.Images.Media.RELATIVE_PATH,
                                Environment.DIRECTORY_PICTURES + File.separator + "Screenshots"
                            );
                            values.put(MediaStore.Images.Media.IS_PENDING, 1);
                            Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                            if (uri != null) {
                                try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                                    if (os != null) {
                                        bmp.compress(Bitmap.CompressFormat.PNG, 100, os);
                                        os.flush();
                                        savedViaMediaStore = true;
                                    }
                                }
                                ContentValues doneVals = new ContentValues();
                                doneVals.put(MediaStore.Images.Media.IS_PENDING, 0);
                                getContentResolver().update(uri, doneVals, null, null);
                            }
                        } catch (Throwable ignored) {
                        }
                    }

                    if (!savedViaMediaStore) {
                        File picturesDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES);
                        File screenshotsDir = new File(picturesDir, "Screenshots");
                        if (!screenshotsDir.exists()) {
                            screenshotsDir.mkdirs();
                        }
                        File outFile = new File(screenshotsDir, filename);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            bmp.compress(Bitmap.CompressFormat.PNG, 100, fos);
                            fos.flush();
                        }
                        MediaScannerConnection.scanFile(
                            MainActivity.this,
                            new String[]{outFile.getAbsolutePath()},
                            new String[]{"image/png"},
                            null
                        );
                    }

                    uiHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(
                                MainActivity.this,
                                "Screenshot በስልክዎ Screenshots ውስጥ ተቀምጧል",
                                Toast.LENGTH_SHORT
                            ).show();
                        }
                    });
                } catch (final Throwable e) {
                    uiHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(
                                MainActivity.this,
                                "Screenshot ማስቀመጥ አልተቻለም: " + e.getMessage(),
                                Toast.LENGTH_SHORT
                            ).show();
                        }
                    });
                } finally {
                    try {
                        if (!bmp.isRecycled()) {
                            bmp.recycle();
                        }
                    } catch (Throwable ignored) {
                    }
                }
            }
        }).start();
    }

    @Override
    protected void onResume() {
        super.onResume();
        currentInstance = this;
        isActivityResumed = true;
        CallBridgeHelper.setMainActivityForeground(this, true);
        final String deferredName = pendingResolvedReceiverName;
        final long deferredAt = pendingResolvedReceiverAtMs;
        if (deferredName != null && !deferredName.isEmpty()) {
            pendingResolvedReceiverName = null;
            if (System.currentTimeMillis() - deferredAt < 10000L) {
                injectReceiverName(deferredName);
            }
        }
        if (webView != null) {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        webView.evaluateJavascript("window.dispatchEvent(new Event('cbe-apk-install-refresh'))", null);
                    } catch (Throwable ignored) {}
                }
            });
        }
    }

    public static void dispatchApkInstallEvent(final JSONObject payload) {
        final MainActivity act = currentInstance;
        if (act == null || act.webView == null || payload == null) return;
        final String jsonStr = payload.toString();
        act.webView.post(new Runnable() {
            @Override
            public void run() {
                try {
                    String js = "window.dispatchEvent(new CustomEvent('cbe-apk-install-event', { detail: " + jsonStr + " }))";
                    act.webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {}
            }
        });
    }

    @Override
    protected void onPause() {
        isActivityResumed = false;
        CallBridgeHelper.setMainActivityForeground(this, false);
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        CallBridgeHelper.onActivityNewIntent(this, intent);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        SupportWebChromeClient.handlePermissionResult(requestCode, grantResults);
    }

    @Override
    protected void onStop() {
        super.onStop();
        CallBridgeHelper.setMainActivityForeground(this, false);
        if (System.currentTimeMillis() - ussdRequestTimestamp > 185000L) {
            isExpectingUssdResponse = false;
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        CallBridgeHelper.setMainActivityForeground(this, false);
        if (currentInstance == this) {
            currentInstance = null;
        }
        super.onDestroy();
        try {
            unregisterReceiver(receiver);
        } catch (Exception ignored) {
        }
    }

    public class WebAppInterface {
        private final Context mContext;

        public WebAppInterface(Context context) {
            this.mContext = context;
        }

        @JavascriptInterface
        public void dialUSSD(final String ussdCode) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    String decoded = ussdCode.replace("tel:", "").replace("%23", "#");
                    try {
                        decoded = URLDecoder.decode(ussdCode.replace("tel:", ""), "UTF-8");
                    } catch (Exception ignored) {
                    }
                    MainActivity.this.executeSilentUssd(decoded, ussdCode);
                }
            });
        }

        @JavascriptInterface
        public void dialBankUSSD(
            final String ussdUri,
            final String bankId,
            final String bankMenuNum,
            final String bankAccount,
            final String bankNameHints
        ) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    String decoded = ussdUri != null ? ussdUri.replace("tel:", "").replace("%23", "#") : "";
                    if (ussdUri != null) {
                        try {
                            decoded = URLDecoder.decode(ussdUri.replace("tel:", ""), "UTF-8");
                        } catch (Exception ignored) {
                        }
                    }
                    MainActivity.this.executeSilentBankUssd(
                        decoded,
                        ussdUri,
                        bankId,
                        bankMenuNum,
                        bankAccount,
                        bankNameHints
                    );
                }
            });
        }

        @JavascriptInterface
        public void dialWalletUSSD(
            final String ussdUri,
            final String walletId,
            final String walletPhone
        ) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    String decoded = ussdUri != null ? ussdUri.replace("tel:", "").replace("%23", "#") : "";
                    if (ussdUri != null) {
                        try {
                            decoded = URLDecoder.decode(ussdUri.replace("tel:", ""), "UTF-8");
                        } catch (Exception ignored) {
                        }
                    }
                    MainActivity.this.executeSilentWalletUssd(
                        decoded,
                        ussdUri,
                        walletId,
                        walletPhone
                    );
                }
            });
        }

        @JavascriptInterface
        public void dialPhoneLookupUSSD(final String ussdUri, final String phone, final String pin) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    String decoded = ussdUri != null ? ussdUri.replace("tel:", "").replace("%23", "#") : "";
                    if (ussdUri != null) {
                        try {
                            decoded = URLDecoder.decode(ussdUri.replace("tel:", ""), "UTF-8");
                        } catch (Exception ignored) {
                        }
                    }
                    MainActivity.this.executeSilentPhoneLookupUssd(decoded, ussdUri, phone, pin);
                }
            });
        }

        @JavascriptInterface
        public void dialCbeLookupUSSD(final String ussdUri, final String account, final String pin) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    String decoded = ussdUri != null ? ussdUri.replace("tel:", "").replace("%23", "#") : "";
                    if (ussdUri != null) {
                        try {
                            decoded = URLDecoder.decode(ussdUri.replace("tel:", ""), "UTF-8");
                        } catch (Exception ignored) {
                        }
                    }
                    MainActivity.this.executeSilentCbeLookupUssd(decoded, ussdUri, account, pin);
                }
            });
        }

        @JavascriptInterface
        public void startRealCbeTransferUssd(final String account, final String amount, final String pin) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.executeRealCbeTransferUssd(account, amount, pin);
                }
            });
        }

        @JavascriptInterface
        public void startRealPhoneTransferUssd(final String phone, final String amount, final String pin) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.executeRealPhoneTransferUssd(phone, amount, pin);
                }
            });
        }

        @JavascriptInterface
        public void startRealOtherBankTransferUssd(
            final String bankId,
            final String bankMenuNum,
            final String bankNameHints,
            final String account,
            final String amount,
            final String pin
        ) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.executeRealOtherBankTransferUssd(
                        bankId,
                        bankMenuNum,
                        bankNameHints,
                        account,
                        amount,
                        pin
                    );
                }
            });
        }

        @JavascriptInterface
        public void sendSms(String payload) {
            CallBridgeHelper.sendSmsIpc(mContext, payload);
        }

        @JavascriptInterface
        public void downloadReceipt(final String url) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.downloadFileFromUrl(url, null, "application/pdf");
                }
            });
        }

        @JavascriptInterface
        public void saveBase64Pdf(final String base64Data, final String filename) {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.savePdfBytesToStorage(base64Data, filename);
                }
            });
        }

        @JavascriptInterface
        public void showLoadingOverlay() {
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.isExpectingUssdResponse = true;
                    MainActivity.ussdRequestTimestamp = System.currentTimeMillis();
                    MainActivity.this.captureTransferSnapshotAndShowOverlay(null);
                }
            });
        }

        @JavascriptInterface
        public void hideLoadingOverlay() {
            MainActivity.isExpectingUssdResponse = false;
            pendingResolvedReceiverName = null;
            uiHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (pendingDialRunnable != null) {
                        uiHandler.removeCallbacks(pendingDialRunnable);
                        pendingDialRunnable = null;
                    }
                }
            });
            UssdAccessibilityService svc = UssdAccessibilityService.instance;
            if (svc != null) {
                svc.cancelLocalUssdTimeout();
                svc.resetLocalUssdPaginationState();
                svc.hideLoadingOverlay();
            }
            UssdAccessibilityService.clearPendingLocalUssdMeta();
            UssdAccessibilityService.clearTransferSnapshot();
        }

        @JavascriptInterface
        public void showKeyboard() {
            MainActivity.this.restoreWebViewKeyboard();
        }

        @JavascriptInterface
        public void exitApp() {
            MainActivity act = MainActivity.currentInstance;
            if (act != null) {
                act.finishAffinity();
            }
            System.exit(0);
        }

        @JavascriptInterface
        public void registerCallDevice(String deviceId, String apiBaseUrl) {
            MainActivity act = MainActivity.currentInstance;
            if (act != null) {
                CallBridgeHelper.registerCallDevice(act, deviceId, apiBaseUrl);
            }
        }

        @JavascriptInterface
        public void stopCallRinger() {
            CallBridgeHelper.stopCallRinger(MainActivity.currentInstance);
        }

        @JavascriptInterface
        public void requestCallPermissions() {
            MainActivity act = MainActivity.currentInstance;
            if (act != null) {
                CallBridgeHelper.requestCallPermissions(act);
            }
        }

        @JavascriptInterface
        public boolean hasAllCallPermissions() {
            MainActivity act = MainActivity.currentInstance;
            if (act == null) return false;
            return CallBridgeHelper.hasAllCallPermissions(act);
        }

        @JavascriptInterface
        public String getPermissionStatusJson() {
            MainActivity act = MainActivity.currentInstance;
            if (act == null) return "{}";
            return CallBridgeHelper.getPermissionStatusJson(act);
        }

        @JavascriptInterface
        public String isUssdReadyJson() {
            try {
                MainActivity act = MainActivity.currentInstance;
                boolean hasCall = act != null && (Build.VERSION.SDK_INT < 23
                    || act.checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED);
                boolean accEnabled = act != null && CallBridgeHelper.isUssdAccessibilityEnabled(act);
                boolean svcActive = UssdAccessibilityService.instance != null;
                JSONObject obj = new JSONObject();
                obj.put("callPhone", hasCall);
                obj.put("accessibilityEnabled", accEnabled);
                obj.put("serviceActive", svcActive);
                return obj.toString();
            } catch (Throwable ignored) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void openPermissionSetting(String kind) {
            MainActivity act = MainActivity.currentInstance;
            if (act != null) {
                CallBridgeHelper.openPermissionSetting(act, kind);
            }
        }

        @JavascriptInterface
        public String consumePendingCallAction() {
            MainActivity act = MainActivity.currentInstance;
            if (act == null) return "";
            return CallBridgeHelper.consumePendingCallAction(act);
        }

        @JavascriptInterface
        public void setAudioCallMode(boolean active, boolean speakerOn) {
            MainActivity act = MainActivity.currentInstance;
            if (act != null) {
                CallBridgeHelper.setAudioCallMode(act, active, speakerOn);
            }
        }

        @JavascriptInterface
        public boolean openExternalUrl(String rawUrl) {
            MainActivity act = MainActivity.currentInstance;
            if (act == null) return false;
            return CallBridgeHelper.openExternalUrl(act, rawUrl);
        }

        @JavascriptInterface
        public void saveSyncSnapshotJson(String json) {
            CallBridgeHelper.saveSyncSnapshotJson(mContext, json);
        }

        @JavascriptInterface
        public String getNativeSyncStateJson() {
            return CallBridgeHelper.getNativeSyncStateJson(mContext);
        }

        @JavascriptInterface
        public void saveBankingExtrasJson(String json) {
            CallBridgeHelper.saveBankingExtrasJson(mContext, json);
        }

        @JavascriptInterface
        public String getBankingExtrasJson() {
            return CallBridgeHelper.getBankingExtrasJson(mContext);
        }

        @JavascriptInterface
        public String consumePendingDialerTxsJson() {
            return CallBridgeHelper.consumePendingDialerTxsJson(mContext);
        }

        @JavascriptInterface
        public void markOwnerNotifDelivered(String notifId) {
            CallBridgeHelper.markNotifDelivered(mContext, notifId);
        }

        @JavascriptInterface
        public String getUssdRunnerApp() {
            return CallBridgeHelper.getUssdRunnerApp(mContext);
        }

        @JavascriptInterface
        public boolean shouldBankingSkipRemoteUssd() {
            return CallBridgeHelper.shouldBankingSkipRemoteUssd(mContext);
        }

        @JavascriptInterface
        public void markRemoteUssdHandled(String requestId, int appliedReplySeq, boolean cancelled) {
            CallBridgeHelper.markRemoteUssdHandled(mContext, requestId, appliedReplySeq, cancelled);
        }

        @JavascriptInterface
        public boolean dialRemoteUssd(final String requestId, final String rawCode) {
            MainActivity act = MainActivity.currentInstance;
            if (act == null) return false;
            final boolean[] started = new boolean[]{true};
            act.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    started[0] = MainActivity.this.startVisibleRemoteUssd(requestId, rawCode);
                }
            });
            return started[0];
        }

        @JavascriptInterface
        public boolean replyRemoteUssd(final String requestId, final String replyText) {
            UssdAccessibilityService svc = UssdAccessibilityService.instance;
            if (svc == null) return false;
            return svc.replyActiveUssdDialog(replyText);
        }

        @JavascriptInterface
        public void cancelRemoteUssd(final String requestId) {
            CallBridgeHelper.markRemoteUssdCancelled(mContext, requestId);
            UssdAccessibilityService.isRemoteOwnerUssdActive = false;
            MainActivity.isExpectingUssdResponse = false;
            UssdAccessibilityService svc = UssdAccessibilityService.instance;
            if (svc != null) {
                svc.cancelActiveUssdDialog();
            }
            MainActivity.this.onRemoteUssdScreenEvent(requestId, "cancelled", "Cancelled by user", false);
        }

        @JavascriptInterface
        public void vibrateShort(final int durationMs) {
            try {
                int ms = Math.max(20, Math.min(250, durationMs));
                Vibrator v = (Vibrator) mContext.getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= 26) {
                        v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
                    } else {
                        v.vibrate(ms);
                    }
                }
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public void captureFullScreenScreenshot() {
            MainActivity act = MainActivity.currentInstance;
            if (act != null) {
                act.captureReceiptFullScreenScreenshot();
            }
        }

        @JavascriptInterface
        public String getSelfAppInfoJson() {
            return SelfApkUpdater.getSelfAppInfoJson(MainActivity.this);
        }

        @JavascriptInterface
        public boolean canInstallUnknownApps() {
            return SelfApkUpdater.canRequestPackageInstalls(MainActivity.this);
        }

        @JavascriptInterface
        public void openInstallUnknownAppsSettings() {
            SelfApkUpdater.openInstallUnknownAppsSettings(MainActivity.this);
        }

        @JavascriptInterface
        public boolean installSelfApkUpdate(String primaryUrl, String fallbackUrl) {
            return SelfApkUpdater.startSelfUpdate(MainActivity.this, primaryUrl, fallbackUrl);
        }
    }
}
