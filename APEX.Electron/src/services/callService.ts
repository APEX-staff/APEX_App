import { create } from 'zustand';
import { getSupabase } from './supabase';
import { APP_VERSION } from '../config/version';
import type { RealtimeChannel } from '@supabase/supabase-js';

export type CallStatus = 'idle' | 'calling' | 'ringing' | 'connected';

export interface IncomingCallInfo {
  callId: string;
  roomId: string;
  callerId: string;
  callerName: string;
  withVideo: boolean;
}

export interface RemotePointer {
  nx: number;
  ny: number;
  active: boolean;
}

export interface RemoteControlEvent {
  type: 'move' | 'down' | 'up' | 'wheel' | 'keydown' | 'keyup';
  nx?: number;
  ny?: number;
  button?: number;
  deltaY?: number;
  keyCode?: number;
  monitorIndex?: number;
}

interface CallState {
  status: CallStatus;
  callId: string | null;
  roomId: string | null;
  peerName: string;
  incomingCall: IncomingCallInfo | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMicMuted: boolean;
  isCameraOn: boolean;
  isSharingScreen: boolean;
  remoteIsSharingScreen: boolean;
  isMinimized: boolean;

  // Remote control (MS Teams style)
  rcRequestPendingFrom: string | null;
  rcGrantedToRemote: boolean;
  rcControllingRemote: boolean;
  rcRemoteDesktopCapable: boolean;
  rcPeerPlatform: 'tauri' | 'electron' | 'web' | 'legacy' | null;
  rcPeerVersion: string | null;
  rcPeerRecvCount: number;
  rcSentCount: number;
  rcRecvCount: number;
  rcTransport: 'dc' | 'broadcast' | 'none';
  remotePointer: RemotePointer | null;
  iceState: string;
  iceMode: 'P2P' | 'TURN' | '';
  turnConfigured: boolean;
  rcTargetMonitorIndex: number;
  rcMonitorAutoMatched: boolean;
  setRcTargetMonitorIndex: (idx: number, manual?: boolean) => void;

  startOutgoingCall: (params: {
    roomId: string;
    callerId: string;
    callerName: string;
    targetUserIds: string[];
    peerName: string;
    withVideo: boolean;
  }) => Promise<void>;
  acceptIncomingCall: (withVideo: boolean, myId: string, myName: string) => Promise<void>;
  rejectIncomingCall: (myName: string) => void;
  endCall: () => void;
  toggleMic: () => void;
  toggleCamera: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  toggleMinimize: () => void;
  requestRemoteControl: (myName: string) => void;
  respondRemoteControl: (allow: boolean) => void;
  stopRemoteControl: () => void;
  sendRemoteControlInput: (evt: RemoteControlEvent) => void;
  initGlobalListener: (currentUserId: string) => () => void;
}

const FALLBACK_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

let cachedIceServers: { servers: RTCIceServer[]; expiresAt: number; turnEnabled: boolean } | null = null;

async function fetchRtcConfig(): Promise<RTCConfiguration> {
  if (cachedIceServers && Date.now() < cachedIceServers.expiresAt) {
    useCallStore.setState({ turnConfigured: cachedIceServers.turnEnabled });
    return { iceServers: cachedIceServers.servers };
  }
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase.functions.invoke('get-turn-credentials', {
      method: 'POST',
    });
    if (!error && Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
      const turnEnabled = Boolean(data.turnEnabled);
      const ttlMs = Math.max(60_000, Math.min(Number(data.ttl || 86400) * 500, 12 * 3600_000));
      cachedIceServers = { servers: data.iceServers, expiresAt: Date.now() + ttlMs, turnEnabled };
      useCallStore.setState({ turnConfigured: turnEnabled });
      return { iceServers: data.iceServers };
    }
  } catch (err) {
    console.warn('TURN credentials fetch failed, falling back to STUN:', err);
  }
  useCallStore.setState({ turnConfigured: false });
  return FALLBACK_RTC_CONFIG;
}

let pc: RTCPeerConnection | null = null;
let dc: RTCDataChannel | null = null;
let fastDc: RTCDataChannel | null = null;
let roomChannel: RealtimeChannel | null = null;
let globalChannel: RealtimeChannel | null = null;
let screenStream: MediaStream | null = null;
let cameraTrack: MediaStreamTrack | null = null;
let videoSender: RTCRtpSender | null = null;
let ringTimer: ReturnType<typeof setTimeout> | null = null;
let currentMyId: string | null = null;
let pendingCandidates: RTCIceCandidateInit[] = [];
let lastRcAckSentAt = 0;
let rawRcSentCount = 0;
let rawRcRecvCount = 0;
let lastSentUiSyncAt = 0;
let lastRecvUiSyncAt = 0;
let lastPointerUiSyncAt = 0;

