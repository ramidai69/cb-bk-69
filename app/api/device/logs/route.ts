import { NextRequest, NextResponse } from 'next/server';
import { DialerCallLogEntry } from '@/lib/owner-types';
import { saveDeviceCallLogs, syncDeviceHeartbeat, upsertRemoteCallLogEntry } from '@/lib/owner-store';
import { isValidServerDeviceId, smsStore } from '@/lib/sms-store';

export const dynamic = 'force-dynamic';

function buildSupportCorsHeaders(req: NextRequest): Record<string, string> {
  const origin = (req.headers.get('origin') || '').trim();
  let allowedOrigin = '';
  if (origin) {
    try {
      const host = new URL(origin).hostname.toLowerCase();
      const appUrlHost = (() => {
        try {
          const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim();
          return appUrl ? new URL(appUrl).hostname.toLowerCase() : '';
        } catch {
          return '';
        }
      })();
      if (
        host === 'appassets.androidplatform.net' ||
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host.endsWith('.run.app') ||
        host.endsWith('.vercel.app') ||
        host.endsWith('.netlify.app') ||
        (appUrlHost && host === appUrlHost)
      ) {
        allowedOrigin = origin;
      }
    } catch {
      allowedOrigin = '';
    }
  }
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-owner-pin, x-device-id',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (allowedOrigin) headers['Access-Control-Allow-Origin'] = allowedOrigin;
  return headers;
}

function sanitizePart(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .trim()
    .slice(0, maxLen);
}

function normalizePhoneTail(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return digits || String(raw || '').trim().toLowerCase();
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: buildSupportCorsHeaders(req) });
}

