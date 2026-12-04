import { create } from 'zustand';
import { getSupabase } from './supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

export type CallStatus = 'idle' | 'calling' | 'ringing' | 'connected';

export interface IncomingCallInfo {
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
}

interface CallState {
  status: CallStatus;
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
  remotePointer: RemotePointer | null;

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

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

let pc: RTCPeerConnection | null = null;
let dc: RTCDataChannel | null = null;
let roomChannel: RealtimeChannel | null = null;
let globalChannel: RealtimeChannel | null = null;
let screenStream: MediaStream | null = null;
let cameraTrack: MediaStreamTrack | null = null;
let pendingCandidates: RTCIceCandidateInit[] = [];

function cleanupCallResources() {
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

function attachDataChannelHandlers(channel: RTCDataChannel) {
  dc = channel;
  channel.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      const state = useCallStore.getState();
      if (msg.type === 'screen-state') {
        useCallStore.setState({
          remoteIsSharingScreen: Boolean(msg.sharing),
          ...(msg.sharing ? {} : { rcControllingRemote: false }),
        });
      } else if (msg.type === 'rc-request') {
        useCallStore.setState({ rcRequestPendingFrom: msg.fromName || state.peerName || 'Remote user' });
      } else if (msg.type === 'rc-allow') {
        useCallStore.setState({
          rcControllingRemote: true,
          rcRemoteDesktopCapable: Boolean(msg.desktopCapable),
        });
      } else if (msg.type === 'rc-deny') {
        useCallStore.setState({ rcControllingRemote: false });
      } else if (msg.type === 'rc-stop') {
        useCallStore.setState({ rcControllingRemote: false });
      } else if (msg.type === 'rc-input') {
        if (!useCallStore.getState().rcGrantedToRemote) return;
        const evt = msg.evt as RemoteControlEvent;
        if (window.electronAPI?.sendRemoteControlEvent) {
          window.electronAPI.sendRemoteControlEvent(evt);
        }
        if (typeof evt.nx === 'number' && typeof evt.ny === 'number') {
          useCallStore.setState({ remotePointer: { nx: evt.nx, ny: evt.ny, active: true } });
        }
      }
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
  const peer = new RTCPeerConnection(RTC_CONFIG);
  pc = peer;

  const remoteStream = new MediaStream();
  useCallStore.setState({ remoteStream });

  peer.ontrack = (event) => {
    event.streams[0]?.getTracks().forEach((track) => {
      if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
        remoteStream.addTrack(track);
      }
    });
    if (event.track && !remoteStream.getTracks().some((t) => t.id === event.track.id)) {
      remoteStream.addTrack(event.track);
    }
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

  peer.onconnectionstatechange = () => {
    if (peer.connectionState === 'connected') {
      useCallStore.setState({ status: 'connected' });
    } else if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
      // handled on hangup
    }
  };

  const localStream = useCallStore.getState().localStream;
  if (localStream) {
    localStream.getTracks().forEach((track) => peer.addTrack(track, localStream));
  }

  if (isCaller) {
    const dataChannel = peer.createDataChannel('apex-remote');
    attachDataChannelHandlers(dataChannel);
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
      cleanupCallResources();
      useCallStore.setState({
        status: 'idle',
        roomId: null,
        incomingCall: null,
        localStream: null,
        remoteStream: null,
        isSharingScreen: false,
        remoteIsSharingScreen: false,
        rcRequestPendingFrom: null,
        rcGrantedToRemote: false,
        rcControllingRemote: false,
        remotePointer: null,
      });
    } else if (payload.kind === 'offer') {
      const peer = pc || (await createPeerConnection(false, roomId, myId));
      await peer.setRemoteDescription(new RTCSessionDescription(payload.sdp));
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
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      for (const cand of pendingCandidates) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      pendingCandidates = [];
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
  remotePointer: null,

  initGlobalListener: (currentUserId: string) => {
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
      set({
        status: 'ringing',
        roomId: payload.roomId,
        peerName: payload.callerName || 'Caller',
        incomingCall: {
          roomId: payload.roomId,
          callerId: payload.callerId,
          callerName: payload.callerName || 'Caller',
          withVideo: Boolean(payload.withVideo),
        },
        isMinimized: false,
      });
    });
    ch.subscribe();
    return () => {
      try { supabase.removeChannel(ch); } catch {}
      if (globalChannel === ch) globalChannel = null;
    };
  },