function tuneVideoSenderForLowLatency(sender: RTCRtpSender | null) {
  if (!sender || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') return;
  try {
    const params = sender.getParameters() as RTCRtpSendParameters & { degradationPreference?: string };
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.degradationPreference = 'maintain-framerate';
    const enc = params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string };
    enc.maxFramerate = 60;
    enc.maxBitrate = 4_500_000;
    enc.priority = 'high';
    enc.networkPriority = 'high';
    sender.setParameters(params).catch(() => {});
  } catch {
    // ignore unsupported parameters in older WebViews
  }
}

function clearRingTimer() {
  if (ringTimer) {
    clearTimeout(ringTimer);
    ringTimer = null;
  }
}

function resetCallState() {
  clearRingTimer();
  cleanupCallResources();
  useCallStore.setState({
    status: 'idle',
    callId: null,
    roomId: null,
    peerName: '',
    incomingCall: null,
    localStream: null,
    remoteStream: null,
    isMicMuted: false,
    isCameraOn: false,
    isSharingScreen: false,
    remoteIsSharingScreen: false,
    isMinimized: false,
    rcRequestPendingFrom: null,
    rcGrantedToRemote: false,
    rcControllingRemote: false,
    rcRemoteDesktopCapable: false,
    rcPeerPlatform: null,
    rcPeerVersion: null,
    rcPeerRecvCount: 0,
    rcSentCount: 0,
    rcRecvCount: 0,
    rcMonitorAutoMatched: false,
    remotePointer: null,
    iceState: 'new',
    iceMode: '',
  });
  rawRcSentCount = 0;
  rawRcRecvCount = 0;
  lastSentUiSyncAt = 0;
  lastRecvUiSyncAt = 0;
  lastPointerUiSyncAt = 0;
}

function cleanupCallResources() {
  clearRingTimer();
  if (fastDc) {
    try { fastDc.close(); } catch {}
    fastDc = null;
  }
  if (dc) {
    try { dc.close(); } catch {}
    dc = null;
  }
  if (pc) {
    try { pc.close(); } catch {}
    pc = null;
  }
  if (roomChannel) {
    try { getSupabase().removeChannel(roomChannel); } catch {}
    roomChannel = null;
  }
  const st = useCallStore.getState();
  st.localStream?.getTracks().forEach((t) => {
    try { t.stop(); } catch {}
  });
  screenStream?.getTracks().forEach((t) => {
    try { t.stop(); } catch {}
  });
  screenStream = null;
  cameraTrack = null;
  videoSender = null;
  pendingCandidates = [];
  window.electronAPI?.stopRemoteControl?.();
}

