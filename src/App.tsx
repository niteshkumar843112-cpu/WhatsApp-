import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleDot,
  MessageCircle,
  Moon,
  Phone,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type {
  ActiveCallSession,
  BackupSnapshot,
  CallRecord,
  Chat,
  MainTab,
  Message,
  PublicUser,
  StatusItem,
  ThemeMode,
  UserProfile,
} from './types';
import { apiRequest, playNotificationTone, safeUrl } from './utils/api';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { CallOverlay } from './components/CallOverlay';
import { CallsPane } from './components/CallsPane';
import { ChatListPane } from './components/ChatListPane';
import { ChatWindow } from './components/ChatWindow';
import { InfoDrawer } from './components/InfoDrawer';
import { NewChatModal, NewGroupModal, ReportModal } from './components/Modals';
import { SettingsPane } from './components/SettingsPane';
import { StatusPane } from './components/StatusPane';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('wa_indian_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  // Session token held in memory (never written to localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<UserProfile | null>(null);
  const [contacts, setContacts] = useState<PublicUser[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [messagesByChat, setMessagesByChat] = useState<Record<string, Message[]>>({});
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);

  const [tab, setTab] = useState<MainTab>('chats');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [highlightMsgId, setHighlightMsgId] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [globalSearchResults, setGlobalSearchResults] = useState<Message[]>([]);
  const [typingByChat, setTypingByChat] = useState<Record<string, string[]>>({});

  const [showNewChat, setShowNewChat] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ userId: string; name: string; messageId?: string } | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Live Call & WebRTC state
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | undefined>(undefined);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callSessionRef = useRef<ActiveCallSession | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  const meRef = useRef<UserProfile | null>(null);

  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);
  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);
  useEffect(() => {
    meRef.current = me;
  }, [me]);

  // Apply Tailwind v4 dark class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('wa_indian_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((cur) => (cur === message ? null : cur)), 3200);
  }, []);

  const cleanupCallMedia = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setMediaNotice(undefined);
  }, []);

  const loadBootstrap = useCallback(async (authToken: string) => {
    const data = await apiRequest<{
      me: UserProfile;
      contacts: PublicUser[];
      chats: Chat[];
      statuses: StatusItem[];
      calls: CallRecord[];
      backups: BackupSnapshot[];
    }>('/api/bootstrap', { token: authToken });
    setMe(data.me);
    setContacts(data.contacts);
    setChats(data.chats);
    setStatuses(data.statuses);
    setCalls(data.calls);
    setBackups(data.backups);
    if (data.me.settings.theme) {
      setTheme(data.me.settings.theme);
    }
  }, []);

  const fetchMessages = useCallback(
    async (chatId: string, authToken?: string) => {
      const tk = authToken || token;
      if (!tk) return;
      const res = await apiRequest<{ messages: Message[] }>(`/api/chats/${chatId}/messages`, {
        token: tk,
      });
      setMessagesByChat((prev) => ({ ...prev, [chatId]: res.messages }));
    },
    [token]
  );

  const markChatRead = useCallback(
    async (chatId: string) => {
      if (!token) return;
      try {
        await apiRequest(`/api/chats/${chatId}/read`, { method: 'POST', token });
        setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c)));
      } catch {
        // ignore read error
      }
    },
    [token]
  );

  const createPeerConnection = useCallback(
    (callId: string) => {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pc.onicecandidate = (ev) => {
        if (ev.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'call:ice', callId, candidate: ev.candidate })
          );
        }
      };
      pc.ontrack = (ev) => {
        if (ev.streams[0]) {
          setRemoteStream(ev.streams[0]);
        }
      };
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }
      pcRef.current = pc;
      return pc;
    },
    []
  );

  const acquireMedia = useCallback(async (type: 'voice' | 'video') => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video',
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMediaNotice(undefined);
      return stream;
    } catch {
      setMediaNotice('Camera or microphone unavailable — call controls remain active.');
      return null;
    }
  }, []);

  // Real-time WebSocket connection
  useEffect(() => {
    if (!token) return;
    let closedByUser = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = async (event) => {
        let data: any;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }

        const currentMe = meRef.current;

        if (data.type === 'message:new') {
          const msg = data.message as Message;
          setMessagesByChat((prev) => {
            const existing = prev[msg.chatId] || [];
            if (existing.some((m) => m.id === msg.id)) return prev;
            return { ...prev, [msg.chatId]: [...existing, msg] };
          });
          if (msg.chatId === activeChatIdRef.current && msg.senderId !== currentMe?.id) {
            markChatRead(msg.chatId);
          } else if (msg.senderId !== currentMe?.id && msg.type !== 'system' && currentMe) {
            if (currentMe.settings.notifications.messages) {
              playNotificationTone(currentMe.settings.notifications.tone);
            }
          }
        } else if (data.type === 'message:edit') {
          const updated = data.message as Message;
          setMessagesByChat((prev) => {
            const existing = prev[updated.chatId];
            if (!existing) return prev;
            return {
              ...prev,
              [updated.chatId]: existing.map((m) => (m.id === updated.id ? updated : m)),
            };
          });
        } else if (data.type === 'message:delete' && data.scope === 'everyone') {
          setMessagesByChat((prev) => {
            const existing = prev[data.chatId];
            if (!existing) return prev;
            return {
              ...prev,
              [data.chatId]: existing.map((m) =>
                m.id === data.messageId
                  ? { ...m, deletedForEveryone: true, text: '', attachment: undefined }
                  : m
              ),
            };
          });
        } else if (data.type === 'message:read') {
          const ids = new Set<string>(data.messageIds || []);
          setMessagesByChat((prev) => {
            const existing = prev[data.chatId];
            if (!existing) return prev;
            return {
              ...prev,
              [data.chatId]: existing.map((m) =>
                ids.has(m.id) && !m.readByUserIds.includes(data.readerId)
                  ? { ...m, readByUserIds: [...m.readByUserIds, data.readerId] }
                  : m
              ),
            };
          });
        } else if (data.type === 'chat:update') {
          const updatedChat = data.chat as Chat;
          setChats((prev) => {
            const exists = prev.some((c) => c.id === updatedChat.id);
            const next = exists
              ? prev.map((c) => (c.id === updatedChat.id ? updatedChat : c))
              : [updatedChat, ...prev];
            return next.sort((a, b) => {
              const tA = new Date(a.lastMessage?.createdAt || a.updatedAt).getTime();
              const tB = new Date(b.lastMessage?.createdAt || b.updatedAt).getTime();
              return tB - tA;
            });
          });
        } else if (data.type === 'chat:removed') {
          setChats((prev) => prev.filter((c) => c.id !== data.chatId));
          if (activeChatIdRef.current === data.chatId) {
            setActiveChatId(null);
            setShowInfo(false);
          }
        } else if (data.type === 'presence:update') {
          setContacts((prev) =>
            prev.map((c) =>
              c.id === data.userId
                ? { ...c, isOnline: data.isOnline, lastSeen: data.lastSeen }
                : c
            )
          );
        } else if (data.type === 'user:update') {
          const u = data.user as PublicUser;
          setContacts((prev) =>
            prev.some((c) => c.id === u.id) ? prev.map((c) => (c.id === u.id ? u : c)) : [...prev, u]
          );
        } else if (data.type === 'typing:start') {
          setTypingByChat((prev) => {
            const cur = prev[data.chatId] || [];
            if (cur.includes(data.userId)) return prev;
            return { ...prev, [data.chatId]: [...cur, data.userId] };
          });
        } else if (data.type === 'typing:stop') {
          setTypingByChat((prev) => ({
            ...prev,
            [data.chatId]: (prev[data.chatId] || []).filter((id) => id !== data.userId),
          }));
        } else if (data.type === 'status:new') {
          setStatuses((prev) =>
            prev.some((s) => s.id === data.status.id) ? prev : [data.status, ...prev]
          );
        } else if (data.type === 'status:delete') {
          setStatuses((prev) => prev.filter((s) => s.id !== data.statusId));
        } else if (data.type === 'status:view') {
          setStatuses((prev) =>
            prev.map((s) =>
              s.id === data.statusId && !s.viewedByUserIds.includes(data.viewerId)
                ? { ...s, viewedByUserIds: [...s.viewedByUserIds, data.viewerId] }
                : s
            )
          );
        } else if (data.type === 'call:created') {
          setCallSession((cur) => (cur ? { ...cur, callId: data.callId } : null));
        } else if (data.type === 'call:incoming') {
          const caller = data.caller as PublicUser;
          if (currentMe?.settings.notifications.calls) {
            playNotificationTone(currentMe.settings.notifications.tone);
          }
          setCallSession({
            callId: data.callId,
            chatId: data.chatId,
            peerId: caller.id,
            peerName: caller.name,
            peerAvatar: caller.avatarUrl,
            type: data.callType,
            direction: 'incoming',
            state: 'ringing',
            startedAt: null,
            muted: false,
            cameraOff: data.callType !== 'video',
            speakerOn: true,
          });
        } else if (data.type === 'call:accepted') {
          setCallSession((cur) =>
            cur ? { ...cur, state: 'connected', startedAt: Date.now() } : null
          );
          const session = callSessionRef.current;
          if (session && session.direction === 'outgoing') {
            const pc = createPeerConnection(data.callId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            ws.send(JSON.stringify({ type: 'call:offer', callId: data.callId, sdp: offer }));
          }
        } else if (data.type === 'call:offer') {
          const pc = pcRef.current || createPeerConnection(data.callId);
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(JSON.stringify({ type: 'call:answer', callId: data.callId, sdp: answer }));
        } else if (data.type === 'call:answer') {
          if (pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
          }
        } else if (data.type === 'call:ice') {
          if (pcRef.current && data.candidate) {
            pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
          }
        } else if (data.type === 'call:rejected' || data.type === 'call:ended') {
          if (data.record) {
            setCalls((prev) =>
              prev.some((c) => c.id === data.record.id) ? prev : [data.record, ...prev]
            );
          }
          cleanupCallMedia();
          setCallSession(null);
        } else if (data.type === 'call:unavailable') {
          showToast('Contact is unavailable for calls right now.');
          cleanupCallMedia();
          setCallSession(null);
        } else if (data.type === 'call:logged' && data.call) {
          setCalls((prev) =>
            prev.some((c) => c.id === data.call.id) ? prev : [data.call, ...prev]
          );
        }
      };

      ws.onclose = () => {
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 2200);
        }
      };
    };

    connect();
    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [token, markChatRead, createPeerConnection, cleanupCallMedia, showToast]);

  // Global search debounced
  useEffect(() => {
    if (!token || !searchQuery.trim()) {
      setGlobalSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ messages: Message[] }>(
          `/api/search?q=${encodeURIComponent(searchQuery.trim())}`,
          { token }
        );
        setGlobalSearchResults(res.messages);
      } catch {
        setGlobalSearchResults([]);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery, token]);

  const handleAuthenticated = async (authToken: string, user: UserProfile) => {
    setToken(authToken);
    setMe(user);
    await loadBootstrap(authToken);
  };

  const handleLogout = async () => {
    if (token) {
      await apiRequest('/api/auth/logout', { method: 'POST', token }).catch(() => {});
    }
    wsRef.current?.close();
    cleanupCallMedia();
    setCallSession(null);
    setToken(null);
    setMe(null);
    setChats([]);
    setContacts([]);
    setMessagesByChat({});
    setActiveChatId(null);
    setShowInfo(false);
    setTab('chats');
  };

  const handleSelectChat = async (chatId: string, messageId?: string) => {
    setActiveChatId(chatId);
    setHighlightMsgId(messageId || null);
    setShowInfo(false);
    setTab('chats');
    await fetchMessages(chatId);
    await markChatRead(chatId);
    if (messageId) {
      window.setTimeout(() => setHighlightMsgId(null), 2600);
    }
  };

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const handleToggleTheme = async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (token && me) {
      const res = await apiRequest<{ me: UserProfile }>('/api/me/settings', {
        method: 'PATCH',
        token,
        body: { theme: next },
      }).catch(() => null);
      if (res?.me) setMe(res.me);
    }
  };

  const handleStartCall = async (type: 'voice' | 'video', peer: PublicUser) => {
    if (!token || !me) return;
    if (me.blockedUserIds.includes(peer.id)) {
      showToast(`Unblock ${peer.name} to place a call.`);
      return;
    }
    await acquireMedia(type);
    const existingChat = chats.find((c) => c.type === 'personal' && c.memberIds.includes(peer.id));
    setCallSession({
      callId: 'pending',
      chatId: existingChat?.id || '',
      peerId: peer.id,
      peerName: peer.name,
      peerAvatar: peer.avatarUrl,
      type,
      direction: 'outgoing',
      state: 'ringing',
      startedAt: null,
      muted: false,
      cameraOff: type !== 'video',
      speakerOn: true,
    });
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:invite',
          calleeId: peer.id,
          chatId: existingChat?.id || '',
          callType: type,
        })
      );
    }
  };

  const handleAcceptCall = async () => {
    if (!callSession) return;
    await acquireMedia(callSession.type);
    setCallSession((cur) => (cur ? { ...cur, state: 'connected', startedAt: Date.now() } : null));
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'call:accept', callId: callSession.callId }));
    }
  };

  const handleRejectCall = () => {
    if (!callSession) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'call:reject', callId: callSession.callId }));
    }
    cleanupCallMedia();
    setCallSession(null);
  };

  const handleEndCall = async () => {
    const cur = callSession;
    if (!cur) return;
    if (wsRef.current?.readyState === WebSocket.OPEN && cur.callId !== 'pending') {
      wsRef.current.send(JSON.stringify({ type: 'call:end', callId: cur.callId }));
    } else if (token) {
      const durationSec = cur.startedAt ? Math.max(1, Math.round((Date.now() - cur.startedAt) / 1000)) : 0;
      await apiRequest('/api/calls', {
        method: 'POST',
        token,
        body: {
          calleeId: cur.peerId,
          chatId: cur.chatId,
          type: cur.type,
          status: cur.state === 'connected' ? 'completed' : 'missed',
          durationSec,
        },
      }).catch(() => {});
    }
    cleanupCallMedia();
    setCallSession(null);
  };

  if (!token || !me) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const hiMode = me.settings.language === 'hi';
  const totalUnread = chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  const navButtons: { key: MainTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'chats', label: hiMode ? 'चैट्स' : 'Chats', icon: <MessageCircle className="h-5 w-5" />, badge: totalUnread },
    { key: 'status', label: hiMode ? 'स्टेटस' : 'Status', icon: <CircleDot className="h-5 w-5" /> },
    { key: 'calls', label: hiMode ? 'कॉल्स' : 'Calls', icon: <Phone className="h-5 w-5" /> },
    { key: 'settings', label: hiMode ? 'सेटिंग्स' : 'Settings', icon: <Settings className="h-5 w-5" /> },
  ];

  const showMobileThread = tab === 'chats' && !!activeChat;

  return (
    <div className="h-dvh w-full flex flex-col lg:flex-row bg-[#F7F8F9] dark:bg-[#0B141A] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex flex-col items-center justify-between w-[72px] py-4 bg-[#F0F2F5] dark:bg-[#202C33] border-r border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex flex-col items-center gap-3">
          <button
            onClick={() => setTab('chats')}
            className="h-10 w-10 rounded-xl bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] flex items-center justify-center shadow-sm"
            title="WhatsApp 0.2 Indian"
          >
            <MessageCircle className="h-5 w-5" />
          </button>

          <nav className="flex flex-col items-center gap-1.5 mt-4">
            {navButtons.map((btn) => {
              const active = tab === btn.key;
              return (
                <button
                  key={btn.key}
                  onClick={() => setTab(btn.key)}
                  title={btn.label}
                  className={`relative h-11 w-11 rounded-xl flex items-center justify-center transition-colors ${
                    active
                      ? 'bg-[#D8EAE2] dark:bg-[#2A3942] text-[#0B6E4F] dark:text-[#00A884]'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-[#2A3942]/60'
                  }`}
                >
                  {btn.icon}
                  {btn.badge && btn.badge > 0 ? (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                      {btn.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            onClick={handleToggleTheme}
            className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-[#2A3942] transition-colors"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <button
            onClick={() => setTab('settings')}
            className="rounded-full hover:ring-2 hover:ring-[#0B6E4F] transition-all"
            title={me.name}
          >
            <Avatar src={me.avatarUrl} name={me.name || 'You'} size="sm" />
          </button>
        </div>
      </aside>

      {/* Mobile Compact Brand Top Bar (hidden when inside an active chat thread) */}
      {!showMobileThread && (
        <header className="lg:hidden h-14 px-4 bg-[#0B6E4F] dark:bg-[#202C33] text-white flex items-center justify-between shrink-0 z-20">
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
            WhatsApp 0.2 Indian
          </span>
          <button
            onClick={handleToggleTheme}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center hover:bg-white/10"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </header>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {tab === 'settings' ? (
          <SettingsPane
            me={me}
            token={token}
            contacts={contacts}
            backups={backups}
            onUpdateProfile={async (payload) => {
              const res = await apiRequest<{ me: UserProfile }>('/api/me/profile', {
                method: 'PATCH',
                token,
                body: payload,
              });
              setMe(res.me);
            }}
            onUpdateSettings={async (patch) => {
              const res = await apiRequest<{ me: UserProfile }>('/api/me/settings', {
                method: 'PATCH',
                token,
                body: patch,
              });
              setMe(res.me);
              if (res.me.settings.theme) setTheme(res.me.settings.theme);
            }}
            onUnblockUser={async (targetId) => {
              const res = await apiRequest<{ blockedUserIds: string[] }>(`/api/me/block/${targetId}`, {
                method: 'DELETE',
                token,
              });
              setMe((prev) => (prev ? { ...prev, blockedUserIds: res.blockedUserIds } : prev));
            }}
            onCreateSnapshot={async () => {
              const res = await apiRequest<{ backup: BackupSnapshot; lastBackupAt: string }>(
                '/api/backups/snapshot',
                { method: 'POST', token }
              );
              setBackups((prev) => [res.backup, ...prev]);
              setMe((prev) =>
                prev
                  ? { ...prev, settings: { ...prev.settings, lastBackupAt: res.lastBackupAt } }
                  : prev
              );
            }}
            onDownloadBackup={async () => {
              const resp = await fetch('/api/backups/export', {
                headers: { Authorization: `Bearer ${token}` },
              });
              if (!resp.ok) return;
              const blob = await resp.blob();
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'whatsapp-indian-backup.json';
              a.click();
              URL.revokeObjectURL(url);
            }}
            onRestoreSnapshot={async (snapshotId) => {
              const res = await apiRequest<{ restoredMessages: number }>('/api/backups/restore', {
                method: 'POST',
                token,
                body: { snapshotId },
              });
              await loadBootstrap(token);
              if (activeChatId) await fetchMessages(activeChatId);
              return res.restoredMessages;
            }}
            onRestoreFromFile={async (file) => {
              const parsed = JSON.parse(await file.text());
              const res = await apiRequest<{ restoredMessages: number }>('/api/backups/restore', {
                method: 'POST',
                token,
                body: { messages: parsed.messages || [] },
              });
              await loadBootstrap(token);
              if (activeChatId) await fetchMessages(activeChatId);
              return res.restoredMessages;
            }}
            onLogout={handleLogout}
          />
        ) : (
          <>
            {/* Middle List Pane */}
            <section
              className={`${
                showMobileThread ? 'hidden lg:flex' : 'flex'
              } flex-col w-full lg:w-[360px] xl:w-[400px] border-r border-slate-200 dark:border-slate-800 shrink-0 min-h-0`}
            >
              {tab === 'chats' && (
                <ChatListPane
                  meId={me.id}
                  chats={chats}
                  contacts={contacts}
                  activeChatId={activeChatId}
                  typingByChat={typingByChat}
                  globalSearchResults={globalSearchResults}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  onSelectChat={handleSelectChat}
                  onOpenNewChat={() => setShowNewChat(true)}
                  onOpenNewGroup={() => setShowNewGroup(true)}
                  hiMode={hiMode}
                />
              )}
              {tab === 'status' && (
                <StatusPane
                  me={me}
                  token={token}
                  contacts={contacts}
                  statuses={statuses}
                  onCreateStatus={async (payload) => {
                    const res = await apiRequest<{ status: StatusItem }>('/api/status', {
                      method: 'POST',
                      token,
                      body: payload,
                    });
                    setStatuses((prev) =>
                      prev.some((s) => s.id === res.status.id) ? prev : [res.status, ...prev]
                    );
                    showToast('Status posted.');
                  }}
                  onMarkViewed={(statusId) => {
                    apiRequest(`/api/status/${statusId}/view`, { method: 'POST', token }).catch(() => {});
                    setStatuses((prev) =>
                      prev.map((s) =>
                        s.id === statusId && !s.viewedByUserIds.includes(me.id)
                          ? { ...s, viewedByUserIds: [...s.viewedByUserIds, me.id] }
                          : s
                      )
                    );
                  }}
                  onDeleteStatus={async (statusId) => {
                    await apiRequest(`/api/status/${statusId}`, { method: 'DELETE', token });
                    setStatuses((prev) => prev.filter((s) => s.id !== statusId));
                    showToast('Status deleted.');
                  }}
                  onReplyToStatus={async (targetUserId, caption, replyText) => {
                    const res = await apiRequest<{ chat: Chat }>('/api/chats/personal', {
                      method: 'POST',
                      token,
                      body: { targetUserId },
                    });
                    setChats((prev) =>
                      prev.some((c) => c.id === res.chat.id) ? prev : [res.chat, ...prev]
                    );
                    await apiRequest(`/api/chats/${res.chat.id}/messages`, {
                      method: 'POST',
                      token,
                      body: { type: 'text', text: `Replied to status ("${caption.slice(0, 40)}"): ${replyText}` },
                    });
                    await handleSelectChat(res.chat.id);
                    showToast('Reply sent.');
                  }}
                  hiMode={hiMode}
                />
              )}
              {tab === 'calls' && (
                <CallsPane
                  meId={me.id}
                  calls={calls}
                  contacts={contacts}
                  onStartCall={handleStartCall}
                  hiMode={hiMode}
                />
              )}
            </section>

            {/* Right Active Workspace Pane */}
            <section
              className={`${
                showMobileThread ? 'flex' : 'hidden lg:flex'
              } flex-1 min-w-0 min-h-0`}
            >
              {tab === 'chats' && activeChat ? (
                <div className="flex-1 flex min-w-0 min-h-0">
                  <div className="flex-1 min-w-0 min-h-0">
                    <ChatWindow
                      me={me}
                      token={token}
                      chat={activeChat}
                      messages={messagesByChat[activeChat.id] || []}
                      contacts={contacts}
                      typingUserIds={typingByChat[activeChat.id] || []}
                      highlightMessageId={highlightMsgId}
                      onBack={() => {
                        setActiveChatId(null);
                        setShowInfo(false);
                      }}
                      onOpenInfo={() => setShowInfo((s) => !s)}
                      onSendMessage={async (payload) => {
                        const res = await apiRequest<{ message: Message }>(
                          `/api/chats/${activeChat.id}/messages`,
                          { method: 'POST', token, body: payload }
                        );
                        setMessagesByChat((prev) => {
                          const existing = prev[activeChat.id] || [];
                          if (existing.some((m) => m.id === res.message.id)) return prev;
                          return { ...prev, [activeChat.id]: [...existing, res.message] };
                        });
                      }}
                      onEditMessage={async (messageId, text) => {
                        const res = await apiRequest<{ message: Message }>(`/api/messages/${messageId}`, {
                          method: 'PATCH',
                          token,
                          body: { text },
                        });
                        setMessagesByChat((prev) => ({
                          ...prev,
                          [activeChat.id]: (prev[activeChat.id] || []).map((m) =>
                            m.id === messageId ? res.message : m
                          ),
                        }));
                      }}
                      onDeleteMessage={async (messageId, scope) => {
                        await apiRequest(`/api/messages/${messageId}?scope=${scope}`, {
                          method: 'DELETE',
                          token,
                        });
                        if (scope === 'me') {
                          setMessagesByChat((prev) => ({
                            ...prev,
                            [activeChat.id]: (prev[activeChat.id] || []).filter((m) => m.id !== messageId),
                          }));
                        } else {
                          setMessagesByChat((prev) => ({
                            ...prev,
                            [activeChat.id]: (prev[activeChat.id] || []).map((m) =>
                              m.id === messageId
                                ? { ...m, deletedForEveryone: true, text: '', attachment: undefined }
                                : m
                            ),
                          }));
                        }
                      }}
                      onTyping={(isTyping) => {
                        if (wsRef.current?.readyState === WebSocket.OPEN) {
                          wsRef.current.send(
                            JSON.stringify({
                              type: isTyping ? 'typing:start' : 'typing:stop',
                              chatId: activeChat.id,
                            })
                          );
                        }
                      }}
                      onStartCall={handleStartCall}
                      onToggleBlock={async (targetId, currentlyBlocked) => {
                        const res = await apiRequest<{ blockedUserIds: string[] }>(
                          `/api/me/block/${targetId}`,
                          { method: currentlyBlocked ? 'DELETE' : 'POST', token }
                        );
                        setMe((prev) => (prev ? { ...prev, blockedUserIds: res.blockedUserIds } : prev));
                        showToast(currentlyBlocked ? 'Contact unblocked.' : 'Contact blocked.');
                      }}
                      onOpenReport={(userId, messageId) => {
                        const target = contacts.find((c) => c.id === userId);
                        setReportTarget({ userId, name: target?.name || 'User', messageId });
                      }}
                      onOpenLightbox={(url, alt) => setLightbox({ url, alt })}
                    />
                  </div>

                  {showInfo && (
                    <div className="fixed inset-0 lg:static z-30 lg:z-auto flex justify-end bg-black/40 lg:bg-transparent">
                      <InfoDrawer
                        me={me}
                        chat={activeChat}
                        contacts={contacts}
                        onClose={() => setShowInfo(false)}
                        onStartCall={handleStartCall}
                        onToggleBlock={async (targetId, currentlyBlocked) => {
                          const res = await apiRequest<{ blockedUserIds: string[] }>(
                            `/api/me/block/${targetId}`,
                            { method: currentlyBlocked ? 'DELETE' : 'POST', token }
                          );
                          setMe((prev) =>
                            prev ? { ...prev, blockedUserIds: res.blockedUserIds } : prev
                          );
                          showToast(currentlyBlocked ? 'Contact unblocked.' : 'Contact blocked.');
                        }}
                        onOpenReport={(userId) => {
                          const target = contacts.find((c) => c.id === userId);
                          setReportTarget({ userId, name: target?.name || 'User' });
                        }}
                        onUpdateGroup={async (chatId, payload) => {
                          const res = await apiRequest<{ chat: Chat }>(`/api/chats/${chatId}/group`, {
                            method: 'PATCH',
                            token,
                            body: payload,
                          });
                          setChats((prev) => prev.map((c) => (c.id === chatId ? res.chat : c)));
                          showToast('Group updated.');
                        }}
                        onAddMember={async (chatId, memberId) => {
                          const res = await apiRequest<{ chat: Chat }>(`/api/chats/${chatId}/members`, {
                            method: 'POST',
                            token,
                            body: { memberId },
                          });
                          setChats((prev) => prev.map((c) => (c.id === chatId ? res.chat : c)));
                        }}
                        onRemoveMember={async (chatId, memberId) => {
                          await apiRequest(`/api/chats/${chatId}/members/${memberId}`, {
                            method: 'DELETE',
                            token,
                          });
                          if (memberId === me.id) {
                            setChats((prev) => prev.filter((c) => c.id !== chatId));
                            setActiveChatId(null);
                            setShowInfo(false);
                            showToast('You left the group.');
                          }
                        }}
                        onToggleAdmin={async (chatId, memberId, makeAdmin) => {
                          const res = await apiRequest<{ chat: Chat }>(
                            `/api/chats/${chatId}/admins/${memberId}`,
                            { method: makeAdmin ? 'POST' : 'DELETE', token }
                          );
                          setChats((prev) => prev.map((c) => (c.id === chatId ? res.chat : c)));
                          showToast(makeAdmin ? 'Member promoted to admin.' : 'Admin dismissed.');
                        }}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#F7F8F9] dark:bg-[#0B141A]">
                  <div className="max-w-sm space-y-4">
                    <div className="mx-auto h-14 w-14 rounded-2xl bg-[#EAF3EF] dark:bg-[#202C33] text-[#0B6E4F] dark:text-[#00A884] flex items-center justify-center">
                      <MessageCircle className="h-7 w-7" />
                    </div>
                    <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                      WhatsApp 0.2 Indian
                    </h2>
                    <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                      Select a conversation to start messaging, share photos, documents, or voice notes, post a 24-hour status story, or place a voice or video call.
                    </p>
                    <div className="flex items-center justify-center gap-3 pt-2">
                      <button
                        onClick={() => setShowNewChat(true)}
                        className="min-h-[42px] px-4 rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold"
                      >
                        New Chat
                      </button>
                      <button
                        onClick={() => setShowNewGroup(true)}
                        className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#202C33] text-xs font-semibold"
                      >
                        New Group
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Navigation (hidden inside active chat thread) */}
      {!showMobileThread && (
        <nav className="lg:hidden h-16 bg-white/95 dark:bg-[#111B21]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center shrink-0 z-20">
          {navButtons.map((btn) => {
            const active = tab === btn.key;
            return (
              <button
                key={btn.key}
                onClick={() => setTab(btn.key)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-[#0B6E4F] dark:text-[#00A884]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {btn.icon}
                <span className="text-[11px] font-medium whitespace-nowrap">{btn.label}</span>
                {btn.badge && btn.badge > 0 ? (
                  <span className="absolute top-1.5 right-6 min-w-[16px] h-4 px-1 rounded-full bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[9px] font-mono font-semibold flex items-center justify-center tabular-nums">
                    {btn.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      )}

      {/* Modals */}
      {showNewChat && (
        <NewChatModal
          contacts={contacts}
          onClose={() => setShowNewChat(false)}
          onSelectContact={async (targetUserId) => {
            const res = await apiRequest<{ chat: Chat; contact: PublicUser }>('/api/chats/personal', {
              method: 'POST',
              token,
              body: { targetUserId },
            });
            setChats((prev) =>
              prev.some((c) => c.id === res.chat.id) ? prev : [res.chat, ...prev]
            );
            await handleSelectChat(res.chat.id);
          }}
          onAddByPhone={async (phone, name) => {
            const res = await apiRequest<{ chat: Chat; contact: PublicUser }>('/api/chats/personal', {
              method: 'POST',
              token,
              body: { phone, name },
            });
            setContacts((prev) =>
              prev.some((c) => c.id === res.contact.id) ? prev : [...prev, res.contact]
            );
            setChats((prev) =>
              prev.some((c) => c.id === res.chat.id) ? prev : [res.chat, ...prev]
            );
            await handleSelectChat(res.chat.id);
          }}
        />
      )}

      {showNewGroup && (
        <NewGroupModal
          contacts={contacts}
          onClose={() => setShowNewGroup(false)}
          onCreateGroup={async (name, description, memberIds) => {
            const res = await apiRequest<{ chat: Chat }>('/api/chats/group', {
              method: 'POST',
              token,
              body: { name, description, memberIds },
            });
            setChats((prev) => [res.chat, ...prev]);
            await handleSelectChat(res.chat.id);
            showToast(`Group "${name}" created.`);
          }}
        />
      )}

      {reportTarget && (
        <ReportModal
          targetName={reportTarget.name}
          onClose={() => setReportTarget(null)}
          onSubmit={async (reason, details) => {
            await apiRequest('/api/reports', {
              method: 'POST',
              token,
              body: {
                targetUserId: reportTarget.userId,
                messageId: reportTarget.messageId,
                reason,
                details,
              },
            });
            showToast(`Report submitted for ${reportTarget.name}.`);
          }}
        />
      )}

      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <button
            onClick={() => setLightbox(null)}
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/15 text-white flex items-center justify-center"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={safeUrl(lightbox.url)}
            alt={lightbox.alt}
            referrerPolicy="no-referrer"
            className="max-h-[90vh] max-w-[92vw] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {callSession && (
        <CallOverlay
          session={callSession}
          localStream={localStream}
          remoteStream={remoteStream}
          mediaNotice={mediaNotice}
          onAccept={handleAcceptCall}
          onReject={handleRejectCall}
          onEnd={handleEndCall}
          onToggleMute={() => {
            setCallSession((cur) => {
              if (!cur) return null;
              const nextMuted = !cur.muted;
              localStreamRef.current?.getAudioTracks().forEach((t) => {
                t.enabled = !nextMuted;
              });
              return { ...cur, muted: nextMuted };
            });
          }}
          onToggleCamera={() => {
            setCallSession((cur) => {
              if (!cur) return null;
              const nextOff = !cur.cameraOff;
              localStreamRef.current?.getVideoTracks().forEach((t) => {
                t.enabled = !nextOff;
              });
              return { ...cur, cameraOff: nextOff };
            });
          }}
          onToggleSpeaker={() => {
            setCallSession((cur) => (cur ? { ...cur, speakerOn: !cur.speakerOn } : null));
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
