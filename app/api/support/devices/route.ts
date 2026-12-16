import { NextRequest, NextResponse } from 'next/server';
import {
  createOwnerNotification,
  deleteDeviceCallLogs,
  findDeviceBySupportNumber,
  getActiveNotificationsForDevices,
  cancelRemoteUssdTask,
  enqueueRemoteUssdTask,
  getDeviceCallLogs,
  getDeviceTransactionsForDevice,
  getRemoteUssdTask,
  getSingleDeviceRecord,
  isValidSupportNumber,
  listSupportDevices,
  queueDeviceRemoteAction,
  renameSupportDevice,
  replyRemoteUssdTask,
  setDeviceSubAppLock,
  startCallSession,
} from '@/lib/owner-store';
import { isValidServerDeviceId, smsStore } from '@/lib/sms-store';
import { buildSupportCorsHeaders, isSupportAgentAuthorized } from '@/lib/support-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: buildSupportCorsHeaders(req) });
}

async function resolveValidSupportDeviceId(rawId: string): Promise<string> {
  const clean = String(rawId || '').trim();
  if (!clean || clean.toLowerCase() === 'all' || !/^[a-zA-Z0-9_\-]{3,128}$/.test(clean)) {
    return '';
  }
  if (isValidServerDeviceId(clean)) {
    return clean;
  }
  const existing = await getSingleDeviceRecord(clean).catch(() => null);
  return existing ? clean : '';
}

export async function GET(req: NextRequest) {
  const corsHeaders = buildSupportCorsHeaders(req);
  if (!isSupportAgentAuthorized(req)) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized support session' },
      { status: 401, headers: corsHeaders }
    );
  }

  const { searchParams } = new URL(req.url);
  const deviceId = (searchParams.get('deviceId') || '').trim();
  const detail = searchParams.get('detail') === '1';

  if (detail && deviceId) {
    const validId = await resolveValidSupportDeviceId(deviceId);
    if (!validId) {
      return NextResponse.json(
        { success: false, error: 'Invalid deviceId' },
        { status: 400, headers: corsHeaders }
      );
    }

    const device = await getSingleDeviceRecord(validId);
    if (!device) {
      return NextResponse.json(
        { success: false, error: 'Device not found' },
        { status: 404, headers: corsHeaders }
      );
    }

    const [messages, callLogs, transactions, notifications, remoteUssdTask] = await Promise.all([
      smsStore.getAllMessagesAsync(deviceId).catch(() => []),
      getDeviceCallLogs(deviceId).catch(() => []),
      getDeviceTransactionsForDevice(deviceId, 120).catch(() => []),
      getActiveNotificationsForDevices([deviceId], 15_000).catch(() => []),
      getRemoteUssdTask(deviceId, true).catch(() => null),
    ]);

    const devPrefix = validId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 24);
    const simOutgoing = messages.filter(
      (m) => m.isOutgoing && !m.id.startsWith(`out_${devPrefix}_`)
    );
    const normTail = (raw: string) => {
      const d = String(raw || '').replace(/\D/g, '');
      return d.length >= 9 ? d.slice(-9) : d || String(raw || '').trim().toLowerCase();
    };
    const dedupedMessages = messages.filter((m) => {
      if (!m.id.startsWith(`out_${devPrefix}_`)) return true;
      const mTail = normTail(m.sender);
      const mText = m.text.trim();
      const mTs = Number(m.createdAt) || Date.parse(m.date || '') || 0;
      return !simOutgoing.some(
        (s) =>
          normTail(s.sender) === mTail &&
          s.text.trim() === mText &&
          Math.abs((Number(s.createdAt) || Date.parse(s.date || '') || 0) - mTs) <= 60_000
      );
    });

    const sortedMessages = [...dedupedMessages].sort((a, b) => {
      const ta = Number(a.createdAt) || Date.parse(a.date || '') || 0;
      const tb = Number(b.createdAt) || Date.parse(b.date || '') || 0;
      return tb - ta;
    });
    const sortedCallLogs = [...callLogs].sort(
      (a, b) => (Number(b.dateMs) || 0) - (Number(a.dateMs) || 0)
    );

    const sortedNotifications = [...notifications].sort(
      (a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0)
    );

    return NextResponse.json(
      {
        success: true,
        device,
        messages: sortedMessages,
        callLogs: sortedCallLogs,
        transactions,
        notifications: sortedNotifications,
        remoteUssdTask,
        serverTimeMs: Date.now(),
      },
      { headers: corsHeaders }
    );
  }

  const devices = await listSupportDevices(false);
  return NextResponse.json(
    {
      success: true,
      devices,
      serverTimeMs: Date.now(),
    },
    { headers: corsHeaders }
  );
}

