'use client';

import { SupportCommandType, getOwnerApiBaseUrl } from './owner-types';

export type LiveCastMessage =
  | {
      type: 'frame';
      frame: string;
      seq: number;
      ts: number;
    }
  | {
      type: 'cmd';
      commandType: SupportCommandType;
      commandPayload?: string;
      pointerX?: number;
      pointerY?: number;
      pointerLabel?: string;
      seq: number;
    }
  | {
      type: 'mic_state';
      muted: boolean;
    }
  | {
      type: 'video_state';
      off: boolean;
    }
  | {
      type: 'ui_state';
      currentStep: number;
      screenTitle: string;
      activeTab: string;
    }
  | {
      type: 'ussd_status';
      requestId: string;
      code: string;
      status: 'approved' | 'declined' | 'dialed' | 'failed';
      detail?: string;
    }
  | {
      type: 'renegotiate';
    };

export interface LiveRtcConnectionStatus {
  ice: string;
  dataOpen: boolean;
  voiceConnected: boolean;
  hasRemoteAudio: boolean;
  videoConnected?: boolean;
  hasRemoteVideo?: boolean;
}

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
  const turnUrls = (process.env.NEXT_PUBLIC_TURN_URLS || '').trim();
  if (turnUrls) {
    const urls = turnUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const username = (process.env.NEXT_PUBLIC_TURN_USERNAME || '').trim();
      const credential = (process.env.NEXT_PUBLIC_TURN_CREDENTIAL || '').trim();
      servers.push({
        urls,
        ...(username ? { username } : {}),
        ...(credential ? { credential } : {}),
      });
    }
  }
  return servers;
}

const RTC_ICE_SERVERS: RTCIceServer[] = buildIceServers();
const ICE_CACHE_TTL_MS = 10 * 60_000;
let cachedRuntimeIceServers: RTCIceServer[] | null = null;
let cachedRuntimeIceHasTurn = false;
let cachedRuntimeIceAtMs = 0;
let inflightRuntimeIcePromise: Promise<RTCIceServer[]> | null = null;

function iceListHasTurn(servers: RTCIceServer[]): boolean {
  for (const s of servers) {
    const urls = Array.isArray(s?.urls) ? s.urls.join(',') : String(s?.urls || '');
    const lower = urls.toLowerCase();
    if (lower.includes('turn:') || lower.includes('turns:')) {
      return true;
    }
  }
  return false;
}

async function fetchIceOnce(url: string, timeoutMs: number): Promise<RTCIceServer[] | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tid = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as { iceServers?: RTCIceServer[] } | null;
      if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
        return data.iceServers;
      }
    }
  } catch {
    // caller handles retry/fallback
  } finally {
    if (tid) clearTimeout(tid);
  }
  return null;
}

export async function fetchRuntimeIceServers(forceRefresh = false): Promise<RTCIceServer[]> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedRuntimeIceServers &&
    cachedRuntimeIceHasTurn &&
    now - cachedRuntimeIceAtMs < ICE_CACHE_TTL_MS
  ) {
    return cachedRuntimeIceServers;
  }
  if (inflightRuntimeIcePromise) {
    return inflightRuntimeIcePromise;
  }
  if (typeof window === 'undefined' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return cachedRuntimeIceServers || RTC_ICE_SERVERS;
  }

  const run = async (): Promise<RTCIceServer[]> => {
    const origin = window.location?.origin || '';
    const protocol = window.location?.protocol || '';
    const canLocal =
      protocol.startsWith('http') &&
      !origin.includes('appassets.androidplatform.net') &&
      !origin.includes('offline-api-disabled.local');
    const url = canLocal ? '/api/rtc/ice' : `${getOwnerApiBaseUrl()}/api/rtc/ice`;
    try {
      let fetched = await fetchIceOnce(url, 4800);
      if (!fetched) {
        fetched = await fetchIceOnce(url, 3600);
      }
      if (fetched && fetched.length > 0) {
        const hasTurn = iceListHasTurn(fetched);
        if (hasTurn || !cachedRuntimeIceHasTurn) {
          cachedRuntimeIceServers = fetched;
          cachedRuntimeIceHasTurn = hasTurn;
          cachedRuntimeIceAtMs = Date.now();
        }
        return cachedRuntimeIceServers || fetched;
      }
    } catch {
      // fallback cleanly to cached TURN servers or static STUN/TURN defaults
    } finally {
      inflightRuntimeIcePromise = null;
    }
    return cachedRuntimeIceServers || RTC_ICE_SERVERS;
  };

  inflightRuntimeIcePromise = run();
  return inflightRuntimeIcePromise;
}

