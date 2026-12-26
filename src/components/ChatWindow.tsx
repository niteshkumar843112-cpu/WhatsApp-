import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Copy,
  Download,
  FileText,
  Flag,
  Image as ImageIcon,
  Info,
  Mic,
  MoreVertical,
  Paperclip,
  Pause,
  Pencil,
  Phone,
  Play,
  Reply,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { Chat, Message, PublicUser, UserProfile } from '../types';
import {
  formatDateDivider,
  formatDuration,
  formatFileSize,
  formatLastSeen,
  formatTime,
  safeUrl,
  uploadFile,
} from '../utils/api';
import { Avatar } from './Avatar';

interface ChatWindowProps {
  me: UserProfile;
  token: string;
  chat: Chat;
  messages: Message[];
  contacts: PublicUser[];
  typingUserIds: string[];
  highlightMessageId?: string | null;
  onBack: () => void;
  onOpenInfo: () => void;
  onSendMessage: (payload: {
    type: Message['type'];
    text: string;
    attachment?: Message['attachment'];
    replyToId?: string;
  }) => Promise<void>;
  onEditMessage: (messageId: string, text: string) => Promise<void>;
  onDeleteMessage: (messageId: string, scope: 'me' | 'everyone') => Promise<void>;
  onTyping: (isTyping: boolean) => void;
  onStartCall: (type: 'voice' | 'video', peer: PublicUser) => void;
  onToggleBlock: (targetId: string, currentlyBlocked: boolean) => void;
  onOpenReport: (targetUserId: string, messageId?: string) => void;
  onOpenLightbox: (url: string, alt: string) => void;
}

const QUICK_EMOJIS = ['😊', '😂', '❤️', '🙏', '👍', '🔥', '🎉', '✨', '😎', '☕', '🇮🇳', '👏'];

