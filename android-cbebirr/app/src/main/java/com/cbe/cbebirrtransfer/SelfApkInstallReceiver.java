package com.cbe.cbebirrtransfer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

public class SelfApkInstallReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;

        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);

        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmIntent;
            if (Build.VERSION.SDK_INT >= 33) {
                confirmIntent = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
            } else {
                @SuppressWarnings("deprecation")
                Intent legacy = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                confirmIntent = legacy;
            }
            if (confirmIntent != null) {
                confirmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                SelfApkUpdater.emitState("awaiting_confirm", 100, 0L, 0L, "Confirm Update");
                try {
                    context.startActivity(confirmIntent);
                } catch (Throwable t) {
                    SelfApkUpdater.emitState("error", 0, 0L, 0L, "Unable to open installer");
                }
            }
            return;
        }

        if (status == PackageInstaller.STATUS_SUCCESS) {
            SelfApkUpdater.emitState("installed", 100, 0L, 0L, "Updated");
            return;
        }

        String errorLabel;
        if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
            errorLabel = "Update cancelled";
        } else if (status == PackageInstaller.STATUS_FAILURE_CONFLICT) {
            errorLabel = "App conflict";
        } else if (status == PackageInstaller.STATUS_FAILURE_STORAGE) {
            errorLabel = "Not enough storage";
        } else if (msg != null && !msg.trim().isEmpty()) {
            errorLabel = msg.trim();
        } else {
            errorLabel = "Install failed";
        }
        SelfApkUpdater.emitState("error", 0, 0L, 0L, errorLabel);
    }
}