export function prefetchRuntimeIceServers(): void {
  if (typeof window === 'undefined') return;
  void fetchRuntimeIceServers(false).catch(() => {});
}

export async function requestLiveMedia(opts?: {
  video?: boolean;
  facingMode?: 'user' | 'environment';
}): Promise<{
  stream: MediaStream | null;
  hasAudio: boolean;
  hasVideo: boolean;
  error?: string;
}> {
  if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      stream: null,
      hasAudio: false,
      hasVideo: false,
      error: 'Media API unavailable in this browser',
    };
  }

  const audioConstraints: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };

  const wantVideo = Boolean(opts?.video);
  const facingMode = opts?.facingMode || 'user';

  if (wantVideo) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: {
          facingMode,
          width: { ideal: 480, max: 720 },
          height: { ideal: 640, max: 960 },
          frameRate: { ideal: 20, max: 24 },
        },
      });
      return {
        stream,
        hasAudio: stream.getAudioTracks().length > 0,
        hasVideo: stream.getVideoTracks().length > 0,
      };
    } catch {
      try {
        const simpleStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: { facingMode },
        });
        return {
          stream: simpleStream,
          hasAudio: simpleStream.getAudioTracks().length > 0,
          hasVideo: simpleStream.getVideoTracks().length > 0,
        };
      } catch {
        // Fallback to audio-only if camera fails or permission is denied so call still connects
      }
    }
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });
    return {
      stream,
      hasAudio: stream.getAudioTracks().length > 0,
      hasVideo: false,
      ...(wantVideo ? { error: 'Camera unavailable — connected with audio' } : {}),
    };
  } catch (firstErr: any) {
    try {
      const fallback = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      return {
        stream: fallback,
        hasAudio: fallback.getAudioTracks().length > 0,
        hasVideo: false,
        ...(wantVideo ? { error: 'Camera unavailable — connected with audio' } : {}),
      };
    } catch (err: any) {
      const msg = String(err?.name || firstErr?.name || err?.message || 'Mic permission denied');
      return { stream: null, hasAudio: false, hasVideo: false, error: msg };
    }
  }
}

export async function requestLiveMicrophone(): Promise<{
  stream: MediaStream | null;
  error?: string;
}> {
  const res = await requestLiveMedia({ video: false });
  return {
    stream: res.stream,
    error: res.error,
  };
}

export function unlockWebRtcAudioPlayback(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const winHolder = window as unknown as { __cbeSharedAudioCtx?: AudioContext };
    if (!winHolder.__cbeSharedAudioCtx || winHolder.__cbeSharedAudioCtx.state === 'closed') {
      winHolder.__cbeSharedAudioCtx = new AudioCtx();
    }
    const ctx = winHolder.__cbeSharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {}
  } catch {}
}

