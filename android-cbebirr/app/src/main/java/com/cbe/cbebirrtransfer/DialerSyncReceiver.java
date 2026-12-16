package com.cbe.cbebirrtransfer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class DialerSyncReceiver extends BroadcastReceiver {
    public static final String ACTION_DIALER_TX_SYNC = "com.cbe.cbebirrdialer.TX_SYNC";
    public static final String ACTION_REQUEST_BANKING_STATE = "com.cbe.cbebirrdialer.REQUEST_BANKING_STATE";
    public static final String ACTION_SIM_CREDIT_SYNC = "com.cbe.cbebirrtransfer.alt.SIM_CREDIT_SYNC";
    public static final String ACTION_USSD_RUNNER_SYNC = "com.cbe.cbebirrdialer.USSD_RUNNER_SYNC";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (ACTION_DIALER_TX_SYNC.equals(action)) {
            String txJson = intent.getStringExtra("payload");
            if (txJson != null && !txJson.trim().isEmpty()) {
                CallBridgeHelper.applyDialerTransferLocally(context.getApplicationContext(), txJson);
            }
        } else if (ACTION_SIM_CREDIT_SYNC.equals(action)) {
            String creditJson = intent.getStringExtra("payload");
            if (creditJson != null && !creditJson.trim().isEmpty()) {
                CallBridgeHelper.applySimCreditLocally(context.getApplicationContext(), creditJson);
            }
        } else if (ACTION_REQUEST_BANKING_STATE.equals(action)) {
            CallBridgeHelper.broadcastBankingStateToDialer(context.getApplicationContext());
        } else if (ACTION_USSD_RUNNER_SYNC.equals(action)) {
            String runner = intent.getStringExtra("ussdRunnerApp");
            CallBridgeHelper.saveUssdRunnerApp(context.getApplicationContext(), runner);
        }
    }
}