function sendDataMsg(payload: Record<string, any>) {
  if (dc && dc.readyState === 'open') {
    try {
      dc.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function sendControlMsg(payload: Record<string, any>, unreliableFast = false) {
  // Primary for high-frequency mouse moves: unordered, maxRetransmits=0 DataChannel (zero head-of-line blocking!)
  if (unreliableFast && fastDc && fastDc.readyState === 'open') {
    try {
      fastDc.send(JSON.stringify(payload));
      if (useCallStore.getState().rcTransport !== 'dc') {
        useCallStore.setState({ rcTransport: 'dc' });
      }
      return true;
    } catch {
      // fall through to reliable dc
    }
  }
  // Reliable ordered DataChannel for clicks, keys, control messages, and fallback moves
  if (dc && dc.readyState === 'open') {
    try {
      dc.send(JSON.stringify(payload));
      if (useCallStore.getState().rcTransport !== 'dc') {
        useCallStore.setState({ rcTransport: 'dc' });
      }
      return true;
    } catch {
      // fall through to roomChannel
    }
  }
  if (roomChannel) {
    try {
      roomChannel.send({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'rc-msg', fromId: currentMyId || 'local', msg: payload },
      });
      if (useCallStore.getState().rcTransport !== 'broadcast') {
        useCallStore.setState({ rcTransport: 'broadcast' });
      }
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function handleControlMsg(msg: any) {
  if (!msg || typeof msg !== 'object') return;
  const state = useCallStore.getState();
  if (msg.type === 'screen-state') {
    useCallStore.setState({
      remoteIsSharingScreen: Boolean(msg.sharing),
      ...(msg.sharing ? {} : { rcControllingRemote: false }),
    });
  } else if (msg.type === 'rc-request') {
    useCallStore.setState({ rcRequestPendingFrom: msg.fromName || state.peerName || 'Remote user' });
  } else if (msg.type === 'rc-allow') {
    rawRcSentCount = 0;
    lastSentUiSyncAt = 0;
    const inferredPlatform: 'tauri' | 'electron' | 'web' | 'legacy' =
      msg.peerPlatform === 'tauri' ||
      msg.peerPlatform === 'electron' ||
      msg.peerPlatform === 'web' ||
      msg.peerPlatform === 'legacy'
        ? msg.peerPlatform
        : msg.desktopCapable === undefined
          ? 'legacy'
          : msg.desktopCapable
            ? 'electron'
            : 'web';
    useCallStore.setState({
      rcControllingRemote: true,
      rcRemoteDesktopCapable: Boolean(msg.desktopCapable),
      rcPeerPlatform: inferredPlatform,
      rcPeerVersion: typeof msg.peerVersion === 'string' ? msg.peerVersion : null,
      rcPeerRecvCount: 0,
      rcSentCount: 0,
    });
  } else if (msg.type === 'rc-deny') {
    useCallStore.setState({ rcControllingRemote: false, rcPeerPlatform: null, rcPeerVersion: null, rcPeerRecvCount: 0 });
  } else if (msg.type === 'rc-stop') {
    useCallStore.setState({ rcControllingRemote: false, rcPeerPlatform: null, rcPeerVersion: null, rcPeerRecvCount: 0 });
  } else if (msg.type === 'rc-ack') {
    if (typeof msg.recvCount === 'number') {
      useCallStore.setState({ rcPeerRecvCount: msg.recvCount });
    }
  } else if (msg.type === 'rc-input') {
    if (!useCallStore.getState().rcGrantedToRemote) return;
    const evt = msg.evt as RemoteControlEvent;
    if (window.electronAPI?.sendRemoteControlEvent) {
      window.electronAPI.sendRemoteControlEvent({
        ...evt,
        monitorIndex: useCallStore.getState().rcTargetMonitorIndex,
      });
    }
    rawRcRecvCount += 1;
    const now = Date.now();
    // Batch UI state updates to avoid re-rendering CallOverlay on every 120Hz mousemove!
    const patch: Partial<CallState> = {};
    if (evt.type === 'down' || rawRcRecvCount === 1 || now - lastRecvUiSyncAt >= 250) {
      lastRecvUiSyncAt = now;
      patch.rcRecvCount = rawRcRecvCount;
    }
    if (typeof evt.nx === 'number' && typeof evt.ny === 'number' && (evt.type !== 'move' || now - lastPointerUiSyncAt >= 80)) {
      lastPointerUiSyncAt = now;
      patch.remotePointer = { nx: evt.nx, ny: evt.ny, active: true };
    }
    if (Object.keys(patch).length > 0) {
      useCallStore.setState(patch);
    }
    if (evt.type === 'down' || rawRcRecvCount === 1 || now - lastRcAckSentAt >= 500) {
      lastRcAckSentAt = now;
      sendControlMsg({ type: 'rc-ack', recvCount: rawRcRecvCount });
    }
  }
}

function attachDataChannelHandlers(channel: RTCDataChannel) {
  if (channel.label === 'apex-remote-fast') {
    fastDc = channel;
    channel.onmessage = (ev) => {
      try {
        handleControlMsg(JSON.parse(ev.data));
      } catch {
        // ignore malformed packet
      }
    };
    return;
  }
  dc = channel;
  channel.onmessage = (ev) => {
    try {
      handleControlMsg(JSON.parse(ev.data));
    } catch {
      // ignore malformed packet
    }
  };
  channel.onopen = () => {
    const st = useCallStore.getState();
    if (st.isSharingScreen) {
      sendDataMsg({ type: 'screen-state', sharing: true });
    }
  };
}

async function createPeerConnection(isCaller: boolean, rId: string, myId: string) {
  if (pc) {
    try { pc.close(); } catch {}
  }
  pendingCandidates = [];
  const rtcConfig = await fetchRtcConfig();
  const peer = new RTCPeerConnection(rtcConfig);
  pc = peer;

  const remoteStream = new MediaStream();
  useCallStore.setState({ remoteStream });

  peer.ontrack = (event) => {
    const incomingTrack = event.track;
    if (incomingTrack) {
      // Replace any ended/old video track so renegotiated screen share displays immediately
      if (incomingTrack.kind === 'video') {
        remoteStream.getVideoTracks().forEach((old) => {
          if (old.id !== incomingTrack.id) {
            remoteStream.removeTrack(old);
          }
        });
      }
      if (!remoteStream.getTracks().some((t) => t.id === incomingTrack.id)) {
        remoteStream.addTrack(incomingTrack);
      }
      incomingTrack.onunmute = () => {
        useCallStore.setState({ remoteStream: new MediaStream(remoteStream.getTracks()) });
      };
    }
    event.streams[0]?.getTracks().forEach((track) => {
      if (track.kind === 'video') {
        remoteStream.getVideoTracks().forEach((old) => {
          if (old.id !== track.id) remoteStream.removeTrack(old);
        });
      }
      if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
        remoteStream.addTrack(track);
      }
    });
    useCallStore.setState({ remoteStream: new MediaStream(remoteStream.getTracks()) });
  };

  peer.onicecandidate = (event) => {
    if (event.candidate && roomChannel) {
      roomChannel.send({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'ice', fromId: myId, candidate: event.candidate.toJSON() },
      });
    }
  };

  peer.oniceconnectionstatechange = async () => {
    const st = peer.iceConnectionState;
    useCallStore.setState({ iceState: st });
    if (st === 'connected' || st === 'completed') {
      try {
        const stats = await peer.getStats();
        let mode: 'P2P' | 'TURN' | '' = '';
        stats.forEach((report: any) => {
          if (report.type === 'candidate-pair' && (report.nominated || report.state === 'succeeded')) {
            const localCand = report.localCandidateId ? stats.get(report.localCandidateId) : null;
            const remoteCand = report.remoteCandidateId ? stats.get(report.remoteCandidateId) : null;
            if (localCand?.candidateType === 'relay' || remoteCand?.candidateType === 'relay') {
              mode = 'TURN';
            } else if (!mode) {
              mode = 'P2P';
            }
          }
        });
        if (mode) useCallStore.setState({ iceMode: mode });
      } catch {
        // ignore stats error
      }
    }
  };

  peer.onconnectionstatechange = () => {
    if (peer.connectionState === 'connected') {
      useCallStore.setState({ status: 'connected' });
    } else if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
      useCallStore.setState({ iceState: peer.connectionState });
    }
  };

  const localStream = useCallStore.getState().localStream;
  if (localStream) {
    localStream.getTracks().forEach((track) => {
      const s = peer.addTrack(track, localStream);
      if (track.kind === 'video') videoSender = s;
    });
  }
  // Always ensure a bidirectional video transceiver exists so BOTH caller AND callee can share screen seamlessly!
  if (isCaller && !videoSender) {
    const tr = peer.addTransceiver('video', { direction: 'sendrecv' });
    videoSender = tr.sender;
  }

  if (isCaller) {
    const dataChannel = peer.createDataChannel('apex-remote', { ordered: true });
    attachDataChannelHandlers(dataChannel);
    const fastChannel = peer.createDataChannel('apex-remote-fast', {
      ordered: false,
      maxRetransmits: 0,
    });
    attachDataChannelHandlers(fastChannel);
  } else {
    peer.ondatachannel = (ev) => {
      attachDataChannelHandlers(ev.channel);
    };
  }

  return peer;
}

async function joinRoomChannel(roomId: string, myId: string, isCaller: boolean) {
  if (roomChannel) {
    try { getSupabase().removeChannel(roomChannel); } catch {}
  }
  const supabase = getSupabase();
  const ch = supabase.channel(`apex-call-${roomId}`, { config: { broadcast: { self: false } } });
  roomChannel = ch;

  ch.on('broadcast', { event: 'signal' }, async ({ payload }: any) => {
    if (!payload || payload.fromId === myId) return;

    if (payload.kind === 'accept') {
      clearRingTimer();
      useCallStore.setState({ status: 'connected' });
      const peer = await createPeerConnection(true, roomId, myId);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      ch.send({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'offer', fromId: myId, sdp: offer },
      });
    } else if (payload.kind === 'reject' || payload.kind === 'end') {
      resetCallState();
    } else if (payload.kind === 'offer') {
      const peer = pc || (await createPeerConnection(false, roomId, myId));
      // Avoid glare InvalidStateError when both peers renegotiate simultaneously
      if (peer.signalingState !== 'stable') {
        try {
          await peer.setLocalDescription({ type: 'rollback' });
        } catch {
          // ignore if rollback not supported in current state
        }
      }
      await peer.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      // Ensure our video transceiver (if created by remote offer) is sendrecv so we can share screen back!
      const vTr = peer.getTransceivers().find((tr) => tr.receiver.track?.kind === 'video');
      if (vTr) {
        if (vTr.direction === 'recvonly' || vTr.direction === 'inactive') {
          try { vTr.direction = 'sendrecv'; } catch {}
        }
        videoSender = vTr.sender;
      }
      for (const cand of pendingCandidates) {
        await peer.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      pendingCandidates = [];
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      ch.send({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'answer', fromId: myId, sdp: answer },
      });
      useCallStore.setState({ status: 'connected' });
    } else if (payload.kind === 'answer' && pc) {
      if (pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        for (const cand of pendingCandidates) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        pendingCandidates = [];
      }
    } else if (payload.kind === 'screen-state') {
      useCallStore.setState({
        remoteIsSharingScreen: Boolean(payload.sharing),
        ...(payload.sharing ? {} : { rcControllingRemote: false }),
      });
    } else if (payload.kind === 'rc-msg' && payload.msg) {
      handleControlMsg(payload.msg);
    } else if (payload.kind === 'ice' && payload.candidate) {
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
      } else {
        pendingCandidates.push(payload.candidate);
      }
    }
  });

  await new Promise<void>((resolve) => {
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') resolve();
    });
  });
}