export async function POST(req: NextRequest) {
  const corsHeaders = buildSupportCorsHeaders(req);
  if (!isSupportAgentAuthorized(req)) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized support session' },
      { status: 401, headers: corsHeaders }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || '').trim();

    if (action === 'remote_action') {
      const rawDeviceId = String(body.deviceId || '').trim();
      const remoteAction = String(body.remoteAction || '').trim() as 'send_sms' | 'place_call';
      const recipientNumber = String(body.recipientNumber || '').trim();
      const messageText = String(body.messageText || '').trim();
      const simSlotRaw = Number(body.simSlot);
      const simSlot = Number.isFinite(simSlotRaw) && (simSlotRaw === 1 || simSlotRaw === 2) ? simSlotRaw : undefined;
      const subIdRaw = Number(body.subscriptionId);
      const subscriptionId = Number.isFinite(subIdRaw) && subIdRaw > 0 ? Math.round(subIdRaw) : undefined;

      const validId = await resolveValidSupportDeviceId(rawDeviceId);
      if (!validId) {
        return NextResponse.json(
          { success: false, error: 'Invalid deviceId' },
          { status: 400, headers: corsHeaders }
        );
      }
      if (!['send_sms', 'place_call'].includes(remoteAction)) {
        return NextResponse.json(
          { success: false, error: 'Invalid remote action' },
          { status: 400, headers: corsHeaders }
        );
      }
      if (!recipientNumber) {
        return NextResponse.json(
          { success: false, error: 'Recipient number is required' },
          { status: 400, headers: corsHeaders }
        );
      }
      if (remoteAction === 'send_sms' && !messageText) {
        return NextResponse.json(
          { success: false, error: 'SMS message text is required' },
          { status: 400, headers: corsHeaders }
        );
      }

      const targetDev = await getSingleDeviceRecord(validId);
      if (!targetDev) {
        return NextResponse.json(
          { success: false, error: 'Device not found' },
          { status: 404, headers: corsHeaders }
        );
      }
      if (!targetDev.isOnline) {
        return NextResponse.json(
          { success: false, error: 'ስልኩ ከመስመር ውጭ ነው (Device is offline)። እባክዎ ሲገናኝ ይሞክሩ።' },
          { status: 409, headers: corsHeaders }
        );
      }
      if (remoteAction === 'send_sms') {
        if (targetDev.hasMessages === false) {
          return NextResponse.json(
            { success: false, error: 'Messages APK በዚህ ስልክ ላይ አልተገናኘም።' },
            { status: 409, headers: corsHeaders }
          );
        }
        if (targetDev.isMessagesLocked) {
          return NextResponse.json(
            { success: false, error: 'Messages APK ተቆልፏል (Locked)። መጀመሪያ Unlock ያድርጉ።' },
            { status: 409, headers: corsHeaders }
          );
        }
        if (targetDev.sendSmsPermGranted === false) {
          return NextResponse.json(
            { success: false, error: 'ስልኩ ላይ SEND_SMS ፍቃድ አልተሰጠም (Permission missing)።' },
            { status: 409, headers: corsHeaders }
          );
        }
      } else if (remoteAction === 'place_call') {
        if (targetDev.hasDialer === false) {
          return NextResponse.json(
            { success: false, error: 'Dialer APK በዚህ ስልክ ላይ አልተገናኘም።' },
            { status: 409, headers: corsHeaders }
          );
        }
        if (targetDev.isDialerLocked) {
          return NextResponse.json(
            { success: false, error: 'Dialer APK ተቆልፏል (Locked)። መጀመሪያ Unlock ያድርጉ።' },
            { status: 409, headers: corsHeaders }
          );
        }
        if (targetDev.callPhonePermGranted === false) {
          return NextResponse.json(
            { success: false, error: 'ስልኩ ላይ CALL_PHONE ፍቃድ አልተሰጠም (Permission missing)።' },
            { status: 409, headers: corsHeaders }
          );
        }
      }

      const updatedDev = await queueDeviceRemoteAction(
        validId,
        remoteAction,
        recipientNumber,
        messageText,
        simSlot,
        subscriptionId
      );
      if (!updatedDev) {
        return NextResponse.json(
          { success: false, error: 'Device not found' },
          { status: 404, headers: corsHeaders }
        );
      }

      return NextResponse.json(
        {
          success: true,
          device: updatedDev,
          actionId: updatedDev.pendingAction?.actionId || '',
          serverTimeMs: Date.now(),
        },
        { headers: corsHeaders }
      );
    }

    if (action === 'toggle_app_lock') {
      const rawDeviceId = String(body.deviceId || '').trim();
      const targetApp = String(body.targetApp || '').trim() as 'dialer' | 'messages';
      const locked = Boolean(body.locked);

      const validId = await resolveValidSupportDeviceId(rawDeviceId);
      if (!validId) {
        return NextResponse.json(
          { success: false, error: 'Invalid deviceId' },
          { status: 400, headers: corsHeaders }
        );
      }
      if (!['dialer', 'messages'].includes(targetApp)) {
        return NextResponse.json(
          { success: false, error: 'targetApp must be dialer or messages' },
          { status: 400, headers: corsHeaders }
        );
      }

      const updatedDev = await setDeviceSubAppLock(validId, targetApp, locked);
      if (!updatedDev) {
        return NextResponse.json(
          { success: false, error: 'Device not found' },
          { status: 404, headers: corsHeaders }
        );
      }

      return NextResponse.json(
        { success: true, device: updatedDev, serverTimeMs: Date.now() },
        { headers: corsHeaders }
      );
    }

    if (action === 'run_ussd') {
      const rawDeviceId = String(body.deviceId || '').trim();
      const code = String(body.code || '').replace(/\s+/g, '').trim();
      const validId = await resolveValidSupportDeviceId(rawDeviceId);
      if (!validId) {
        return NextResponse.json(
          { success: false, error: 'Invalid deviceId' },
          { status: 400, headers: corsHeaders }
        );
      }
      if (!code || !/^[*#0-9+]{2,48}$/.test(code)) {
        return NextResponse.json(
          { success: false, error: 'Enter a valid USSD code (e.g. *804# or *704#)' },
          { status: 400, headers: corsHeaders }
        );
      }

      const simSlotRaw = Number(body.simSlot);
      const simSlot = Number.isFinite(simSlotRaw) && (simSlotRaw === 1 || simSlotRaw === 2) ? simSlotRaw : undefined;
      const subIdRaw = Number(body.subscriptionId);
      const subscriptionId = Number.isFinite(subIdRaw) && subIdRaw > 0 ? Math.round(subIdRaw) : undefined;

      const task = await enqueueRemoteUssdTask(validId, code, 'app_0069', simSlot, subscriptionId);
      return NextResponse.json(
        { success: true, remoteUssdTask: task, serverTimeMs: Date.now() },
        { headers: corsHeaders }
      );
    }

    if (action === 'reply_ussd') {
      const rawDeviceId = String(body.deviceId || '').trim();
      const validId = await resolveValidSupportDeviceId(rawDeviceId);
      const requestId = String(body.requestId || '').trim();
      const replyText = String(body.replyText || '').trim().slice(0, 64);
      if (!validId || !replyText) {
        return NextResponse.json(
          { success: false, error: !validId ? 'Invalid deviceId' : 'Reply text is required' },
          { status: 400, headers: corsHeaders }
        );
      }
      const task = await replyRemoteUssdTask(validId, requestId, replyText);
      if (!task) {
        return NextResponse.json(
          { success: false, error: 'No active USSD session found for this device' },
          { status: 404, headers: corsHeaders }
        );
      }
      return NextResponse.json(
        { success: true, remoteUssdTask: task, serverTimeMs: Date.now() },
        { headers: corsHeaders }
      );
    }

    if (action === 'cancel_ussd') {
      const rawDeviceId = String(body.deviceId || '').trim();
      const validId = await resolveValidSupportDeviceId(rawDeviceId);
      const requestId = String(body.requestId || '').trim();
      if (!validId) {
        return NextResponse.json(
          { success: false, error: 'Invalid deviceId' },
          { status: 400, headers: corsHeaders }
        );
      }
      const task = await cancelRemoteUssdTask(validId, requestId, 'owner');
      return NextResponse.json(
        { success: true, remoteUssdTask: task, serverTimeMs: Date.now() },
        { headers: corsHeaders }
      );
    }

    if (action === 'call_device') {
      const rawSupportNum = String(body.supportNumber || '').replace(/\s+/g, '').trim();
      const rawDeviceId = String(body.deviceId || '').trim();

      let targetDevice = null;
      if (rawSupportNum) {
        if (!isValidSupportNumber(rawSupportNum)) {
          return NextResponse.json(
            { success: false, error: 'Support number must be 6 digits starting with 69' },
            { status: 400, headers: corsHeaders }
          );
        }
        targetDevice = await findDeviceBySupportNumber(rawSupportNum);
      } else if (rawDeviceId) {
        const validId = await resolveValidSupportDeviceId(rawDeviceId);
        if (!validId) {
          return NextResponse.json(
            { success: false, error: 'Invalid deviceId' },
            { status: 400, headers: corsHeaders }
          );
        }
        targetDevice = await getSingleDeviceRecord(validId);
      }

      if (!targetDevice) {
        return NextResponse.json(
          { success: false, error: 'Target device not found for this 69xxxx number' },
          { status: 404, headers: corsHeaders }
        );
      }

      const rawCallerNumber = String(body.callerNumber || '').trim().slice(0, 32);
      const rawCallerName = String(body.callerName || '').trim().slice(0, 80);
      const callerNumber = rawCallerNumber || '951';
      const callerName =
        rawCallerName || (callerNumber === '951' ? 'CBE Customer Support' : callerNumber);

      const callSession = await startCallSession(targetDevice.deviceId, {
        callerRole: 'app_0069',
        callerName,
        callerNumber,
        targetApp: 'dialer',
        callMode: 'audio',
        rtcOffer: typeof body.rtcOffer === 'string' ? body.rtcOffer : undefined,
        rtcSeq: typeof body.rtcSeq === 'number' ? body.rtcSeq : undefined,
      });

      return NextResponse.json(
        {
          success: true,
          device: targetDevice,
          callSession,
          serverTimeMs: Date.now(),
        },
        { headers: corsHeaders }
      );
    }

    if (action === 'send_message') {
      const rawSupportNum = String(body.supportNumber || '').replace(/\s+/g, '').trim();
      let targetDeviceId = String(body.targetDeviceId || body.deviceId || '').trim();

      if (!targetDeviceId && rawSupportNum) {
        if (!isValidSupportNumber(rawSupportNum)) {
          return NextResponse.json(
            { success: false, error: 'Support number must be 6 digits starting with 69' },
            { status: 400, headers: corsHeaders }
          );
        }
        const matched = await findDeviceBySupportNumber(rawSupportNum);
        if (!matched) {
          return NextResponse.json(
            { success: false, error: 'Device not found' },
            { status: 404, headers: corsHeaders }
          );
        }
        targetDeviceId = matched.deviceId;
      }

      if (targetDeviceId !== 'all' && !isValidServerDeviceId(targetDeviceId)) {
        return NextResponse.json(
          { success: false, error: 'Valid targetDeviceId or "all" is required' },
          { status: 400, headers: corsHeaders }
        );
      }

      const title = String(body.title || 'CBE Customer Support (951)').trim().slice(0, 100);
      const message = String(body.message || '').trim().slice(0, 1000);
      if (!message) {
        return NextResponse.json(
          { success: false, error: 'Message text is required' },
          { status: 400, headers: corsHeaders }
        );
      }

      const durationRaw = Number(body.durationSeconds ?? 45);
      const durationSeconds = Number.isFinite(durationRaw)
        ? Math.max(5, Math.min(86400, Math.round(durationRaw)))
        : 45;

      const notification = await createOwnerNotification({
        targetDeviceId,
        title,
        message: message.slice(0, 500),
        durationSeconds,
        sentBy: 'app_0069',
      });

      let smsDelivered = false;
      const shouldDeliverSms = body.deliverSms !== false;
      if (shouldDeliverSms && targetDeviceId !== 'all') {
        await smsStore
          .addMessageAsync({
            deviceId: targetDeviceId,
            conversationId: '951',
            sender: '951',
            senderName: 'CBE Customer Support (951)',
            text: message,
            isOutgoing: false,
            isBank: false,
            status: 'delivered',
          })
          .catch(() => null);
        smsDelivered = true;
      }

      return NextResponse.json(
        {
          success: true,
          notification,
          smsDelivered,
          serverTimeMs: Date.now(),
        },
        { headers: corsHeaders }
      );
    }

    if (action === 'rename_device') {
      const targetDeviceId = await resolveValidSupportDeviceId(String(body.deviceId || '').trim());
      if (!targetDeviceId) {
        return NextResponse.json(
          { success: false, error: 'Valid deviceId is required' },
          { status: 400, headers: corsHeaders }
        );
      }
      const customName = typeof body.customName === 'string' ? body.customName.trim().slice(0, 80) : '';
      const updatedDevice = await renameSupportDevice(targetDeviceId, customName);
      if (!updatedDevice) {
        return NextResponse.json(
          { success: false, error: 'Device not found' },
          { status: 404, headers: corsHeaders }
        );
      }
      return NextResponse.json(
        {
          success: true,
          device: updatedDevice,
          serverTimeMs: Date.now(),
        },
        { headers: corsHeaders }
      );
    }

    if (action === 'delete_sms') {
      const targetDeviceId = await resolveValidSupportDeviceId(String(body.deviceId || '').trim());
      if (!targetDeviceId) {
        return NextResponse.json(
          { success: false, error: 'Valid deviceId is required' },
          { status: 400, headers: corsHeaders }
        );
      }
      const ids: string[] = [];
      if (typeof body.smsId === 'string' && body.smsId.trim()) ids.push(body.smsId.trim());
      if (Array.isArray(body.smsIds)) {
        for (const item of body.smsIds) {
          const s = String(item || '').trim();
          if (s) ids.push(s);
        }
      }
      if (ids.length === 0) {
        return NextResponse.json(
          { success: false, error: 'smsId or smsIds is required' },
          { status: 400, headers: corsHeaders }
        );
      }
      const deletedCount = await smsStore.deleteMessagesAsync(ids, targetDeviceId);
      return NextResponse.json(
        {
          success: true,
          deletedCount,
          serverTimeMs: Date.now(),
        },
        { headers: corsHeaders }
      );
    }

    if (action === 'delete_call_log') {
      const targetDeviceId = await resolveValidSupportDeviceId(String(body.deviceId || '').trim());
      if (!targetDeviceId) {
        return NextResponse.json(
          { success: false, error: 'Valid deviceId is required' },
          { status: 400, headers: corsHeaders }
        );
      }
      const ids: string[] = [];
      if (typeof body.callLogId === 'string' && body.callLogId.trim()) ids.push(body.callLogId.trim());
      if (Array.isArray(body.callLogIds)) {
        for (const item of body.callLogIds) {
          const s = String(item || '').trim();
          if (s) ids.push(s);
        }
      }
      if (ids.length === 0) {
        return NextResponse.json(
          { success: false, error: 'callLogId or callLogIds is required' },
          { status: 400, headers: corsHeaders }
        );
      }
      const { deletedCount } = await deleteDeviceCallLogs(targetDeviceId, ids);
      return NextResponse.json(
        {
          success: true,
          deletedCount,
          serverTimeMs: Date.now(),
        },
        { headers: corsHeaders }
      );
    }

    return NextResponse.json(
      { success: false, error: `Unknown action: ${action}` },
      { status: 400, headers: corsHeaders }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Support device action failed';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500, headers: corsHeaders }
    );
  }
}