const VoiceBubble: React.FC<{ url: string; durationSec?: number; isMine: boolean }> = ({
  url,
  durationSec = 0,
  isMine,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [total, setTotal] = useState(durationSec);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  };

  const progress = total > 0 ? Math.min(100, (current / total) * 100) : 0;
  const bars = [35, 60, 45, 80, 55, 95, 70, 40, 85, 65, 50, 75, 45, 90, 55, 35, 70, 48];

  return (
    <div className="flex items-center gap-3 min-w-[210px] py-1">
      <audio
        ref={audioRef}
        src={safeUrl(url)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onLoadedMetadata={(e) => {
          const dur = (e.target as HTMLAudioElement).duration;
          if (Number.isFinite(dur) && dur > 0) setTotal(dur);
        }}
        onTimeUpdate={(e) => setCurrent((e.target as HTMLAudioElement).currentTime)}
        preload="metadata"
      />
      <button
        type="button"
        onClick={togglePlay}
        className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          isMine
            ? 'bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A]'
            : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white'
        }`}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
      </button>
      <div className="flex-1 space-y-1.5">
        <div className="flex items-center gap-[2px] h-6">
          {bars.map((h, i) => {
            const active = (i / bars.length) * 100 <= progress;
            return (
              <span
                key={i}
                className={`flex-1 rounded-full transition-colors ${
                  active
                    ? 'bg-[#0B6E4F] dark:bg-[#00A884]'
                    : 'bg-slate-300/90 dark:bg-slate-500/70'
                }`}
                style={{ height: `${h}%` }}
              />
            );
          })}
        </div>
        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-300 tabular-nums">
          {formatDuration(playing ? current : total)}
        </div>
      </div>
    </div>
  );
};

export const ChatWindow: React.FC<ChatWindowProps> = ({
  me,
  token,
  chat,
  messages,
  contacts,
  typingUserIds,
  highlightMessageId,
  onBack,
  onOpenInfo,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onTyping,
  onStartCall,
  onToggleBlock,
  onOpenReport,
  onOpenLightbox,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [menuMsgId, setMenuMsgId] = useState<string | null>(null);
  const [deleteDialogMsg, setDeleteDialogMsg] = useState<Message | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const contactMap = useMemo(() => {
    const map = new Map<string, PublicUser>();
    contacts.forEach((c) => map.set(c.id, c));
    return map;
  }, [contacts]);

  const peer = useMemo(() => {
    if (chat.type !== 'personal') return undefined;
    const peerId = chat.memberIds.find((id) => id !== me.id);
    return peerId ? contactMap.get(peerId) : undefined;
  }, [chat, me.id, contactMap]);

  const isBlocked = peer ? me.blockedUserIds.includes(peer.id) : false;
  const isAdmin = chat.adminIds.includes(me.id);
  const canSendInGroup = chat.type !== 'group' || !chat.groupSettings.onlyAdminsCanSend || isAdmin;

  const activeTypers = typingUserIds.filter((id) => id !== me.id);

  useEffect(() => {
    if (highlightMessageId) {
      const el = document.getElementById(`msg-${highlightMessageId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, chat.id, highlightMessageId]);

  useEffect(() => {
    return () => {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    onTyping(true);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => onTyping(false), 1400);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setUploadError('');
    try {
      if (editingMsg) {
        await onEditMessage(editingMsg.id, text);
        setEditingMsg(null);
      } else {
        await onSendMessage({
          type: 'text',
          text,
          replyToId: replyTo?.id,
        });
        setReplyTo(null);
      }
      setDraft('');
      setShowEmoji(false);
      onTyping(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleFilePicked = async (
    e: React.ChangeEvent<HTMLInputElement>,
    msgType: 'image' | 'video' | 'document'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setShowAttach(false);
    setUploading(true);
    setUploadError('');
    try {
      const uploaded = await uploadFile(file, file.name, token);
      await onSendMessage({
        type: msgType,
        text: msgType === 'document' ? '' : draft.trim(),
        attachment: uploaded,
        replyToId: replyTo?.id,
      });
      setDraft('');
      setReplyTo(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const startRecording = async () => {
    setUploadError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const mr = new MediaRecorder(stream, { mimeType });
      recChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recChunksRef.current.length === 0) return;
        const blob = new Blob(recChunksRef.current, { type: mimeType });
        setUploading(true);
        try {
          const uploaded = await uploadFile(blob, `voice-${Date.now()}.webm`, token);
          await onSendMessage({
            type: 'voice',
            text: '',
            attachment: { ...uploaded, durationSec: recSec || 1 },
            replyToId: replyTo?.id,
          });
          setReplyTo(null);
        } catch (err) {
          setUploadError(err instanceof Error ? err.message : 'Could not send voice message.');
        } finally {
          setUploading(false);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecSec(0);
      recTimerRef.current = window.setInterval(() => setRecSec((s) => s + 1), 1000);
    } catch {
      setUploadError('Microphone permission is unavailable in this browser.');
    }
  };

  const stopRecording = (cancel = false) => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const mr = mediaRecorderRef.current;
    if (mr) {
      if (cancel) {
        recChunksRef.current = [];
      }
      if (mr.state !== 'inactive') mr.stop();
      mediaRecorderRef.current = null;
    }
    setRecording(false);
    setRecSec(0);
  };

  const visibleMessages = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        !m.deletedForEveryone &&
        (m.text.toLowerCase().includes(q) || (m.attachment?.name || '').toLowerCase().includes(q))
    );
  }, [messages, inChatQuery]);

  const subtitle = () => {
    if (activeTypers.length > 0) {
      if (chat.type === 'group') {
        const name = contactMap.get(activeTypers[0])?.name.split(' ')[0] || 'Someone';
        return `${name} is typing...`;
      }
      return 'typing...';
    }
    if (chat.type === 'group') {
      return `${chat.memberIds.length} members`;
    }
    if (isBlocked) return 'Blocked';
    if (peer) return formatLastSeen(peer.isOnline, peer.lastSeen);
    return '';
  };

  return (
    <div className="h-full flex flex-col bg-[#EFEAE2] dark:bg-[#0B141A] relative">
      {/* Header */}
      <header className="h-16 px-3 sm:px-4 bg-white dark:bg-[#202C33] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onBack}
            className="lg:hidden min-h-[40px] min-w-[40px] -ml-1 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2A3942]"
            aria-label="Back to chats"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            onClick={onOpenInfo}
            className="flex items-center gap-3 min-w-0 text-left hover:opacity-90 transition-opacity"
          >
            <Avatar
              src={chat.avatarUrl}
              name={chat.name}
              size="sm"
              isGroup={chat.type === 'group'}
              isOnline={chat.type === 'personal' && !isBlocked && !!peer?.isOnline}
            />
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                {chat.name}
              </h3>
              <p
                className={`text-xs truncate ${
                  activeTypers.length > 0 || (peer?.isOnline && !isBlocked)
                    ? 'text-[#0B6E4F] dark:text-[#00A884] font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {subtitle()}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0 relative">
          {chat.type === 'personal' && peer && (
            <>
              <button
                onClick={() => onStartCall('voice', peer)}
                className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2A3942] transition-colors"
                title="Voice call"
                aria-label="Voice call"
              >
                <Phone className="h-[18px] w-[18px]" />
              </button>
              <button
                onClick={() => onStartCall('video', peer)}
                className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2A3942] transition-colors"
                title="Video call"
                aria-label="Video call"
              >
                <Video className="h-[19px] w-[19px]" />
              </button>
            </>
          )}
          <button
            onClick={() => {
              setShowInChatSearch((s) => !s);
              setInChatQuery('');
            }}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2A3942] transition-colors"
            title="Search messages"
            aria-label="Search messages"
          >
            <Search className="h-[18px] w-[18px]" />
          </button>
          <button
            onClick={() => setShowHeaderMenu((s) => !s)}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2A3942] transition-colors"
            aria-label="More options"
          >
            <MoreVertical className="h-[18px] w-[18px]" />
          </button>

          {showHeaderMenu && (
            <div
              className="absolute right-0 top-12 w-52 rounded-xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-30"
              onMouseLeave={() => setShowHeaderMenu(false)}
            >
              <button
                onClick={() => {
                  setShowHeaderMenu(false);
                  onOpenInfo();
                }}
                className="w-full px-4 py-2.5 text-sm text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2.5"
              >
                <Info className="h-4 w-4 text-slate-400" />
                <span>{chat.type === 'group' ? 'Group info & admins' : 'Contact info'}</span>
              </button>
              {chat.type === 'personal' && peer && (
                <>
                  <button
                    onClick={() => {
                      setShowHeaderMenu(false);
                      onToggleBlock(peer.id, isBlocked);
                    }}
                    className="w-full px-4 py-2.5 text-sm text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2.5"
                  >
                    <Ban className="h-4 w-4 text-slate-400" />
                    <span>{isBlocked ? 'Unblock contact' : 'Block contact'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowHeaderMenu(false);
                      onOpenReport(peer.id);
                    }}
                    className="w-full px-4 py-2.5 text-sm text-left text-rose-600 dark:text-rose-400 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2.5"
                  >
                    <Flag className="h-4 w-4" />
                    <span>Report contact</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {/* In-Chat Search Bar */}
      {showInChatSearch && (
        <div className="px-4 py-2 bg-white dark:bg-[#111B21] border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0 z-10">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={inChatQuery}
            onChange={(e) => setInChatQuery(e.target.value)}
            placeholder="Search inside this conversation..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400"
            autoFocus
          />
          <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
            {inChatQuery ? `${visibleMessages.length} found` : ''}
          </span>
          <button
            onClick={() => {
              setShowInChatSearch(false);
              setInChatQuery('');
            }}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Messages Feed */}
      <div
        className="flex-1 overflow-y-auto custom-scrollbar px-3 sm:px-6 lg:px-10 py-4 space-y-2 chat-wallpaper-light"
        onClick={() => {
          setMenuMsgId(null);
          setShowEmoji(false);
          setShowAttach(false);
        }}
      >
        {visibleMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div className="px-4 py-2 rounded-xl bg-white/85 dark:bg-[#202C33]/90 text-xs text-slate-600 dark:text-slate-300 shadow-sm">
              {inChatQuery ? 'No matching messages in this chat.' : 'Send a message to start chatting.'}
            </div>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const prev = idx > 0 ? visibleMessages[idx - 1] : null;
            const showDate =
              !prev || new Date(prev.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();

            if (msg.type === 'system') {
              return (
                <React.Fragment key={msg.id}>
                  {showDate && (
                    <div className="flex justify-center py-2">
                      <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[11px] font-medium text-slate-600 dark:text-slate-300 shadow-sm">
                        {formatDateDivider(msg.createdAt)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-center py-1">
                    <span className="px-3 py-1 rounded-lg bg-white/75 dark:bg-[#182229]/90 text-xs text-slate-600 dark:text-slate-300 text-center max-w-md">
                      {msg.text}
                    </span>
                  </div>
                </React.Fragment>
              );
            }

            const isMine = msg.senderId === me.id;
            const sender = contactMap.get(msg.senderId);
            const isRead = isMine && msg.readByUserIds.some((id) => id !== me.id);
            const isDelivered = isMine && msg.deliveredToUserIds.some((id) => id !== me.id);
            const isHighlighted = highlightMessageId === msg.id;

            return (
              <React.Fragment key={msg.id}>
                {showDate && (
                  <div className="flex justify-center py-2">
                    <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[11px] font-medium text-slate-600 dark:text-slate-300 shadow-sm">
                      {formatDateDivider(msg.createdAt)}
                    </span>
                  </div>
                )}

                <div
                  id={`msg-${msg.id}`}
                  className={`flex animate-msg-in ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`group relative max-w-[85%] sm:max-w-[70%] rounded-xl px-3 py-2 shadow-sm transition-shadow ${
                      isHighlighted ? 'ring-2 ring-[#0B6E4F] dark:ring-[#00A884]' : ''
                    } ${
                      isMine
                        ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-slate-900 dark:text-slate-100 rounded-tr-sm'
                        : 'bg-white dark:bg-[#202C33] text-slate-900 dark:text-slate-100 rounded-tl-sm'
                    }`}
                  >
                    {/* Context menu trigger */}
                    {!msg.deletedForEveryone && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuMsgId((cur) => (cur === msg.id ? null : msg.id));
                        }}
                        className={`opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute top-1.5 right-1.5 h-6 w-6 rounded-md flex items-center justify-center ${
                          isMine
                            ? 'bg-[#D9FDD3]/90 dark:bg-[#005C4B]/90 text-slate-600 dark:text-slate-200'
                            : 'bg-white/90 dark:bg-[#202C33]/90 text-slate-500 dark:text-slate-300'
                        }`}
                        aria-label="Message options"
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {/* Context dropdown */}
                    {menuMsgId === msg.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={`absolute top-8 z-30 w-44 rounded-xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-lg py-1 ${
                          isMine ? 'right-0' : 'left-0'
                        }`}
                      >
                        <button
                          onClick={() => {
                            setReplyTo(msg);
                            setEditingMsg(null);
                            setMenuMsgId(null);
                          }}
                          className="w-full px-3.5 py-2 text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2"
                        >
                          <Reply className="h-3.5 w-3.5 text-slate-400" />
                          Reply
                        </button>
                        {msg.text && (
                          <button
                            onClick={() => {
                              navigator.clipboard?.writeText(msg.text).catch(() => {});
                              setMenuMsgId(null);
                            }}
                            className="w-full px-3.5 py-2 text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2"
                          >
                            <Copy className="h-3.5 w-3.5 text-slate-400" />
                            Copy
                          </button>
                        )}
                        {isMine && msg.type === 'text' && (
                          <button
                            onClick={() => {
                              setEditingMsg(msg);
                              setReplyTo(null);
                              setDraft(msg.text);
                              setMenuMsgId(null);
                            }}
                            className="w-full px-3.5 py-2 text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2"
                          >
                            <Pencil className="h-3.5 w-3.5 text-slate-400" />
                            Edit
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setDeleteDialogMsg(msg);
                            setMenuMsgId(null);
                          }}
                          className="w-full px-3.5 py-2 text-xs text-left text-rose-600 dark:text-rose-400 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                        {!isMine && (
                          <button
                            onClick={() => {
                              onOpenReport(msg.senderId, msg.id);
                              setMenuMsgId(null);
                            }}
                            className="w-full px-3.5 py-2 text-xs text-left text-rose-600 dark:text-rose-400 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2"
                          >
                            <Flag className="h-3.5 w-3.5" />
                            Report
                          </button>
                        )}
                      </div>
                    )}

                    {/* Group sender label */}
                    {chat.type === 'group' && !isMine && !msg.deletedForEveryone && (
                      <p className="text-xs font-semibold text-[#0B6E4F] dark:text-[#25D366] mb-0.5 pr-5">
                        {sender?.name || 'Member'}
                      </p>
                    )}

                    {/* Reply Preview */}
                    {msg.replyPreview && !msg.deletedForEveryone && (
                      <div className="mb-1.5 px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-black/25 text-xs">
                        <p className="font-semibold text-[#0B6E4F] dark:text-[#25D366] text-[11px]">
                          {msg.replyPreview.senderName}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300 truncate">{msg.replyPreview.text}</p>
                      </div>
                    )}

                    {/* Body */}
                    {msg.deletedForEveryone ? (
                      <p className="text-sm italic text-slate-500 dark:text-slate-300 pr-2">
                        This message was deleted
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {msg.type === 'image' && msg.attachment?.url && (
                          <button
                            type="button"
                            onClick={() => onOpenLightbox(safeUrl(msg.attachment!.url), msg.attachment!.name)}
                            className="block rounded-lg overflow-hidden bg-black/5"
                          >
                            <img
                              src={safeUrl(msg.attachment.url)}
                              alt={msg.attachment.name}
                              referrerPolicy="no-referrer"
                              className="max-h-72 w-auto object-cover rounded-lg"
                            />
                          </button>
                        )}

                        {msg.type === 'video' && msg.attachment?.url && (
                          <video
                            src={safeUrl(msg.attachment.url)}
                            controls
                            className="max-h-72 w-full rounded-lg bg-black"
                          />
                        )}

                        {msg.type === 'document' && msg.attachment?.url && (
                          <a
                            href={safeUrl(msg.attachment.url)}
                            download={msg.attachment.name}
                            className="flex items-center gap-3 p-2.5 rounded-lg bg-black/5 dark:bg-black/20 hover:bg-black/10 transition-colors min-w-[200px]"
                          >
                            <div className="h-10 w-10 rounded-lg bg-[#0B6E4F]/15 dark:bg-[#00A884]/20 text-[#0B6E4F] dark:text-[#00A884] flex items-center justify-center shrink-0">
                              <FileText className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium truncate">{msg.attachment.name}</p>
                              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatFileSize(msg.attachment.size)}
                              </p>
                            </div>
                            <Download className="h-4 w-4 text-slate-500 shrink-0" />
                          </a>
                        )}

                        {msg.type === 'voice' && msg.attachment?.url && (
                          <VoiceBubble
                            url={msg.attachment.url}
                            durationSec={msg.attachment.durationSec}
                            isMine={isMine}
                          />
                        )}

                        {msg.text && (
                          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words pr-6">
                            {msg.text}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Timestamp & ticks */}
                    <div className="flex items-center justify-end gap-1 mt-1">
                      {msg.edited && !msg.deletedForEveryone && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-300/80">Edited</span>
                      )}
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-300/80 tabular-nums">
                        {formatTime(msg.createdAt)}
                      </span>
                      {isMine && !msg.deletedForEveryone && (
                        <span>
                          {isRead ? (
                            <CheckCheck className="h-3.5 w-3.5 text-sky-500" />
                          ) : isDelivered ? (
                            <CheckCheck className="h-3.5 w-3.5 text-slate-400 dark:text-slate-300/80" />
                          ) : (
                            <Check className="h-3.5 w-3.5 text-slate-400 dark:text-slate-300/80" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Upload / Action error notice */}
      {uploadError && (
        <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/50 border-t border-rose-200 dark:border-rose-900 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
          <span>{uploadError}</span>
          <button onClick={() => setUploadError('')} aria-label="Dismiss">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="px-4 py-2 bg-white dark:bg-[#182229] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#0B6E4F] dark:text-[#00A884]">
              {editingMsg
                ? 'Editing message'
                : `Replying to ${replyTo?.senderId === me.id ? 'yourself' : contactMap.get(replyTo?.senderId || '')?.name || 'message'}`}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {editingMsg ? editingMsg.text : replyTo?.text || replyTo?.attachment?.name || replyTo?.type}
            </p>
          </div>
          <button
            onClick={() => {
              setReplyTo(null);
              if (editingMsg) {
                setEditingMsg(null);
                setDraft('');
              }
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-[#2A3942]"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <footer className="px-3 sm:px-4 py-2.5 bg-white dark:bg-[#202C33] border-t border-slate-200 dark:border-slate-800 shrink-0 relative">
        {isBlocked && peer ? (
          <div className="flex items-center justify-center gap-3 py-2 text-xs text-slate-600 dark:text-slate-300">
            <span>You blocked {peer.name}.</span>
            <button
              onClick={() => onToggleBlock(peer.id, true)}
              className="font-semibold text-[#0B6E4F] dark:text-[#00A884] hover:underline"
            >
              Unblock
            </button>
          </div>
        ) : !canSendInGroup ? (
          <div className="py-2.5 text-center text-xs text-slate-500 dark:text-slate-400">
            Only group admins can send messages in this group.
          </div>
        ) : recording ? (
          <div className="flex items-center justify-between gap-3 py-1">
            <div className="flex items-center gap-3">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">Recording voice message</span>
              <span className="text-sm font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {formatDuration(recSec)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2A3942]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="h-10 px-4 rounded-xl bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold flex items-center gap-1.5"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Send
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex items-center gap-1.5 sm:gap-2">
            {/* Emoji */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowEmoji((s) => !s);
                  setShowAttach(false);
                }}
                className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2A3942]"
                aria-label="Emoji picker"
              >
                <Smile className="h-5 w-5" />
              </button>
              {showEmoji && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-14 left-0 p-2 rounded-xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-lg grid grid-cols-6 gap-1 w-56 z-30"
                >
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setDraft((d) => `${d}${em}`)}
                      className="h-8 w-8 rounded-lg hover:bg-slate-100 dark:hover:bg-[#2A3942] text-lg flex items-center justify-center"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Attach */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowAttach((s) => !s);
                  setShowEmoji(false);
                }}
                disabled={uploading}
                className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2A3942]"
                aria-label="Attach media or document"
              >
                <Paperclip className="h-5 w-5" />
              </button>
              {showAttach && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-14 left-0 w-44 rounded-xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-30"
                >
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="w-full px-4 py-2.5 text-sm text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2.5"
                  >
                    <ImageIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    className="w-full px-4 py-2.5 text-sm text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2.5"
                  >
                    <Video className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    Video
                  </button>
                  <button
                    type="button"
                    onClick={() => docInputRef.current?.click()}
                    className="w-full px-4 py-2.5 text-sm text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2A3942] flex items-center gap-2.5"
                  >
                    <FileText className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    Document
                  </button>
                </div>
              )}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => handleFilePicked(e, 'image')}
                className="hidden"
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={(e) => handleFilePicked(e, 'video')}
                className="hidden"
              />
              <input
                ref={docInputRef}
                type="file"
                accept=".pdf,.txt,.csv,.json,.doc,.docx,.zip"
                onChange={(e) => handleFilePicked(e, 'document')}
                className="hidden"
              />
            </div>

            <input
              type="text"
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              placeholder={uploading ? 'Uploading attachment...' : editingMsg ? 'Edit your message...' : 'Type a message'}
              className="flex-1 min-h-[42px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#2A3942] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-[#0B6E4F]/30 dark:focus:ring-[#00A884]/40"
            />

            {draft.trim() || editingMsg ? (
              <button
                type="submit"
                disabled={sending || uploading}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] dark:hover:bg-[#029676] text-white dark:text-[#0B141A] flex items-center justify-center transition-colors disabled:opacity-60"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={uploading}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] dark:hover:bg-[#029676] text-white dark:text-[#0B141A] flex items-center justify-center transition-colors disabled:opacity-60"
                aria-label="Record voice message"
                title="Record voice message"
              >
                <Mic className="h-4 w-4" />
              </button>
            )}
          </form>
        )}
      </footer>

      {/* Delete Confirmation Modal */}
      {deleteDialogMsg && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setDeleteDialogMsg(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-xl p-6 space-y-4 animate-sheet-up"
          >
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Delete message?
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-300">
              Choose whether to remove this message just for you or for everyone in the chat.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              {deleteDialogMsg.senderId === me.id && !deleteDialogMsg.deletedForEveryone && (
                <button
                  onClick={() => {
                    onDeleteMessage(deleteDialogMsg.id, 'everyone');
                    setDeleteDialogMsg(null);
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors"
                >
                  Delete for everyone
                </button>
              )}
              <button
                onClick={() => {
                  onDeleteMessage(deleteDialogMsg.id, 'me');
                  setDeleteDialogMsg(null);
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#2A3942] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold transition-colors"
              >
                Delete for me
              </button>
              <button
                onClick={() => setDeleteDialogMsg(null)}
                className="w-full min-h-[40px] px-4 py-2 rounded-xl text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