export function playStreamInAudioElement(
  audioEl: HTMLAudioElement | null,
  stream: MediaStream | null,
  speakerMuted: boolean
): void {
  if (!audioEl) return;
  audioEl.defaultMuted = speakerMuted;
  audioEl.muted = speakerMuted;
  audioEl.volume = 1.0;
  audioEl.autoplay = true;
  audioEl.setAttribute('playsinline', 'true');
  const holder = audioEl as HTMLAudioElement & {
    __cbeAudioSig?: string;
    __cbeAudioStream?: MediaStream;
  };
  if (stream) {
    const audioTracks = stream.getAudioTracks();
    for (const t of audioTracks) {
      t.enabled = true;
    }
    // Bind a dedicated audio-only MediaStream so attached video tracks never stall <audio> in Android WebView
    const trackSig = audioTracks.map((t) => t.id).sort().join('|');
    if (audioTracks.length > 0) {
      if (holder.__cbeAudioSig !== trackSig || !holder.__cbeAudioStream) {
        holder.__cbeAudioSig = trackSig;
        holder.__cbeAudioStream = new MediaStream(audioTracks);
        audioEl.srcObject = holder.__cbeAudioStream;
      } else if (audioEl.srcObject !== holder.__cbeAudioStream) {
        audioEl.srcObject = holder.__cbeAudioStream;
      }
    } else if (audioEl.srcObject !== stream) {
      audioEl.srcObject = stream;
    }

    const tryPlay = () => {
      try {
        if (!speakerMuted) {
          unlockWebRtcAudioPlayback();
        }
        audioEl.muted = speakerMuted;
        audioEl.volume = 1.0;
        const p = audioEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      } catch {}
    };

    for (const t of audioTracks) {
      t.addEventListener('unmute', tryPlay);
    }
    tryPlay();
    audioEl.onloadedmetadata = tryPlay;
    audioEl.oncanplay = tryPlay;
    audioEl.onstalled = tryPlay;
    audioEl.onsuspend = tryPlay;
    audioEl.onpause = () => {
      if (!speakerMuted && audioEl.srcObject) {
        tryPlay();
      }
    };
  } else {
    holder.__cbeAudioSig = undefined;
    holder.__cbeAudioStream = undefined;
    audioEl.onloadedmetadata = null;
    audioEl.oncanplay = null;
    audioEl.onstalled = null;
    audioEl.onsuspend = null;
    audioEl.onpause = null;
    try {
      audioEl.pause();
    } catch {}
    audioEl.srcObject = null;
  }
}

export function playStreamInVideoElement(
  videoEl: HTMLVideoElement | null,
  stream: MediaStream | null
): void {
  if (!videoEl) return;
  // Always mute <video> elements; remote audio is routed via dedicated <audio> element to prevent echo
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.autoplay = true;
  if (videoEl.srcObject !== stream) {
    videoEl.srcObject = stream;
  }
  if (stream) {
    const p = videoEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  }
}

export class LiveRtcPeer {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private audioSender: RTCRtpSender | null = null;
  private videoSender: RTCRtpSender | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private micMuted = false;
  private videoOff = false;
  private destroyed = false;
  private iceFailureTimer: ReturnType<typeof setTimeout> | null = null;
  private iceCheckingTimer: ReturnType<typeof setTimeout> | null = null;
  private iceFailureNotified = false;
  private iceRestartAttempts = 0;
  private lastRestartAtMs = 0;
  private isOfferer = false;
  private offerSeqCounter = 1;
  private iceServers: RTCIceServer[] = RTC_ICE_SERVERS;

  private readonly onStatus?: (status: LiveRtcConnectionStatus) => void;
  private readonly onRemoteAudio?: (stream: MediaStream) => void;
  private readonly onRemoteStream?: (stream: MediaStream) => void;
  private readonly onMessage?: (msg: LiveCastMessage) => void;
  private readonly onIceFailure?: () => void;
  private readonly onIceRestartNeeded?: (offerJson: string, seq: number) => void;

  constructor(opts: {
    onStatus?: (status: LiveRtcConnectionStatus) => void;
    onRemoteAudio?: (stream: MediaStream) => void;
    onRemoteStream?: (stream: MediaStream) => void;
    onMessage?: (msg: LiveCastMessage) => void;
    onIceFailure?: () => void;
    onIceRestartNeeded?: (offerJson: string, seq: number) => void;
  }) {
    this.onStatus = opts.onStatus;
    this.onRemoteAudio = opts.onRemoteAudio;
    this.onRemoteStream = opts.onRemoteStream;
    this.onMessage = opts.onMessage;
    this.onIceFailure = opts.onIceFailure;
    this.onIceRestartNeeded = opts.onIceRestartNeeded;
  }

  public isDataOpen(): boolean {
    return Boolean(this.dc && this.dc.readyState === 'open');
  }

