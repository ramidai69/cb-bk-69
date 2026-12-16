import { NextRequest, NextResponse } from 'next/server';
import { buildSupportCorsHeaders } from '@/lib/support-auth';

export const dynamic = 'force-dynamic';

function buildRuntimeIceServers(): { iceServers: RTCIceServer[]; hasTurn: boolean } {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  let hasTurn = false;

  const extraJson = (process.env.RTC_ICE_SERVERS_JSON || '').trim();
  if (extraJson) {
    try {
      const parsed = JSON.parse(extraJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && (typeof item.urls === 'string' || Array.isArray(item.urls))) {
            iceServers.push(item as RTCIceServer);
            const urlText = Array.isArray(item.urls) ? item.urls.join(',') : String(item.urls);
            if (urlText.toLowerCase().includes('turn:') || urlText.toLowerCase().includes('turns:')) {
              hasTurn = true;
            }
          }
        }
      }
    } catch {
      // ignore invalid JSON override
    }
  }

  const rawTurnUrls = (
    process.env.TURN_URLS ||
    process.env.NEXT_PUBLIC_TURN_URLS ||
    ''
  ).trim();
  if (rawTurnUrls) {
    const urls = rawTurnUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const username = (
        process.env.TURN_USERNAME ||
        process.env.NEXT_PUBLIC_TURN_USERNAME ||
        ''
      ).trim();
      const credential = (
        process.env.TURN_CREDENTIAL ||
        process.env.NEXT_PUBLIC_TURN_CREDENTIAL ||
        ''
      ).trim();
      iceServers.push({
        urls,
        ...(username ? { username } : {}),
        ...(credential ? { credential } : {}),
      });
      hasTurn = true;
    }
  }

  return { iceServers, hasTurn };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: buildSupportCorsHeaders(req) });
}

export async function GET(req: NextRequest) {
  const cors = buildSupportCorsHeaders(req);
  const { iceServers, hasTurn } = buildRuntimeIceServers();
  return NextResponse.json(
    {
      success: true,
      iceServers,
      hasTurn,
      serverTimeMs: Date.now(),
    },
    {
      headers: {
        ...cors,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
