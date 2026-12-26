import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ActiveCallSession } from '../types';
import { formatDuration } from '../utils/api';
import { Avatar } from './Avatar';

interface CallOverlayProps {
  session: ActiveCallSession;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  mediaNotice?: string;
  onAccept: () => void;
  onReject: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleSpeaker: () => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  session,
  localStream,
  remoteStream,
  mediaNotice,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onToggleSpeaker,
}) => {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (session.state !== 'connected' || !session.startedAt) {
      setElapsed(0);
      return;
    }
    const tick = () => setElapsed(Math.floor((Date.now() - session.startedAt!) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [session.state, session.startedAt]);

  const statusLabel = () => {
    if (session.state === 'connected') return formatDuration(elapsed);
    if (session.state === 'connecting') return 'Connecting...';
    if (session.direction === 'incoming') {
      return `Incoming ${session.type === 'video' ? 'video' : 'voice'} call`;
    }
    return `Calling (${session.type === 'video' ? 'Video' : 'Voice'})...`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0B141A] text-white flex flex-col justify-between">
      {/* Remote Video Background (if video call & stream active) */}
      {session.type === 'video' && remoteStream && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          muted={!session.speakerOn}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-black/60 via-transparent to-black/75">
        <div className="space-y-4">
          <div className="mx-auto inline-flex rounded-full p-2 ring-1 ring-white/15 bg-white/5">
            <Avatar src={session.peerAvatar} name={session.peerName} size="xl" />
          </div>
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              {session.peerName}
            </h2>
            <p className="text-sm font-mono text-emerald-300 mt-1.5 tabular-nums">
              {statusLabel()}
            </p>
          </div>
          {mediaNotice && (
            <p className="text-xs text-slate-300 max-w-xs mx-auto bg-black/40 px-3 py-1.5 rounded-lg">
              {mediaNotice}
            </p>
          )}
        </div>

        {/* Local video preview PIP */}
        {session.type === 'video' && localStream && !session.cameraOff && (
          <div className="absolute bottom-6 right-6 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden border border-white/25 bg-slate-900 shadow-xl">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <footer className="relative z-10 pb-10 pt-6 px-6 flex items-center justify-center gap-4 sm:gap-6">
        {session.direction === 'incoming' && session.state === 'ringing' ? (
          <>
            <button
              onClick={onReject}
              className="h-16 w-16 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
              aria-label="Decline call"
            >
              <PhoneOff className="h-6 w-6" />
            </button>
            <button
              onClick={onAccept}
              className="h-16 w-16 rounded-full bg-[#00A884] hover:bg-[#029676] text-[#0B141A] flex items-center justify-center shadow-lg transition-transform active:scale-95"
              aria-label="Accept call"
            >
              <Phone className="h-6 w-6" />
            </button>
          </>
        ) : (
          <>
            <button
              onClick={onToggleMute}
              className={`h-13 w-13 rounded-full flex items-center justify-center transition-colors ${
                session.muted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
              aria-label={session.muted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {session.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
            {session.type === 'video' && (
              <button
                onClick={onToggleCamera}
                className={`h-13 w-13 rounded-full flex items-center justify-center transition-colors ${
                  session.cameraOff ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                aria-label={session.cameraOff ? 'Turn camera on' : 'Turn camera off'}
              >
                {session.cameraOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
              </button>
            )}
            <button
              onClick={onToggleSpeaker}
              className={`h-13 w-13 rounded-full flex items-center justify-center transition-colors ${
                !session.speakerOn ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
              aria-label={session.speakerOn ? 'Mute speaker' : 'Unmute speaker'}
            >
              {session.speakerOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            </button>
            <button
              onClick={onEnd}
              className="h-14 w-14 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
              aria-label="End call"
            >
              <PhoneOff className="h-6 w-6" />
            </button>
          </>
        )}
      </footer>
    </div>
  );
};