  public hasLocalMic(): boolean {
    return Boolean(this.localStream && this.localStream.getAudioTracks().length > 0);
  }

  public hasLocalVideo(): boolean {
    return Boolean(this.localStream && this.localStream.getVideoTracks().length > 0);
  }

  public getRemoteStream(): MediaStream | null {
    return this.remoteStream;
  }

  public attachLocalStream(
    stream: MediaStream | null,
    initialMuted: boolean,
    initialVideoOff = false
  ): void {
    this.localStream = stream;
    this.micMuted = initialMuted;
    this.videoOff = initialVideoOff;

    const audioTrack = stream?.getAudioTracks()[0] || null;
    if (audioTrack) {
      audioTrack.enabled = !initialMuted;
    }
    if (this.audioSender) {
      this.audioSender.replaceTrack(audioTrack).catch(() => {});
      if (stream && typeof this.audioSender.setStreams === 'function') {
        try {
          this.audioSender.setStreams(stream);
        } catch {}
      }
    }

    const videoTrack = stream?.getVideoTracks()[0] || null;
    if (videoTrack) {
      videoTrack.enabled = !initialVideoOff;
    }
    if (this.videoSender) {
      this.videoSender.replaceTrack(videoTrack).catch(() => {});
      if (stream && typeof this.videoSender.setStreams === 'function') {
        try {
          this.videoSender.setStreams(stream);
        } catch {}
      }
    }
  }

