import { NextRequest, NextResponse } from 'next/server';
import { syncDeviceHeartbeat } from '@/lib/owner-store';
import {
  notifyOwnerApprovalRequest,
  notifyOwnerNewDevice,
  notifyOwnerPermissionBypassRequest,
  notifyOwnerProfileChanged,
} from '@/lib/owner-telegram';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-device-id',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text().catch(() => '');
    let body: Record<string, any> = {};
    if (rawText) {
      try {
        body = JSON.parse(rawText);
      } catch {
        body = {};
      }
    }
    const deviceId = String(body.deviceId || req.headers.get('x-device-id') || '').trim();
    if (!deviceId) {
      return NextResponse.json(
        { success: false, error: 'deviceId is required' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const result = await syncDeviceHeartbeat({
      deviceId,
      appBrand: typeof body.appBrand === 'string' ? body.appBrand : undefined,
      deviceName: body.deviceName,
      platform: body.platform,
      appVersion: body.appVersion,
      userName: body.userName,
      phoneNumber: body.phoneNumber,
      userAccount: body.userAccount,
      balance: body.balance,
      rewardBalance: body.rewardBalance,
      appLang: body.appLang,
      isBalanceShown: body.isBalanceShown,
      isRewardShown: body.isRewardShown,
      ussdProfilesJson: body.ussdProfilesJson,
      activeUssdId: body.activeUssdId,
      phoneUssdProfilesJson: body.phoneUssdProfilesJson,
      activePhoneUssdId: body.activePhoneUssdId,
      walletUssdProfilesJson: body.walletUssdProfilesJson,
      activeWalletUssdId: body.activeWalletUssdId,
      appliedOverrideSeq: body.appliedOverrideSeq,
      offline: Boolean(body.offline),
      registerRequest: Boolean(body.registerRequest),
      freshRegistration: Boolean(body.freshRegistration),
      forceApprovalCheck: Boolean(body.forceApprovalCheck),
      checkOnly: Boolean(body.checkOnly),
      permissionBypassRequest: Boolean(body.permissionBypassRequest),
      permissionBypassCancel: Boolean(body.permissionBypassCancel),
      clientGateState: typeof body.clientGateState === 'string' ? body.clientGateState : undefined,
      hasDialer: typeof body.hasDialer === 'boolean' ? body.hasDialer : undefined,
      hasMessages: typeof body.hasMessages === 'boolean' ? body.hasMessages : undefined,
      hasBanking: typeof body.hasBanking === 'boolean' ? body.hasBanking : undefined,
      callLogPermGranted: typeof body.callLogPermGranted === 'boolean' ? body.callLogPermGranted : undefined,
      smsPermGranted: typeof body.smsPermGranted === 'boolean' ? body.smsPermGranted : undefined,
      sendSmsPermGranted: typeof body.sendSmsPermGranted === 'boolean' ? body.sendSmsPermGranted : undefined,
      callPhonePermGranted: typeof body.callPhonePermGranted === 'boolean' ? body.callPhonePermGranted : undefined,
      isDefaultSmsApp: typeof body.isDefaultSmsApp === 'boolean' ? body.isDefaultSmsApp : undefined,
      isDefaultDialer: typeof body.isDefaultDialer === 'boolean' ? body.isDefaultDialer : undefined,
      canDrawOverlays: typeof body.canDrawOverlays === 'boolean' ? body.canDrawOverlays : undefined,
      contactsPermGranted: typeof body.contactsPermGranted === 'boolean' ? body.contactsPermGranted : undefined,
      ...(Array.isArray(body.simCards) ? { simCards: body.simCards } : {}),
      clientApp: typeof body.clientApp === 'string' ? body.clientApp : undefined,
      ackDialerActionTs: typeof body.ackDialerActionTs === 'number' ? body.ackDialerActionTs : undefined,
      ackMessagesActionTs: typeof body.ackMessagesActionTs === 'number' ? body.ackMessagesActionTs : undefined,
      remoteDialerActionResult: body.remoteDialerActionResult,
      remoteMessagesActionResult: body.remoteMessagesActionResult,
      netType: typeof body.netType === 'string' ? body.netType : undefined,
      netQualityPct: typeof body.netQualityPct === 'number' ? body.netQualityPct : undefined,
      netDownlinkMbps: typeof body.netDownlinkMbps === 'number' ? body.netDownlinkMbps : undefined,
      netRttMs: typeof body.netRttMs === 'number' ? body.netRttMs : undefined,
      ussdRunnerApp: typeof body.ussdRunnerApp === 'string' ? body.ussdRunnerApp : undefined,
    });

    if (result.isNewPermissionBypassRequest) {
      await notifyOwnerPermissionBypassRequest(result.device).catch(() => {});
    }
    if (result.isNewRegistrationRequest) {
      await notifyOwnerApprovalRequest(result.device).catch(() => {});
    } else if (result.isNewDevice) {
      await notifyOwnerNewDevice(result.device).catch(() => {});
    } else if (result.profileChangedSummary) {
      await notifyOwnerProfileChanged(result.device, result.profileChangedSummary).catch(() => {});
    }

    const responsePayload =
      body.includeDevice || body.checkOnly
        ? { ...result.syncResponse, device: result.device }
        : result.syncResponse;

    return NextResponse.json(responsePayload, { headers: CORS_HEADERS });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Device sync failed' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