async function acquireLocalMedia(withVideo: boolean): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true, video: withVideo });
  } catch {
    if (withVideo) {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch {
        return null;
      }
    }
    return null;
  }
}

export const useCallStore = create<CallState>((set, get) => ({
  status: 'idle',
  callId: null,
  roomId: null,
  peerName: '',
  incomingCall: null,
  localStream: null,
  remoteStream: null,
  isMicMuted: false,
  isCameraOn: false,
  isSharingScreen: false,
  remoteIsSharingScreen: false,
  isMinimized: false,
  rcRequestPendingFrom: null,
  rcGrantedToRemote: false,
  rcControllingRemote: false,
  rcRemoteDesktopCapable: false,
  rcPeerPlatform: null,
  rcPeerVersion: null,
  rcPeerRecvCount: 0,
  rcSentCount: 0,
  rcRecvCount: 0,
  rcTransport: 'none',
  remotePointer: null,
  iceState: 'new',
  iceMode: '',
  turnConfigured: false,
  rcTargetMonitorIndex: 0,
  rcMonitorAutoMatched: false,
  setRcTargetMonitorIndex: (idx: number, manual = true) =>
    set({ rcTargetMonitorIndex: idx, ...(manual ? { rcMonitorAutoMatched: false } : {}) }),

  initGlobalListener: (currentUserId: string) => {
    currentMyId = currentUserId;
    if (globalChannel) {
      try { getSupabase().removeChannel(globalChannel); } catch {}
    }
    const supabase = getSupabase();
    const ch = supabase.channel('apex-call-global', { config: { broadcast: { self: false } } });
    globalChannel = ch;
    ch.on('broadcast', { event: 'call-invite' }, ({ payload }: any) => {
      if (!payload || payload.callerId === currentUserId) return;
      const targets: string[] = Array.isArray(payload.targetUserIds) ? payload.targetUserIds : [];
      if (!targets.includes(currentUserId)) return;
      if (get().status !== 'idle') return;
      const callId = payload.callId || `${payload.roomId}-${Date.now()}`;
      clearRingTimer();
      set({
        status: 'ringing',
        callId,
        roomId: payload.roomId,
        peerName: payload.callerName || 'Caller',
        incomingCall: {
          callId,
          roomId: payload.roomId,
          callerId: payload.callerId,
          callerName: payload.callerName || 'Caller',
          withVideo: Boolean(payload.withVideo),
        },
        isMinimized: false,
      });
      // Safety auto-dismiss ringing after 45s in case caller closed abruptly
      ringTimer = setTimeout(() => {
        if (get().status === 'ringing' && get().callId === callId) {
          resetCallState();
        }
      }, 45_000);
    })
      .on('broadcast', { event: 'call-accepted' }, ({ payload }: any) => {
        // Sync same user's other open windows (e.g. App answered -> Quick immediately stops ringing!)
        if (!payload || payload.userId !== currentUserId) return;
        const st = get();
        if (st.status === 'ringing' && (st.callId === payload.callId || st.roomId === payload.roomId)) {
          clearRingTimer();
          set({ status: 'idle', callId: null, roomId: null, incomingCall: null });
        }
      })
      .on('broadcast', { event: 'call-rejected' }, ({ payload }: any) => {
        // Sync same user's other open windows (e.g. declined in App -> Quick stops ringing!)
        if (!payload || payload.userId !== currentUserId) return;
        const st = get();
        if (st.status === 'ringing' && (st.callId === payload.callId || st.roomId === payload.roomId)) {
          clearRingTimer();
          set({ status: 'idle', callId: null, roomId: null, incomingCall: null });
        }
      })
      .on('broadcast', { event: 'call-ended' }, ({ payload }: any) => {
        // Sync ALL participants — including callees who haven't answered yet and only listen on globalChannel!
        if (!payload) return;
        const st = get();
        const match =
          (payload.callId && st.callId === payload.callId) ||
          (payload.roomId && st.roomId === payload.roomId) ||
          (payload.roomId && st.incomingCall?.roomId === payload.roomId);
        if (match && st.status !== 'idle') {
          resetCallState();
        }
      });
    ch.subscribe();
    return () => {
      try { supabase.removeChannel(ch); } catch {}
      if (globalChannel === ch) globalChannel = null;
    };
  },

  startOutgoingCall: async ({ roomId, callerId, callerName, targetUserIds, peerName, withVideo }) => {
    cleanupCallResources();
    currentMyId = callerId;
    const callId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${roomId}-${Date.now()}`;
    const stream = await acquireLocalMedia(withVideo);
    cameraTrack = stream?.getVideoTracks()[0] || null;
    set({
      status: 'calling',
      callId,
      roomId,
      peerName,
      incomingCall: null,
      localStream: stream,
      remoteStream: null,
      isMicMuted: false,
      isCameraOn: Boolean(cameraTrack),
      isSharingScreen: false,
      remoteIsSharingScreen: false,
      isMinimized: false,
      rcRequestPendingFrom: null,
      rcGrantedToRemote: false,
      rcControllingRemote: false,
      remotePointer: null,
    });

    await joinRoomChannel(roomId, callerId, true);
    if (globalChannel) {
      globalChannel.send({
        type: 'broadcast',
        event: 'call-invite',
        payload: { callId, roomId, callerId, callerName, targetUserIds, withVideo },
      });
    }
    ringTimer = setTimeout(() => {
      if (get().status === 'calling' && get().callId === callId) {
        get().endCall();
      }
    }, 45_000);
  },

  acceptIncomingCall: async (withVideo, myId) => {
    const inc = get().incomingCall;
    if (!inc) return;
    clearRingTimer();
    currentMyId = myId;
    // Immediately dismiss ringing UI on this user's other windows (App <-> Quick <-> Web)
    if (globalChannel) {
      globalChannel.send({
        type: 'broadcast',
        event: 'call-accepted',
        payload: { callId: inc.callId, roomId: inc.roomId, userId: myId },
      });
    }
    const stream = await acquireLocalMedia(withVideo);
    cameraTrack = stream?.getVideoTracks()[0] || null;
    set({
      status: 'connected',
      callId: inc.callId,
      roomId: inc.roomId,
      peerName: inc.callerName,
      incomingCall: null,
      localStream: stream,
      isMicMuted: false,
      isCameraOn: Boolean(cameraTrack),
      isSharingScreen: false,
      isMinimized: false,
    });
    await joinRoomChannel(inc.roomId, myId, false);
    await createPeerConnection(false, inc.roomId, myId);
    roomChannel?.send({
      type: 'broadcast',
      event: 'signal',
      payload: { kind: 'accept', fromId: myId },
    });
  },

  rejectIncomingCall: () => {
    const inc = get().incomingCall;
    clearRingTimer();
    if (inc) {
      if (globalChannel && currentMyId) {
        globalChannel.send({
          type: 'broadcast',
          event: 'call-rejected',
          payload: { callId: inc.callId, roomId: inc.roomId, userId: currentMyId },
        });
      }
      const supabase = getSupabase();
      const ch = supabase.channel(`apex-call-${inc.roomId}`);
      ch.subscribe((st) => {
        if (st === 'SUBSCRIBED') {
          ch.send({ type: 'broadcast', event: 'signal', payload: { kind: 'reject', fromId: currentMyId || 'callee' } });
          setTimeout(() => supabase.removeChannel(ch), 300);
        }
      });
    }
    set({ status: 'idle', callId: null, roomId: null, incomingCall: null });
  },

  endCall: () => {
    const { callId, roomId } = get();
    if (globalChannel && (callId || roomId)) {
      globalChannel.send({
        type: 'broadcast',
        event: 'call-ended',
        payload: { callId, roomId, byUserId: currentMyId },
      });
    }
    if (roomChannel) {
      roomChannel.send({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'end', fromId: currentMyId || 'local' },
      });
    }
    resetCallState();
  },

  toggleMic: () => {
    const stream = get().localStream;
    if (!stream) return;
    const nextMuted = !get().isMicMuted;
    stream.getAudioTracks().forEach((t) => { t.enabled = !nextMuted; });
    set({ isMicMuted: nextMuted });
  },

  toggleCamera: async () => {
    const { isCameraOn, localStream, isSharingScreen } = get();
    if (!localStream || isSharingScreen) return;
    if (isCameraOn && cameraTrack) {
      cameraTrack.enabled = false;
      set({ isCameraOn: false });
      return;
    }
    if (cameraTrack) {
      cameraTrack.enabled = true;
      set({ isCameraOn: true });
      return;
    }
    try {
      const cam = await navigator.mediaDevices.getUserMedia({ video: true });
      const vTrack = cam.getVideoTracks()[0];
      if (!vTrack) return;
      cameraTrack = vTrack;
      localStream.addTrack(vTrack);
      const sender = pc?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(vTrack);
      } else if (pc) {
        pc.addTrack(vTrack, localStream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        roomChannel?.send({
          type: 'broadcast',
          event: 'signal',
          payload: { kind: 'offer', fromId: currentMyId || 'local', sdp: offer },
        });
      }
      set({ isCameraOn: true, localStream: new MediaStream(localStream.getTracks()) });
    } catch {
      // camera unavailable
    }
  },

  toggleScreenShare: async () => {
    const { isSharingScreen, localStream } = get();
    if (isSharingScreen) {
      screenStream?.getTracks().forEach((t) => t.stop());
      screenStream = null;
      const sender =
        videoSender ||
        pc?.getSenders().find((s) => s.track?.kind === 'video') ||
        pc?.getTransceivers().find((tr) => tr.receiver.track?.kind === 'video')?.sender ||
        null;
      if (sender) {
        await sender.replaceTrack(cameraTrack && get().isCameraOn ? cameraTrack : null).catch(() => {});
      }
      sendDataMsg({ type: 'screen-state', sharing: false });
      roomChannel?.send({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'screen-state', fromId: currentMyId || 'local', sharing: false },
      });
      window.electronAPI?.stopRemoteControl?.();
      set({
        isSharingScreen: false,
        rcGrantedToRemote: false,
        rcMonitorAutoMatched: false,
        rcRequestPendingFrom: null,
        remotePointer: null,
      });
      return;
    }

    try {
      let scr: MediaStream;
      try {
        scr = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: 60, max: 60 },
            cursor: 'always',
          } as MediaTrackConstraints,
          audio: false,
        });
      } catch {
        scr = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      }
      const sTrack = scr.getVideoTracks()[0];
      if (!sTrack) return;
      try {
        if ('contentHint' in sTrack) (sTrack as MediaStreamTrack & { contentHint: string }).contentHint = 'motion';
      } catch {}
      screenStream = scr;
      sTrack.onended = () => {
        if (get().isSharingScreen) get().toggleScreenShare();
      };

      // Auto-detect which physical monitor was shared (logs exact label/settings in debug.log!)
      if (window.electronAPI?.resolveSharedMonitor) {
        const settings = (typeof sTrack.getSettings === 'function' ? sTrack.getSettings() : {}) as MediaTrackSettings & {
          displaySurface?: string;
        };
        window.electronAPI
          .resolveSharedMonitor({
            label: sTrack.label || '',
            width: Number(settings.width || 0),
            height: Number(settings.height || 0),
            displaySurface: String(settings.displaySurface || ''),
          })
          .then((idx) => {
            if (typeof idx === 'number' && idx >= 0) {
              set({ rcTargetMonitorIndex: idx, rcMonitorAutoMatched: true });
            } else {
              set({ rcMonitorAutoMatched: false });
            }
          })
          .catch(() => {});
      }

      const vTr =
        pc?.getTransceivers().find((tr) => tr.sender === videoSender || tr.receiver.track?.kind === 'video') ||
        null;
      const existingSender =
        vTr?.sender ||
        videoSender ||
        pc?.getSenders().find((s) => s.track?.kind === 'video') ||
        null;

      if (existingSender && pc) {
        videoSender = existingSender;
        const needsRenegotiate = Boolean(vTr && vTr.currentDirection !== 'sendrecv' && vTr.currentDirection !== 'sendonly');
        if (vTr && vTr.direction !== 'sendrecv') {
          try { vTr.direction = 'sendrecv'; } catch {}
        }
        await existingSender.replaceTrack(sTrack);
        tuneVideoSenderForLowLatency(existingSender);
        // Always renegotiate if direction wasn't already sendrecv (fixes callee sharing on audio-only calls!)
        if (needsRenegotiate) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          roomChannel?.send({
            type: 'broadcast',
            event: 'signal',
            payload: { kind: 'offer', fromId: currentMyId || 'local', sdp: offer },
          });
        }
      } else if (pc) {
        // Ensure track is ALWAYS added & renegotiated even when localStream is null (no mic/camera)!
        const targetStream = localStream || scr;
        videoSender = pc.addTrack(sTrack, targetStream);
        tuneVideoSenderForLowLatency(videoSender);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        roomChannel?.send({
          type: 'broadcast',
          event: 'signal',
          payload: { kind: 'offer', fromId: currentMyId || 'local', sdp: offer },
        });
      }

      // Mirror shared screen into localStream preview for sharer
      const audioTracks = localStream?.getAudioTracks() || [];
      set({
        isSharingScreen: true,
        localStream: new MediaStream([...audioTracks, sTrack]),
      });

      sendControlMsg({ type: 'screen-state', sharing: true });
      roomChannel?.send({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'screen-state', fromId: currentMyId || 'local', sharing: true },
      });
    } catch (err) {
      console.warn('Screen share cancelled or failed:', err);
    }
  },

  toggleMinimize: () => set((s) => ({ isMinimized: !s.isMinimized })),

  requestRemoteControl: (myName: string) => {
    sendControlMsg({ type: 'rc-request', fromName: myName });
  },

  respondRemoteControl: (allow: boolean) => {
    if (allow) {
      const api = window.electronAPI as (Window['electronAPI'] & { isTauri?: boolean; isElectron?: boolean }) | undefined;
      const peerPlatform: 'tauri' | 'electron' | 'web' = api?.isTauri
        ? 'tauri'
        : api?.isElectron
          ? 'electron'
          : 'web';
      lastRcAckSentAt = 0;
      rawRcRecvCount = 0;
      lastRecvUiSyncAt = 0;
      sendControlMsg({
        type: 'rc-allow',
        desktopCapable: Boolean(api?.sendRemoteControlEvent),
        peerPlatform,
        peerVersion: APP_VERSION,
      });
      set({ rcRequestPendingFrom: null, rcGrantedToRemote: true, rcRecvCount: 0 });
    } else {
      sendControlMsg({ type: 'rc-deny' });
      set({ rcRequestPendingFrom: null, rcGrantedToRemote: false });
    }
  },

  stopRemoteControl: () => {
    if (get().rcGrantedToRemote) {
      window.electronAPI?.stopRemoteControl?.();
      sendControlMsg({ type: 'rc-stop' });
      set({ rcGrantedToRemote: false, remotePointer: null });
    }
    if (get().rcControllingRemote) {
      sendControlMsg({ type: 'rc-stop' });
      set({ rcControllingRemote: false });
    }
  },

  sendRemoteControlInput: (evt: RemoteControlEvent) => {
    if (!get().rcControllingRemote) return;
    const isMove = evt.type === 'move';
    const ok = sendControlMsg({ type: 'rc-input', evt }, isMove);
    if (ok) {
      rawRcSentCount += 1;
      const now = Date.now();
      if (!isMove || rawRcSentCount === 1 || now - lastSentUiSyncAt >= 250) {
        lastSentUiSyncAt = now;
        set({ rcSentCount: rawRcSentCount });
      }
    }
  },
}));