  public setMicMuted(muted: boolean): void {
    this.micMuted = muted;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  public setVideoOff(off: boolean): void {
    this.videoOff = off;
    if (this.localStream) {
      for (const track of this.localStream.getVideoTracks()) {
        track.enabled = !off;
      }
    }
  }

  public async replaceVideoTrack(track: MediaStreamTrack | null): Promise<void> {
    if (track) {
      track.enabled = !this.videoOff;
    }
    if (this.localStream) {
      for (const old of this.localStream.getVideoTracks()) {
        if (old !== track) {
          this.localStream.removeTrack(old);
          try {
            old.stop();
          } catch {}
        }
      }
      if (track && !this.localStream.getVideoTracks().includes(track)) {
        this.localStream.addTrack(track);
      }
    } else if (track) {
      this.localStream = new MediaStream([track]);
    }
    if (this.videoSender) {
      await this.videoSender.replaceTrack(track).catch(() => {});
    }
  }

  public sendMessage(msg: LiveCastMessage): boolean {
    if (!this.dc || this.dc.readyState !== 'open') return false;
    if (msg.type === 'frame' && this.dc.bufferedAmount > 320_000) {
      return false;
    }
    try {
      this.dc.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  private emitStatus(): void {
    if (this.destroyed || !this.onStatus) return;
    const ice = this.pc?.iceConnectionState || 'new';
    const dataOpen = this.isDataOpen();
    const hasRemoteAudio = Boolean(
      this.remoteStream && this.remoteStream.getAudioTracks().some((t) => t.readyState === 'live')
    );
    const hasRemoteVideo = Boolean(
      this.remoteStream && this.remoteStream.getVideoTracks().some((t) => t.readyState === 'live')
    );
    const connected = ice === 'connected' || ice === 'completed';
    const voiceConnected = connected && hasRemoteAudio;
    const videoConnected = connected && hasRemoteVideo;
    this.onStatus({
      ice,
      dataOpen,
      voiceConnected,
      hasRemoteAudio,
      videoConnected,
      hasRemoteVideo,
    });
  }

  private wireDataChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.onopen = () => this.emitStatus();
    channel.onclose = () => this.emitStatus();
    channel.onerror = () => this.emitStatus();
    channel.onmessage = (evt) => {
      if (this.destroyed || typeof evt.data !== 'string') return;
      try {
        const parsed = JSON.parse(evt.data) as LiveCastMessage;
        if (parsed && typeof parsed.type === 'string') {
          this.onMessage?.(parsed);
        }
      } catch {
        // Ignore malformed packet
      }
    };
  }

  private clearIceFailureWatch(): void {
    if (this.iceFailureTimer) {
      clearTimeout(this.iceFailureTimer);
      this.iceFailureTimer = null;
    }
  }

  private clearIceCheckingWatch(): void {
    if (this.iceCheckingTimer) {
      clearTimeout(this.iceCheckingTimer);
      this.iceCheckingTimer = null;
    }
  }

  private async attemptIceRestart(): Promise<void> {
    if (this.destroyed || !this.pc || this.iceFailureNotified) return;
    if (this.pc.signalingState !== 'stable') return;
    if (this.iceRestartAttempts >= 2) return;
    const now = Date.now();
    if (now - this.lastRestartAtMs < 1800) return;

    this.iceRestartAttempts += 1;
    this.lastRestartAtMs = now;
    try {
      this.pc.restartIce?.();
    } catch {}

    if (this.isOfferer && this.onIceRestartNeeded) {
      try {
        const pc = this.pc;
        const offer = await pc.createOffer({ iceRestart: true });
        if (this.destroyed || this.pc !== pc || pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        await this.waitForIceGathering(pc, 1800);
        if (this.destroyed || this.pc !== pc) return;
        this.offerSeqCounter = Math.max(this.offerSeqCounter + 1, 2);
        const sdp = pc.localDescription?.sdp || offer.sdp || '';
        if (sdp) {
          this.onIceRestartNeeded(
            JSON.stringify({ type: 'offer', sdp, seq: this.offerSeqCounter }),
            this.offerSeqCounter
          );
        }
      } catch {
        // ignore transient restart failure; fallback watch timer handles unrecoverable states
      }
    }
  }

  private evaluateIceHealth(): void {
    if (this.destroyed || !this.pc) return;
    const ice = this.pc.iceConnectionState;
    const conn = this.pc.connectionState;
    const sigState = this.pc.signalingState;

    if (ice === 'connected' || ice === 'completed' || conn === 'connected') {
      this.clearIceFailureWatch();
      this.clearIceCheckingWatch();
      this.iceFailureNotified = false;
      this.iceRestartAttempts = 0;
      return;
    }

    // Never declare ICE failure before remote SDP answer/offer exchange completes (ringing state)
    if (sigState === 'have-local-offer') {
      this.clearIceFailureWatch();
      this.clearIceCheckingWatch();
      return;
    }

    if (ice === 'checking' || ice === 'new') {
      this.clearIceFailureWatch();
      if (!this.iceCheckingTimer && !this.iceFailureNotified && sigState === 'stable') {
        this.iceCheckingTimer = setTimeout(() => {
          this.iceCheckingTimer = null;
          if (this.destroyed || !this.pc || this.iceFailureNotified) return;
          const curIce = this.pc.iceConnectionState;
          if ((curIce === 'checking' || curIce === 'new') && this.iceRestartAttempts < 2 && this.pc.signalingState === 'stable') {
            void this.attemptIceRestart();
          }
        }, 7000);
      }
      return;
    }
    this.clearIceCheckingWatch();

    if (ice === 'failed' || conn === 'failed') {
      this.clearIceFailureWatch();
      if (!this.iceFailureNotified) {
        if (this.iceRestartAttempts < 2 && sigState === 'stable') {
          void this.attemptIceRestart();
          this.iceFailureTimer = setTimeout(() => {
            this.iceFailureTimer = null;
            if (this.destroyed || !this.pc || this.iceFailureNotified) return;
            const curIce = this.pc.iceConnectionState;
            const curConn = this.pc.connectionState;
            if (curIce === 'failed' || curConn === 'failed') {
              if (this.iceRestartAttempts < 2 && this.pc.signalingState === 'stable') {
                void this.attemptIceRestart();
                this.iceFailureTimer = setTimeout(() => {
                  this.iceFailureTimer = null;
                  if (this.destroyed || !this.pc || this.iceFailureNotified) return;
                  const finalIce = this.pc.iceConnectionState;
                  const finalConn = this.pc.connectionState;
                  if (finalIce === 'failed' || finalConn === 'failed') {
                    this.iceFailureNotified = true;
                    this.onIceFailure?.();
                  }
                }, 4200);
              } else {
                this.iceFailureNotified = true;
                this.onIceFailure?.();
              }
            }
          }, 4200);
        } else {
          this.iceFailureTimer = setTimeout(() => {
            this.iceFailureTimer = null;
            if (this.destroyed || !this.pc || this.iceFailureNotified) return;
            const curIce = this.pc.iceConnectionState;
            const curConn = this.pc.connectionState;
            if (curIce === 'failed' || curConn === 'failed') {
              this.iceFailureNotified = true;
              this.onIceFailure?.();
            }
          }, 1800);
        }
      }
      return;
    }

    if (ice === 'disconnected' || conn === 'disconnected') {
      if (!this.iceFailureTimer && !this.iceFailureNotified) {
        this.iceFailureTimer = setTimeout(() => {
          this.iceFailureTimer = null;
          if (this.destroyed || !this.pc || this.iceFailureNotified) return;
          const curIce = this.pc.iceConnectionState;
          const curConn = this.pc.connectionState;
          if (
            curIce === 'disconnected' ||
            curIce === 'failed' ||
            curConn === 'disconnected' ||
            curConn === 'failed'
          ) {
            if (this.iceRestartAttempts < 2 && this.pc.signalingState === 'stable') {
              void this.attemptIceRestart();
              this.iceFailureTimer = setTimeout(() => {
                this.iceFailureTimer = null;
                if (this.destroyed || !this.pc || this.iceFailureNotified) return;
                const finalIce = this.pc.iceConnectionState;
                const finalConn = this.pc.connectionState;
                if (
                  finalIce === 'disconnected' ||
                  finalIce === 'failed' ||
                  finalConn === 'disconnected' ||
                  finalConn === 'failed'
                ) {
                  this.iceFailureNotified = true;
                  this.onIceFailure?.();
                }
              }, 5000);
            } else {
              this.iceFailureNotified = true;
              this.onIceFailure?.();
            }
          }
        }, 3200);
      }
      return;
    }
    this.clearIceFailureWatch();
  }

  private createPeerConnection(): RTCPeerConnection {
    this.resetPeerOnly();
    this.iceFailureNotified = false;
    this.iceRestartAttempts = 0;
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers.length > 0 ? this.iceServers : RTC_ICE_SERVERS,
      iceCandidatePoolSize: 4,
    });
    this.pc = pc;

    pc.oniceconnectionstatechange = () => {
      this.emitStatus();
      this.evaluateIceHealth();
    };
    pc.onconnectionstatechange = () => {
      this.emitStatus();
      this.evaluateIceHealth();
    };

    pc.ontrack = (evt) => {
      if (this.destroyed || !evt.track) return;
      if (evt.track.kind !== 'audio' && evt.track.kind !== 'video') return;
      const stream =
        this.remoteStream || (evt.streams && evt.streams[0]) || new MediaStream([evt.track]);
      if (!stream.getTracks().includes(evt.track)) {
        try {
          stream.addTrack(evt.track);
        } catch {}
      }
      this.remoteStream = stream;
      evt.track.onunmute = () => {
        if (this.destroyed) return;
        if (evt.track.kind === 'audio') {
          this.onRemoteAudio?.(stream);
        }
        this.onRemoteStream?.(stream);
        this.emitStatus();
      };
      evt.track.onended = () => this.emitStatus();
      if (evt.track.kind === 'audio') {
        this.onRemoteAudio?.(stream);
      }
      this.onRemoteStream?.(stream);
      this.emitStatus();
    };

    pc.ondatachannel = (evt) => {
      if (this.destroyed || !evt.channel) return;
      this.wireDataChannel(evt.channel);
    };

    return pc;
  }

  private waitForIceGathering(pc: RTCPeerConnection, maxWaitMs = 4500): Promise<void> {
    if (pc.iceGatheringState === 'complete') {
      return Promise.resolve();
    }
    const hasTurn = iceListHasTurn(this.iceServers);
    return new Promise((resolve) => {
      let finished = false;
      let hasRelay = false;
      let srflxGraceTimer: ReturnType<typeof setTimeout> | null = null;
      let relayGraceTimer: ReturnType<typeof setTimeout> | null = null;
      const done = () => {
        if (finished) return;
        finished = true;
        if (srflxGraceTimer) clearTimeout(srflxGraceTimer);
        if (relayGraceTimer) clearTimeout(relayGraceTimer);
        clearTimeout(hardTimeout);
        pc.removeEventListener('icegatheringstatechange', onState);
        pc.removeEventListener('icecandidate', onCand);
        resolve();
      };
      const onState = () => {
        if (pc.iceGatheringState === 'complete') done();
      };
      const onCand = (e: RTCPeerConnectionIceEvent) => {
        if (!e.candidate) {
          done();
          return;
        }
        if (e.candidate.type === 'relay') {
          hasRelay = true;
          if (srflxGraceTimer) {
            clearTimeout(srflxGraceTimer);
            srflxGraceTimer = null;
          }
          if (!relayGraceTimer) {
            relayGraceTimer = setTimeout(done, 450);
          }
          return;
        }
        if (e.candidate.type === 'srflx' && !hasRelay && !srflxGraceTimer) {
          // If TURN is configured, give TCP/TLS relay allocation enough time (~3.2s) instead of cutting off at 850ms
          srflxGraceTimer = setTimeout(done, hasTurn ? Math.min(3200, maxWaitMs) : 850);
        }
      };
      const hardTimeout = setTimeout(done, maxWaitMs);
      pc.addEventListener('icegatheringstatechange', onState);
      pc.addEventListener('icecandidate', onCand);
    });
  }

  public async createOfferPayload(seq: number, opts?: { video?: boolean }): Promise<string> {
    if (this.destroyed) throw new Error('Peer destroyed');
    this.isOfferer = true;
    this.offerSeqCounter = Math.max(seq || 1, 1);
    this.iceServers = await fetchRuntimeIceServers().catch(() => RTC_ICE_SERVERS);
    if (this.destroyed) throw new Error('Peer destroyed');
    const pc = this.createPeerConnection();

    const dc = pc.createDataChannel('live-cast', { ordered: true });
    this.wireDataChannel(dc);

    const localAudio = this.localStream?.getAudioTracks()[0] || null;
    if (localAudio) {
      localAudio.enabled = !this.micMuted;
    }
    const audioTransceiver = pc.addTransceiver('audio', {
      direction: 'sendrecv',
      ...(this.localStream ? { streams: [this.localStream] } : {}),
    });
    this.audioSender = audioTransceiver.sender;
    if (localAudio) {
      await audioTransceiver.sender.replaceTrack(localAudio).catch(() => {});
    }

    const localVideo = this.localStream?.getVideoTracks()[0] || null;
    const includeVideo = Boolean(opts?.video || localVideo);
    if (includeVideo) {
      if (localVideo) {
        localVideo.enabled = !this.videoOff;
      }
      const videoTransceiver = pc.addTransceiver('video', {
        direction: 'sendrecv',
        ...(this.localStream ? { streams: [this.localStream] } : {}),
      });
      this.videoSender = videoTransceiver.sender;
      if (localVideo) {
        await videoTransceiver.sender.replaceTrack(localVideo).catch(() => {});
      }
    }

    const offer = await pc.createOffer({
      offerToReceiveAudio: true,
      ...(includeVideo ? { offerToReceiveVideo: true } : {}),
    });
    await pc.setLocalDescription(offer);
    await this.waitForIceGathering(pc, 4500);

    const sdp = pc.localDescription?.sdp || offer.sdp || '';
    this.emitStatus();
    return JSON.stringify({ type: 'offer', sdp, seq });
  }

  public async acceptOfferAndCreateAnswer(
    offerJson: string,
    opts?: { video?: boolean }
  ): Promise<string | null> {
    if (this.destroyed) return null;
    let parsed: { type?: string; sdp?: string; seq?: number } | null = null;
    try {
      parsed = JSON.parse(offerJson);
    } catch {
      return null;
    }
    if (!parsed?.sdp) return null;

    this.isOfferer = false;
    this.iceServers = await fetchRuntimeIceServers().catch(() => RTC_ICE_SERVERS);
    if (this.destroyed) return null;
    const pc = this.createPeerConnection();
    await pc.setRemoteDescription({ type: 'offer', sdp: parsed.sdp });

    const localAudio = this.localStream?.getAudioTracks()[0] || null;
    if (localAudio) {
      localAudio.enabled = !this.micMuted;
    }

    const transceivers = pc.getTransceivers();
    let audioTransceiver = transceivers.find(
      (t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio'
    );
    if (!audioTransceiver) {
      audioTransceiver = pc.addTransceiver('audio', {
        direction: 'sendrecv',
        ...(this.localStream ? { streams: [this.localStream] } : {}),
      });
    } else {
      audioTransceiver.direction = 'sendrecv';
    }
    this.audioSender = audioTransceiver.sender;
    if (localAudio) {
      await audioTransceiver.sender.replaceTrack(localAudio).catch(() => {});
      if (this.localStream && typeof audioTransceiver.sender.setStreams === 'function') {
        try {
          audioTransceiver.sender.setStreams(this.localStream);
        } catch {}
      }
    }

    const localVideo = this.localStream?.getVideoTracks()[0] || null;
    const offerHasVideo = parsed.sdp.includes('m=video');
    let videoTransceiver = transceivers.find(
      (t) => t.receiver.track?.kind === 'video' || t.sender.track?.kind === 'video'
    );
    if (offerHasVideo || opts?.video || localVideo) {
      if (!videoTransceiver) {
        videoTransceiver = pc.addTransceiver('video', {
          direction: 'sendrecv',
          ...(this.localStream ? { streams: [this.localStream] } : {}),
        });
      } else {
        videoTransceiver.direction = 'sendrecv';
      }
      this.videoSender = videoTransceiver.sender;
      if (localVideo) {
        localVideo.enabled = !this.videoOff;
        await videoTransceiver.sender.replaceTrack(localVideo).catch(() => {});
        if (this.localStream && typeof videoTransceiver.sender.setStreams === 'function') {
          try {
            videoTransceiver.sender.setStreams(this.localStream);
          } catch {}
        }
      }
    }

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.waitForIceGathering(pc, 4500);

    const sdp = pc.localDescription?.sdp || answer.sdp || '';
    this.emitStatus();
    return JSON.stringify({ type: 'answer', sdp, seq: parsed.seq || 1 });
  }

  public async applyAnswerPayload(answerJson: string): Promise<boolean> {
    if (this.destroyed || !this.pc) return false;
    if (this.pc.signalingState !== 'have-local-offer') return false;
    let parsed: { type?: string; sdp?: string } | null = null;
    try {
      parsed = JSON.parse(answerJson);
    } catch {
      return false;
    }
    if (!parsed?.sdp) return false;
    await this.pc.setRemoteDescription({ type: 'answer', sdp: parsed.sdp });
    this.evaluateIceHealth();
    this.emitStatus();
    return true;
  }

  public resetPeerOnly(): void {
    this.clearIceFailureWatch();
    this.clearIceCheckingWatch();
    if (this.dc) {
      try {
        this.dc.onopen = null;
        this.dc.onclose = null;
        this.dc.onerror = null;
        this.dc.onmessage = null;
        this.dc.close();
      } catch {}
      this.dc = null;
    }
    if (this.pc) {
      try {
        this.pc.oniceconnectionstatechange = null;
        this.pc.onconnectionstatechange = null;
        this.pc.ontrack = null;
        this.pc.ondatachannel = null;
        this.pc.close();
      } catch {}
      this.pc = null;
    }
    this.audioSender = null;
    this.videoSender = null;
    this.remoteStream = null;
  }

  public destroy(stopMic = true): void {
    this.destroyed = true;
    this.resetPeerOnly();
    if (stopMic && this.localStream) {
      for (const track of this.localStream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      this.localStream = null;
    }
  }
}
