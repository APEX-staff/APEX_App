import React, { useEffect, useRef, useState } from 'react';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Monitor,
  MonitorOff,
  MousePointer2,
  Minimize2,
  Maximize2,
  Maximize,
  Minimize,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCallStore } from '@/services/callService';
import { useAppStore } from '@/store/useAppStore';

export const CallOverlay: React.FC = () => {
  const { currentUser } = useAppStore();
  const {
    status,
    peerName,
    incomingCall,
    localStream,
    remoteStream,
    isMicMuted,
    isCameraOn,
    isSharingScreen,
    remoteIsSharingScreen,
    isMinimized,
    rcRequestPendingFrom,
    rcGrantedToRemote,
    rcControllingRemote,
    rcRemoteDesktopCapable,
    rcPeerPlatform,
    rcPeerVersion,
    rcPeerRecvCount,
    rcSentCount,
    rcRecvCount,
    rcTransport,
    remotePointer,
    iceState,
    iceMode,
    rcTargetMonitorIndex,
    rcMonitorAutoMatched,
    setRcTargetMonitorIndex,
    acceptIncomingCall,
    rejectIncomingCall,
    endCall,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    toggleMinimize,
    requestRemoteControl,
    respondRemoteControl,
    stopRemoteControl,
    sendRemoteControlInput,
  } = useCallStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const lastMoveSentRef = useRef(0);
  const pendingMoveRef = useRef<{ nx: number; ny: number } | null>(null);
  const moveFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [videoSize, setVideoSize] = useState<string>('');
  const [monitors, setMonitors] = useState<Array<{ index: number; name: string; width: number; height: number; is_primary: boolean }>>([]);

  useEffect(() => {
    if ((!rcGrantedToRemote && !isSharingScreen) || !window.electronAPI?.getMonitors) return;
    window.electronAPI
      .getMonitors()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setMonitors(list);
          const prim = list.find((m) => m.is_primary);
          if (prim && rcTargetMonitorIndex >= list.length) {
            setRcTargetMonitorIndex(prim.index, false);
          }
        }
      })
      .catch(() => {});
  }, [rcGrantedToRemote, isSharingScreen]);

  useEffect(() => {
    return () => {
      if (moveFlushTimerRef.current) clearTimeout(moveFlushTimerRef.current);
    };
  }, []);

  // Callback ref guarantees srcObject is ALWAYS attached even when <video> mounts dynamically
  const attachRemoteVideo = React.useCallback(
    (el: HTMLVideoElement | null) => {
      (remoteVideoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
      if (el && remoteStream) {
        if (el.srcObject !== remoteStream) el.srcObject = remoteStream;
        el.play().catch(() => {});
      }
    },
    [remoteStream]
  );

  const attachLocalVideo = React.useCallback(
    (el: HTMLVideoElement | null) => {
      (localVideoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
      if (el && localStream) {
        if (el.srcObject !== localStream) el.srcObject = localStream;
        el.play().catch(() => {});
      }
    },
    [localStream]
  );

  const toggleFullscreen = async () => {
    const next = !isMaximized;
    setIsMaximized(next);
    try {
      if (next && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback keeps CSS w-screen h-screen maximized cleanly
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setIsMaximized(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const el = remoteVideoRef.current;
    if (el && remoteStream) {
      if (el.srcObject !== remoteStream) el.srcObject = remoteStream;
      el.play().catch(() => {});
    }
    const audioEl = remoteAudioRef.current;
    if (audioEl && remoteStream) {
      if (audioEl.srcObject !== remoteStream) audioEl.srcObject = remoteStream;
      audioEl.play().catch(() => {});
    }
  }, [remoteStream, isMinimized, remoteIsSharingScreen, rcControllingRemote]);

  useEffect(() => {
    const el = localVideoRef.current;
    if (el && localStream) {
      el.srcObject = localStream;
      el.play().catch(() => {});
    }
  }, [localStream, isMinimized, isSharingScreen, isCameraOn]);

  useEffect(() => {
    if (rcControllingRemote) {
      remoteVideoRef.current?.focus();
    }
  }, [rcControllingRemote]);

  if (status === 'idle') return null;

  // Incoming Call Banner
  if (status === 'ringing' && incomingCall) {
    return (
      <div className="fixed top-4 right-4 z-[90] w-[320px] rounded-[6px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[var(--apex-base-fg)] p-4 shadow-2xl space-y-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center animate-pulse shrink-0">
            <Phone size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-bold truncate">{incomingCall.callerName}</div>
            <div className="text-[11px] text-[#9A9A9A]">
              Incoming {incomingCall.withVideo ? 'video' : 'audio'} call...
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end space-x-2">
          <button
            type="button"
            onClick={() => rejectIncomingCall(currentUser.name)}
            className="px-3 h-[32px] rounded-[4px] bg-red-600 hover:bg-red-700 text-white text-[12px] font-medium flex items-center space-x-1.5"
          >
            <PhoneOff size={14} />
            <span>Decline</span>
          </button>
          <button
            type="button"
            onClick={() => acceptIncomingCall(incomingCall.withVideo, currentUser.id, currentUser.name)}
            className="px-3 h-[32px] rounded-[4px] bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-medium flex items-center space-x-1.5"
          >
            <Phone size={14} />
            <span>Accept</span>
          </button>
        </div>
      </div>
    );
  }

  // Normalized coordinates inside actual rendered video frame (accounting for object-contain letterboxing)
  const getNormalizedCoords = (e: React.MouseEvent<HTMLVideoElement>) => {
    const video = remoteVideoRef.current;
    if (!video) return null;
    const rect = video.getBoundingClientRect();
    const vw = video.videoWidth || rect.width;
    const vh = video.videoHeight || rect.height;
    const videoAspect = vw / vh;
    const boxAspect = rect.width / rect.height;
    let renderW = rect.width;
    let renderH = rect.height;
    let offsetX = 0;
    let offsetY = 0;
    if (boxAspect > videoAspect) {
      renderW = rect.height * videoAspect;
      offsetX = (rect.width - renderW) / 2;
    } else {
      renderH = rect.width / videoAspect;
      offsetY = (rect.height - renderH) / 2;
    }
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left - offsetX) / renderW));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top - offsetY) / renderH));
    return { nx, ny };
  };

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-[90] flex items-center space-x-2 rounded-[6px] border border-[var(--apex-popup-border)] bg-[#1A1A1A] text-white px-3 py-2 shadow-2xl">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        <span className="text-[12px] font-medium max-w-[140px] truncate">{peerName}</span>
        <button type="button" onClick={toggleMic} className="p-1.5 rounded hover:bg-white/10" title="Mute/Unmute">
          {isMicMuted ? <MicOff size={14} className="text-red-400" /> : <Mic size={14} />}
        </button>
        <button type="button" onClick={toggleMinimize} className="p-1.5 rounded hover:bg-white/10" title="Expand">
          <Maximize2 size={14} />
        </button>
        <button type="button" onClick={endCall} className="p-1.5 rounded bg-red-600 hover:bg-red-700" title="End Call">
          <PhoneOff size={14} />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center select-none ${isMaximized ? 'p-0' : 'p-4'}`}
    >
      <div
        className={`bg-[#181818] text-white flex flex-col overflow-hidden shadow-2xl transition-all ${
          isMaximized
            ? 'w-screen h-screen max-w-none rounded-none border-0'
            : 'w-full max-w-[1100px] h-[85vh] rounded-[6px] border border-[#3A3A3A]'
        }`}
      >
        {/* Top Bar */}
        <div className="h-12 px-4 border-b border-[#2E2E2E] flex items-center justify-between bg-[#202020] shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full ${iceState === 'failed' ? 'bg-red-500' : status === 'connected' && (iceState === 'connected' || iceState === 'completed') ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'}`} />
            <span className="text-[13px] font-semibold truncate">{peerName}</span>
            <span className={`text-[11px] ${iceState === 'failed' ? 'text-red-400 font-medium' : 'text-gray-400'}`}>
              {status === 'calling'
                ? 'Calling...'
                : iceState === 'failed'
                  ? 'Media Failed (Firewall/NAT)'
                  : iceState === 'checking' || iceState === 'new'
                    ? 'Connecting media...'
                    : iceMode
                      ? `Connected · ${iceMode}`
                      : 'Connected'}
            </span>
            {rcControllingRemote && (
              <span
                className={`px-2 py-0.5 rounded border text-[11px] ${
                  rcRemoteDesktopCapable
                    ? 'bg-emerald-600/30 border-emerald-500/50 text-emerald-300'
                    : 'bg-amber-600/30 border-amber-500/50 text-amber-200'
                }`}
              >
                RC Active · {rcTransport.toUpperCase()} · {rcSentCount} sent
                {rcRemoteDesktopCapable ? ` / ${rcPeerRecvCount} recv` : ''}
                {videoSize ? ` · ${videoSize}` : ''}{' '}
                {rcRemoteDesktopCapable
                  ? `(${(rcPeerPlatform || 'desktop').toUpperCase()}${rcPeerVersion ? ` v${rcPeerVersion}` : ''})`
                  : rcPeerPlatform === 'legacy'
                    ? '(Peer bản cũ <= v0.0.0.8 — mở APP_TAURI 0.0.0.0)'
                    : '(Peer trên Web — không điều khiển được Windows)'}
              </span>
            )}
            {rcGrantedToRemote && (
              <span className="px-2 py-0.5 rounded bg-amber-600/30 border border-amber-500/50 text-[11px] text-amber-300 inline-flex items-center gap-1.5">
                <span>
                  Being Controlled · {rcRecvCount} recv
                  {rcMonitorAutoMatched && monitors.length > 1 ? ` · Auto M${rcTargetMonitorIndex + 1}` : ''}
                </span>
                {monitors.length > 1 && (
                  <span className="inline-flex items-center gap-0.5 ml-1">
                    {monitors.map((m) => (
                      <button
                        key={m.index}
                        type="button"
                        onClick={() => setRcTargetMonitorIndex(m.index, true)}
                        className={`px-1.5 py-0.2 rounded text-[10px] font-semibold ${
                          rcTargetMonitorIndex === m.index
                            ? 'bg-emerald-500 text-black'
                            : 'bg-black/40 text-amber-200 hover:bg-black/60'
                        }`}
                        title={`Control Monitor ${m.index + 1} (${m.width}x${m.height}${m.is_primary ? ' Primary' : ''})`}
                      >
                        M{m.index + 1}
                      </button>
                    ))}
                  </span>
                )}
              </span>
            )}
          </div>
          <div className="flex items-center space-x-1.5">
            {remoteIsSharingScreen && !rcControllingRemote && (
              <button
                type="button"
                onClick={() => requestRemoteControl(currentUser.name)}
                className="px-2.5 h-[30px] rounded-[4px] bg-blue-600 hover:bg-blue-700 text-[12px] font-medium flex items-center space-x-1.5"
              >
                <MousePointer2 size={14} />
                <span>Request Control</span>
              </button>
            )}
            {(rcControllingRemote || rcGrantedToRemote) && (
              <button
                type="button"
                onClick={stopRemoteControl}
                className="px-2.5 h-[30px] rounded-[4px] bg-red-600 hover:bg-red-700 text-[12px] font-medium flex items-center space-x-1"
              >
                <X size={14} />
                <span>Stop Control</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center"
              title={isMaximized ? 'Exit full screen' : 'Full screen'}
            >
              {isMaximized ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>
            <button
              type="button"
              onClick={toggleMinimize}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center"
              title="Minimize"
            >
              <Minimize2 size={16} />
            </button>
          </div>
        </div>

        {/* Remote Control Request Banner for Sharer */}
        {rcRequestPendingFrom && (
          <div className="px-4 py-2 bg-blue-950/90 border-b border-blue-700 flex items-center justify-between text-[12px]">
            <div className="flex items-center space-x-2">
              <ShieldCheck size={16} className="text-blue-400" />
              <span>
                <b>{rcRequestPendingFrom}</b> is requesting remote control of your screen.
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => respondRemoteControl(false)}
                className="px-3 h-[28px] rounded bg-white/10 hover:bg-white/20"
              >
                Deny
              </button>
              <button
                type="button"
                onClick={() => respondRemoteControl(true)}
                className="px-3 h-[28px] rounded bg-emerald-600 hover:bg-emerald-700 font-medium"
              >
                Allow Control
              </button>
            </div>
          </div>
        )}

        {/* Always-mounted audio sink so voice plays even when no video track is shown */}
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

        {/* Main Video / Screen Stage */}
        <div className="flex-1 relative bg-[#111111] flex items-center justify-center overflow-hidden">
          {remoteStream && (remoteStream.getVideoTracks().length > 0 || remoteIsSharingScreen || rcControllingRemote) ? (
            <>
              <video
                ref={attachRemoteVideo}
                autoPlay
                muted
                playsInline
                disablePictureInPicture
                style={{ willChange: 'transform' }}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth > 0) setVideoSize(`${v.videoWidth}×${v.videoHeight}`);
                }}
                onResize={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth > 0) setVideoSize(`${v.videoWidth}×${v.videoHeight}`);
                }}
                onDoubleClick={toggleFullscreen}
                tabIndex={rcControllingRemote ? 0 : undefined}
                onContextMenu={(e) => {
                  if (rcControllingRemote) e.preventDefault();
                }}
                onMouseMove={(e) => {
                  if (!rcControllingRemote) return;
                  const pt = getNormalizedCoords(e);
                  if (!pt) return;
                  const now = performance.now();
                  // Ultra-low latency over unordered DataChannel (8ms ≈ 120Hz) with trailing flush so final pixel is exact
                  const minGap = rcTransport === 'dc' ? 8 : 40;
                  const elapsed = now - lastMoveSentRef.current;
                  if (elapsed >= minGap) {
                    lastMoveSentRef.current = now;
                    pendingMoveRef.current = null;
                    if (moveFlushTimerRef.current) {
                      clearTimeout(moveFlushTimerRef.current);
                      moveFlushTimerRef.current = null;
                    }
                    sendRemoteControlInput({ type: 'move', nx: pt.nx, ny: pt.ny });
                  } else {
                    pendingMoveRef.current = pt;
                    if (!moveFlushTimerRef.current) {
                      moveFlushTimerRef.current = setTimeout(() => {
                        moveFlushTimerRef.current = null;
                        const lastPt = pendingMoveRef.current;
                        pendingMoveRef.current = null;
                        if (lastPt) {
                          lastMoveSentRef.current = performance.now();
                          sendRemoteControlInput({ type: 'move', nx: lastPt.nx, ny: lastPt.ny });
                        }
                      }, Math.max(1, minGap - elapsed));
                    }
                  }
                }}
                onMouseDown={(e) => {
                  if (!rcControllingRemote) return;
                  if (e.button === 1 || e.button === 2) e.preventDefault();
                  const pt = getNormalizedCoords(e);
                  if (pt) {
                    pendingMoveRef.current = null;
                    if (moveFlushTimerRef.current) {
                      clearTimeout(moveFlushTimerRef.current);
                      moveFlushTimerRef.current = null;
                    }
                    lastMoveSentRef.current = performance.now();
                    sendRemoteControlInput({ type: 'down', nx: pt.nx, ny: pt.ny, button: e.button });
                  }
                }}
                onMouseUp={(e) => {
                  if (!rcControllingRemote) return;
                  if (e.button === 1 || e.button === 2) e.preventDefault();
                  const pt = getNormalizedCoords(e);
                  if (pt) sendRemoteControlInput({ type: 'up', nx: pt.nx, ny: pt.ny, button: e.button });
                }}
                onAuxClick={(e) => {
                  if (rcControllingRemote && e.button === 1) e.preventDefault();
                }}
                onWheel={(e) => {
                  if (!rcControllingRemote) return;
                  sendRemoteControlInput({ type: 'wheel', deltaY: e.deltaY });
                }}
                onKeyDown={(e) => {
                  if (!rcControllingRemote) return;
                  e.preventDefault();
                  sendRemoteControlInput({ type: 'keydown', keyCode: e.keyCode });
                }}
                onKeyUp={(e) => {
                  if (!rcControllingRemote) return;
                  e.preventDefault();
                  sendRemoteControlInput({ type: 'keyup', keyCode: e.keyCode });
                }}
                className={`w-full h-full object-contain outline-none ${rcControllingRemote ? 'cursor-default' : ''}`}
              />
              {remoteStream.getVideoTracks().length === 0 && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-gray-300 space-y-1.5 bg-black/60">
                  <Monitor size={28} className="animate-pulse text-blue-400" />
                  <div className="text-xs font-medium">Waiting for {peerName}&apos;s screen video...</div>
                </div>
              )}
              {rcControllingRemote && remoteStream.getVideoTracks().length > 0 && (
                <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-emerald-600/85 text-white text-[10px] font-medium shadow">
                  Controlling {peerName}&apos;s screen · Double-click to fullscreen
                </div>
              )}
            </>
          ) : isSharingScreen && localStream ? (
            <div className="w-full h-full flex flex-col items-center justify-center relative bg-black">
              <video
                ref={attachLocalVideo}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-contain"
              />
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-emerald-700/85 text-white text-[11px] font-medium shadow">
                You are sharing your screen{rcGrantedToRemote ? ` · Remote Control Active (${rcRecvCount} cmds)` : ''}
              </div>
            </div>
          ) : (
            <div className="text-center space-y-2 text-gray-400">
              <div className="w-16 h-16 mx-auto rounded-full bg-[#2A2A2A] flex items-center justify-center text-xl font-bold text-white">
                {(peerName || 'U').slice(0, 2).toUpperCase()}
              </div>
              <div className="text-sm font-medium text-white">{peerName}</div>
              <div className="text-xs">{status === 'calling' ? 'Ringing...' : 'Audio connected'}</div>
            </div>
          )}

          {/* Remote Pointer Overlay (useful when peer shares from browser) */}
          {remotePointer?.active && isSharingScreen && (
            <div
              style={{ left: `${remotePointer.nx * 100}%`, top: `${remotePointer.ny * 100}%` }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-red-500/80 border-2 border-white shadow"
            />
          )}

          {/* Local PiP Preview (when not already shown full stage as sharer) */}
          {localStream && (isCameraOn || (isSharingScreen && remoteStream && (remoteStream.getVideoTracks().length > 0 || remoteIsSharingScreen))) && (
            <video
              ref={attachLocalVideo}
              autoPlay
              muted
              playsInline
              className="absolute bottom-3 right-3 w-[200px] h-[120px] rounded-[4px] border border-[#444] bg-black object-cover shadow-lg"
            />
          )}
        </div>

        {/* Bottom Controls */}
        <div className="h-16 px-4 border-t border-[#2E2E2E] bg-[#202020] flex items-center justify-center space-x-3 shrink-0">
          <button
            type="button"
            onClick={toggleMic}
            className={`w-10 h-10 rounded-full flex items-center justify-center ${
              isMicMuted ? 'bg-red-600 text-white' : 'bg-[#323232] hover:bg-[#444]'
            }`}
            title={isMicMuted ? 'Unmute' : 'Mute'}
          >
            {isMicMuted ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <button
            type="button"
            onClick={toggleCamera}
            className={`w-10 h-10 rounded-full flex items-center justify-center ${
              isCameraOn ? 'bg-blue-600 text-white' : 'bg-[#323232] hover:bg-[#444]'
            }`}
            title={isCameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
          >
            {isCameraOn ? <Video size={18} /> : <VideoOff size={18} />}
          </button>
          <button
            type="button"
            onClick={toggleScreenShare}
            className={`px-3.5 h-10 rounded-full flex items-center space-x-2 text-[12px] font-medium ${
              isSharingScreen ? 'bg-emerald-600 text-white' : 'bg-[#323232] hover:bg-[#444]'
            }`}
            title="Share Screen"
          >
            {isSharingScreen ? <MonitorOff size={18} /> : <Monitor size={18} />}
            <span>{isSharingScreen ? 'Stop Share' : 'Share Screen'}</span>
          </button>
          <button
            type="button"
            onClick={endCall}
            className="w-12 h-10 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center"
            title="End Call"
          >
            <PhoneOff size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};