export async function POST(req: NextRequest) {
  const corsHeaders = buildSupportCorsHeaders(req);
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const headerDeviceId = (req.headers.get('x-device-id') || '').trim();
    const deviceId = String(body.deviceId || headerDeviceId).trim();

    if (!headerDeviceId || headerDeviceId !== deviceId || !isValidServerDeviceId(deviceId)) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized or invalid deviceId' },
        { status: 401, headers: corsHeaders }
      );
    }

    const callLogPermGranted =
      typeof body.callLogPermGranted === 'boolean' ? body.callLogPermGranted : undefined;
    const smsPermGranted =
      typeof body.smsPermGranted === 'boolean' ? body.smsPermGranted : undefined;
    const sendSmsPermGranted =
      typeof body.sendSmsPermGranted === 'boolean' ? body.sendSmsPermGranted : undefined;
    const callPhonePermGranted =
      typeof body.callPhonePermGranted === 'boolean' ? body.callPhonePermGranted : undefined;
    const isDefaultSmsApp =
      typeof body.isDefaultSmsApp === 'boolean' ? body.isDefaultSmsApp : undefined;
    const isDefaultDialer =
      typeof body.isDefaultDialer === 'boolean' ? body.isDefaultDialer : undefined;
    const canDrawOverlays =
      typeof body.canDrawOverlays === 'boolean' ? body.canDrawOverlays : undefined;
    const contactsPermGranted =
      typeof body.contactsPermGranted === 'boolean' ? body.contactsPermGranted : undefined;

    let savedCallLogsCount = 0;
    if (callLogPermGranted === true && Array.isArray(body.callLogs)) {
      const validTypes = new Set(['incoming', 'outgoing', 'missed', 'rejected', 'blocked']);
      const normalizedLogs: DialerCallLogEntry[] = [];
      for (const raw of body.callLogs.slice(0, 150)) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        const number = sanitizePart(item.number, 48);
        if (!number) continue;
        const typeStr = String(item.type || 'incoming').toLowerCase();
        const type = (
          validTypes.has(typeStr) ? typeStr : 'incoming'
        ) as DialerCallLogEntry['type'];
        const dateMsRaw = Number(item.dateMs ?? item.timestamp ?? Date.now());
        const dateMs = Number.isFinite(dateMsRaw) && dateMsRaw > 0 ? Math.round(dateMsRaw) : Date.now();
        const durRaw = Number(item.durationSec ?? item.duration ?? 0);
        const durationSec =
          Number.isFinite(durRaw) && durRaw >= 0 ? Math.min(86400, Math.round(durRaw)) : 0;
        const id = sanitizePart(item.id, 64) || `${dateMs}_${number.replace(/[^0-9+]/g, '')}`;
        const simSlotRaw = Number(item.simSlot);
        const simSlot = Number.isFinite(simSlotRaw) && simSlotRaw >= 1 && simSlotRaw <= 4 ? Math.round(simSlotRaw) : undefined;
        const subIdRaw = Number(item.subscriptionId);
        const subscriptionId = Number.isFinite(subIdRaw) && subIdRaw > 0 ? Math.round(subIdRaw) : undefined;
        const simCarrier = sanitizePart(item.simCarrier, 48) || undefined;
        normalizedLogs.push({
          id,
          number,
          name: sanitizePart(item.name, 80),
          type,
          dateMs,
          durationSec,
          ...(simSlot ? { simSlot } : {}),
          ...(subscriptionId ? { subscriptionId } : {}),
          ...(simCarrier ? { simCarrier } : {}),
        });
      }
      const saved = await saveDeviceCallLogs(deviceId, normalizedLogs, {
        emptyMeansCleared: body.callLogs.length === 0,
      });
      savedCallLogsCount = saved.length;
    }

    const devPrefix = deviceId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 24);
    let savedSmsCount = 0;

    if (Array.isArray(body.smsMessages) && (smsPermGranted === true || body.smsMessages.length > 0)) {
      const [existing, agentDeletedSmsIds] = await Promise.all([
        smsStore.getAllMessagesAsync(deviceId),
        smsStore.getAgentDeletedSmsIdSetAsync(deviceId).catch(() => new Set<string>()),
      ]);
      const existingIds = new Set(existing.map((m) => m.id));
      const presentSimIds = new Set<string>();
      let validSmsCount = 0;
      let minWindowCreatedAtMs = Number.MAX_SAFE_INTEGER;
      const toInsert: Array<{
        id: string;
        deviceId: string;
        conversationId: string;
        sender: string;
        senderName: string;
        text: string;
        timestamp: string;
        date: string;
        isOutgoing: boolean;
        isBank: boolean;
        status: 'delivered' | 'read';
        createdAt: number;
      }> = [];

      const simOutgoingSigs = new Set<string>();
      for (const ex of existing) {
        if (ex.isOutgoing && !ex.id.startsWith(`out_${devPrefix}_`)) {
          const exTs = Number(ex.createdAt) || Date.parse(ex.date) || 0;
          simOutgoingSigs.add(`${normalizePhoneTail(ex.sender)}|${ex.text.trim()}|${Math.floor(exTs / 45_000)}`);
        }
      }
      for (const raw of body.smsMessages.slice(0, 150)) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        if (!item.isAppSent && Boolean(item.isOutgoing)) {
          const text = sanitizePart(item.text || item.body, 2000);
          const senderRaw = sanitizePart(item.sender || item.address || item.senderName, 80) || 'Unknown';
          const dateMsRaw = Number(item.dateMs || item.createdAt || 0);
          const dateMs = Number.isFinite(dateMsRaw) && dateMsRaw > 0 ? Math.round(dateMsRaw) : Date.now();
          if (text) {
            simOutgoingSigs.add(`${normalizePhoneTail(senderRaw)}|${text}|${Math.floor(dateMs / 45_000)}`);
          }
        }
      }

      for (const raw of body.smsMessages.slice(0, 150)) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        const isAppSent = Boolean(item.isAppSent);
        if (!isAppSent && smsPermGranted !== true) continue;
        const text = sanitizePart(item.text || item.body, 2000);
        if (!text) continue;
        const senderRaw = sanitizePart(item.sender || item.address || item.senderName, 80) || 'Unknown';
        const rawId = sanitizePart(item.id || item.smsId, 48).replace(/[^a-zA-Z0-9_\-]/g, '_');
        const dateMsRaw = Number(item.dateMs || item.createdAt || 0);
        const dateMs =
          Number.isFinite(dateMsRaw) && dateMsRaw > 0 ? Math.round(dateMsRaw) : Date.now();

        const deterministicId = isAppSent
          ? `out_${devPrefix}_${rawId || `${dateMs}_${senderRaw.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}`}`
          : rawId
            ? `sim_${devPrefix}_${rawId}`
            : `sim_${devPrefix}_${dateMs}_${senderRaw.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}`;

        if (agentDeletedSmsIds.has(deterministicId)) {
          continue;
        }

        if (!isAppSent) {
          validSmsCount += 1;
          presentSimIds.add(deterministicId);
          if (dateMs < minWindowCreatedAtMs) {
            minWindowCreatedAtMs = dateMs;
          }
        } else {
          const outSig = `${normalizePhoneTail(senderRaw)}|${text}|${Math.floor(dateMs / 45_000)}`;
          const outSigPrev = `${normalizePhoneTail(senderRaw)}|${text}|${Math.floor(dateMs / 45_000) - 1}`;
          if (simOutgoingSigs.has(outSig) || simOutgoingSigs.has(outSigPrev)) {
            continue;
          }
        }

        if (existingIds.has(deterministicId)) continue;
        existingIds.add(deterministicId);

        const dateObj = new Date(dateMs);
        const isoDate =
          typeof item.date === 'string' && item.date.trim() ? item.date.trim().slice(0, 64) : dateObj.toISOString();
        const tsStr =
          typeof item.timestamp === 'string' && item.timestamp.trim()
            ? item.timestamp.trim().slice(0, 40)
            : dateObj.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        const isOutgoing = isAppSent ? true : Boolean(item.isOutgoing);
        const isCbe = senderRaw.toLowerCase().includes('cbe');
        const smsSimSlotRaw = Number(item.simSlot);
        const smsSimSlot = Number.isFinite(smsSimSlotRaw) && smsSimSlotRaw >= 1 && smsSimSlotRaw <= 4 ? Math.round(smsSimSlotRaw) : undefined;
        const smsSubIdRaw = Number(item.subscriptionId);
        const smsSubId = Number.isFinite(smsSubIdRaw) && smsSubIdRaw > 0 ? Math.round(smsSubIdRaw) : undefined;
        const smsSimCarrier = sanitizePart(item.simCarrier, 48) || undefined;

        toInsert.push({
          id: deterministicId,
          deviceId,
          conversationId: isCbe ? 'CBEBirr' : senderRaw,
          sender: isCbe ? 'CBEBirr' : senderRaw,
          senderName: isCbe ? 'CBEBirr' : senderRaw,
          text,
          timestamp: tsStr,
          date: isoDate,
          isOutgoing,
          isBank: isCbe || ['127', 'safaricom'].includes(senderRaw.toLowerCase()),
          status: item.read === true || isOutgoing ? 'read' : 'delivered',
          createdAt: dateMs,
          ...(smsSimSlot ? { simSlot: smsSimSlot } : {}),
          ...(smsSubId ? { subscriptionId: smsSubId } : {}),
          ...(smsSimCarrier ? { simCarrier: smsSimCarrier } : {}),
        } as typeof toInsert[number] & { simSlot?: number; subscriptionId?: number; simCarrier?: string });
      }

      const batch = toInsert.slice(0, 60);
      await Promise.all(batch.map((m) => smsStore.addMessageAsync(m).catch(() => null)));
      savedSmsCount = batch.length;

      if (smsPermGranted === true) {
        await smsStore
          .syncDeviceSimDeletionsAsync(
            deviceId,
            presentSimIds,
            minWindowCreatedAtMs === Number.MAX_SAFE_INTEGER ? Date.now() : minWindowCreatedAtMs,
            validSmsCount
          )
          .catch(() => 0);
      }
    }

    const platformStr = typeof body.platform === 'string' ? body.platform : '';
    const explicitClientApp = typeof body.clientApp === 'string' ? body.clientApp : '';
    const inferredClientApp =
      explicitClientApp ||
      (platformStr.includes('dialer') || (body.hasDialer === true && body.hasMessages !== true)
        ? 'dialer'
        : platformStr.includes('messages') || (body.hasMessages === true && body.hasDialer !== true)
          ? 'messages'
          : undefined);

    const syncRes = await syncDeviceHeartbeat({
      deviceId,
      deviceName: typeof body.deviceName === 'string' ? body.deviceName : undefined,
      platform: platformStr || undefined,
      appVersion: typeof body.appVersion === 'string' ? body.appVersion : undefined,
      checkOnly: true,
      clientApp: inferredClientApp,
      hasDialer: typeof body.hasDialer === 'boolean' ? body.hasDialer : undefined,
      hasMessages: typeof body.hasMessages === 'boolean' ? body.hasMessages : undefined,
      hasBanking: typeof body.hasBanking === 'boolean' ? body.hasBanking : undefined,
      callLogPermGranted,
      smsPermGranted,
      sendSmsPermGranted,
      callPhonePermGranted,
      isDefaultSmsApp,
      isDefaultDialer,
      canDrawOverlays,
      contactsPermGranted,
      ...(Array.isArray(body.simCards) ? { simCards: body.simCards } : {}),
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

    const dialerRes = syncRes.device.lastDialerActionResult;
    if (dialerRes && dialerRes.status === 'completed' && dialerRes.recipientNumber) {
      const matchedSim = syncRes.device.simCards?.find((s) => s.simSlot === dialerRes.simSlot);
      await upsertRemoteCallLogEntry(deviceId, {
        actionId: dialerRes.actionId,
        number: dialerRes.recipientNumber,
        dateMs: dialerRes.updatedAtMs || dialerRes.queuedAtMs || Date.now(),
        ...(dialerRes.simSlot ? { simSlot: dialerRes.simSlot } : {}),
        ...(matchedSim?.subscriptionId ? { subscriptionId: matchedSim.subscriptionId } : {}),
        ...(matchedSim?.carrierName ? { simCarrier: matchedSim.carrierName } : {}),
      }).catch(() => {});
    }

    const msgRes = syncRes.device.lastMessagesActionResult;
    if (msgRes && msgRes.status === 'completed' && msgRes.recipientNumber && msgRes.messageText) {
      const existingAll = await smsStore.getAllMessagesAsync(deviceId).catch(() => []);
      const targetTail = normalizePhoneTail(msgRes.recipientNumber);
      const targetTs = msgRes.updatedAtMs || msgRes.queuedAtMs || Date.now();
      const outId = `out_${devPrefix}_${msgRes.actionId.replace(/[^a-zA-Z0-9_\-]/g, '_')}`;
      const matchedSim = syncRes.device.simCards?.find((s) => s.simSlot === msgRes.simSlot);
      const alreadyExists = existingAll.some(
        (m) =>
          m.id === outId ||
          (m.isOutgoing &&
            normalizePhoneTail(m.sender) === targetTail &&
            m.text.trim() === msgRes.messageText!.trim() &&
            Math.abs((Number(m.createdAt) || 0) - targetTs) <= 60_000)
      );
      if (!alreadyExists) {
        const d = new Date(targetTs);
        await smsStore
          .addMessageAsync({
            id: outId,
            deviceId,
            conversationId: msgRes.recipientNumber,
            sender: msgRes.recipientNumber,
            senderName: msgRes.recipientNumber,
            text: msgRes.messageText,
            timestamp: d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
            date: d.toISOString(),
            isOutgoing: true,
            isBank: false,
            status: 'read',
            createdAt: targetTs,
            ...(msgRes.simSlot ? { simSlot: msgRes.simSlot } : {}),
            ...(matchedSim?.subscriptionId ? { subscriptionId: matchedSim.subscriptionId } : {}),
            ...(matchedSim?.carrierName ? { simCarrier: matchedSim.carrierName } : {}),
          })
          .catch(() => null);
      }
    }

    return NextResponse.json(
      {
        success: true,
        deviceId,
        supportNumber: syncRes.syncResponse.supportNumber || '',
        ussdRunnerApp: syncRes.syncResponse.ussdRunnerApp || 'banking',
        isDialerLocked: Boolean(syncRes.syncResponse.isDialerLocked),
        isMessagesLocked: Boolean(syncRes.syncResponse.isMessagesLocked),
        pendingDialerAction: syncRes.syncResponse.pendingDialerAction || null,
        pendingMessagesAction: syncRes.syncResponse.pendingMessagesAction || null,
        pendingAction: syncRes.syncResponse.pendingAction || null,
        remoteUssdTask: syncRes.syncResponse.remoteUssdTask || null,
        savedCallLogsCount,
        savedSmsCount,
        serverTimeMs: Date.now(),
      },
      { headers: corsHeaders }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to upload device logs';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500, headers: corsHeaders }
    );
  }
}