  startOutgoingCall: async ({ roomId, callerId, callerName, targetUserIds, peerName, withVideo }) => {
    cleanupCallResources();
    const stream = await acquireLocalMedia(withVideo);
    cameraTrack = stream?.getVideoTracks()[0] || null;
    set({
      status: 'calling',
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
        payload: { roomId, callerId, callerName, targetUserIds, withVideo },
      });
    }
  },

  acceptIncomingCall: async (withVideo, myId) => {
    const inc = get().incomingCall;
    if (!inc) return;
    const stream = await acquireLocalMedia(withVideo);
    cameraTrack = stream?.getVideoTracks()[0] || null;
    set({
      status: 'connected',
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
    if (inc) {
      const supabase = getSupabase();
      const ch = supabase.channel(`apex-call-${inc.roomId}`);
      ch.subscribe((st) => {
        if (st === 'SUBSCRIBED') {
          ch.send({ type: 'broadcast', event: 'signal', payload: { kind: 'reject', fromId: 'callee' } });
          setTimeout(() => supabase.removeChannel(ch), 300);
        }
      });
    }
    set({ status: 'idle', roomId: null, incomingCall: null });
  },

  endCall: () => {
    if (roomChannel) {
      roomChannel.send({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'end', fromId: 'local' },
      });
    }
    cleanupCallResources();
    set({
      status: 'idle',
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
      remotePointer: null,
    });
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
          payload: { kind: 'offer', fromId: 'renegotiate', sdp: offer },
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
      const sender = pc?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(cameraTrack && get().isCameraOn ? cameraTrack : null).catch(() => {});
      }
      sendDataMsg({ type: 'screen-state', sharing: false });
      window.electronAPI?.stopRemoteControl?.();
      set({
        isSharingScreen: false,
        rcGrantedToRemote: false,
        rcRequestPendingFrom: null,
        remotePointer: null,
      });
      return;
    }

    try {
      const scr = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const sTrack = scr.getVideoTracks()[0];
      if (!sTrack) return;
      screenStream = scr;
      sTrack.onended = () => {
        if (get().isSharingScreen) get().toggleScreenShare();
      };

      const sender = pc?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(sTrack);
      } else if (pc && localStream) {
        pc.addTrack(sTrack, localStream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        roomChannel?.send({
          type: 'broadcast',
          event: 'signal',
          payload: { kind: 'offer', fromId: 'renegotiate', sdp: offer },
        });
      }
      sendDataMsg({ type: 'screen-state', sharing: true });
      set({ isSharingScreen: true });
    } catch (err) {
      console.warn('Screen share cancelled or failed:', err);
    }
  },

  toggleMinimize: () => set((s) => ({ isMinimized: !s.isMinimized })),

  requestRemoteControl: (myName: string) => {
    sendDataMsg({ type: 'rc-request', fromName: myName });
  },

  respondRemoteControl: (allow: boolean) => {
    if (allow) {
      sendDataMsg({
        type: 'rc-allow',
        desktopCapable: Boolean(window.electronAPI?.sendRemoteControlEvent),
      });
      set({ rcRequestPendingFrom: null, rcGrantedToRemote: true });
    } else {
      sendDataMsg({ type: 'rc-deny' });
      set({ rcRequestPendingFrom: null, rcGrantedToRemote: false });
    }
  },

  stopRemoteControl: () => {
    if (get().rcGrantedToRemote) {
      window.electronAPI?.stopRemoteControl?.();
      sendDataMsg({ type: 'rc-stop' });
      set({ rcGrantedToRemote: false, remotePointer: null });
    }
    if (get().rcControllingRemote) {
      sendDataMsg({ type: 'rc-stop' });
      set({ rcControllingRemote: false });
    }
  },

  sendRemoteControlInput: (evt: RemoteControlEvent) => {
    if (!get().rcControllingRemote) return;
    sendDataMsg({ type: 'rc-input', evt });
  },
}));
