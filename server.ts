import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';
const OTP_SECRET = process.env.OTP_SECRET || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Types mirrored from src/types.ts (kept standalone so server.js never imports client files)
type VisibilityOption = 'everyone' | 'contacts' | 'nobody';
type NotificationTone = 'chime' | 'sitar' | 'pulse' | 'silent';
type ThemeMode = 'light' | 'dark';
type MessageType = 'text' | 'image' | 'video' | 'document' | 'voice' | 'system';

interface UserSettings {
  privacy: {
    lastSeen: VisibilityOption;
    profilePhoto: VisibilityOption;
    about: VisibilityOption;
    readReceipts: boolean;
  };
  notifications: {
    messages: boolean;
    groups: boolean;
    calls: boolean;
    showPreview: boolean;
    tone: NotificationTone;
  };
  theme: ThemeMode;
  language: 'en' | 'hi';
  lastBackupAt: string | null;
}

interface StoredUser {
  id: string;
  phone: string;
  name: string;
  about: string;
  avatarUrl: string;
  lastSeen: string;
  blockedUserIds: string[];
  settings: UserSettings;
  createdAt: string;
}

interface Chat {
  id: string;
  type: 'personal' | 'group';
  name: string;
  description: string;
  avatarUrl: string;
  memberIds: string[];
  adminIds: string[];
  groupSettings: {
    onlyAdminsCanSend: boolean;
    onlyAdminsCanEditInfo: boolean;
  };
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface Attachment {
  url: string;
  name: string;
  mimeType: string;
  size: number;
  durationSec?: number;
}

interface Message {
  id: string;
  chatId: string;
  senderId: string;
  type: MessageType;
  text: string;
  attachment?: Attachment;
  replyToId?: string;
  replyPreview?: {
    senderName: string;
    text: string;
    type: MessageType;
  };
  edited: boolean;
  editedAt?: string;
  deletedForEveryone: boolean;
  deletedForUserIds: string[];
  readByUserIds: string[];
  deliveredToUserIds: string[];
  createdAt: string;
}

interface StatusItem {
  id: string;
  userId: string;
  type: 'text' | 'image' | 'video';
  text: string;
  mediaUrl?: string;
  bgColor: string;
  viewedByUserIds: string[];
  createdAt: string;
  expiresAt: string;
}

interface CallRecord {
  id: string;
  callerId: string;
  calleeId: string;
  chatId: string;
  type: 'voice' | 'video';
  status: 'completed' | 'missed' | 'declined' | 'ongoing';
  durationSec: number;
  startedAt: string;
  endedAt?: string;
}

interface ReportRecord {
  id: string;
  reporterId: string;
  targetUserId: string;
  messageId?: string;
  reason: string;
  details: string;
  createdAt: string;
}

interface BackupSnapshot {
  id: string;
  userId: string;
  createdAt: string;
  chatCount: number;
  messageCount: number;
  sizeBytes: number;
  payload: {
    chats: Chat[];
    messages: Message[];
    settings: UserSettings;
  };
}

interface StoreData {
  users: StoredUser[];
  chats: Chat[];
  messages: Message[];
  statuses: StatusItem[];
  calls: CallRecord[];
  reports: ReportRecord[];
  backups: BackupSnapshot[];
}

interface OtpEntry {
  hash: string;
  expiresAt: number;
  attempts: number;
}

interface AuthedRequest extends Request {
  userId?: string;
  token?: string;
}

const AVATAR_AARAV = '/src/assets/images/avatar_aarav_1798308973251.jpg';
const AVATAR_PRIYA = '/src/assets/images/avatar_priya_1798308974615.jpg';
const AVATAR_ROHAN = '/src/assets/images/avatar_rohan_1798308975803.jpg';
const STATUS_VARANASI = '/src/assets/images/status_varanasi_1798308977133.jpg';
const STATUS_CHAI = '/src/assets/images/status_chai_1798308976123.jpg';

function defaultSettings(): UserSettings {
  return {
    privacy: {
      lastSeen: 'everyone',
      profilePhoto: 'everyone',
      about: 'everyone',
      readReceipts: true,
    },
    notifications: {
      messages: true,
      groups: true,
      calls: true,
      showPreview: true,
      tone: 'chime',
    },
    theme: 'light',
    language: 'en',
    lastBackupAt: null,
  };
}

function createSeedStore(): StoreData {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const users: StoredUser[] = [
    {
      id: 'user_aarav',
      phone: '+919820111223',
      name: 'Aarav Sharma',
      about: 'Chai, cricket & weekend rides in Pune',
      avatarUrl: AVATAR_AARAV,
      lastSeen: iso(-4 * 60 * 1000),
      blockedUserIds: [],
      settings: defaultSettings(),
      createdAt: iso(-30 * 24 * 60 * 60 * 1000),
    },
    {
      id: 'user_priya',
      phone: '+919876544332',
      name: 'Priya Nair',
      about: 'Designing interfaces · Exploring Varanasi & Kochi',
      avatarUrl: AVATAR_PRIYA,
      lastSeen: iso(-12 * 60 * 1000),
      blockedUserIds: [],
      settings: defaultSettings(),
      createdAt: iso(-28 * 24 * 60 * 60 * 1000),
    },
    {
      id: 'user_rohan',
      phone: '+919811177889',
      name: 'Rohan Kulkarni',
      about: 'Available · Building clean web products',
      avatarUrl: AVATAR_ROHAN,
      lastSeen: iso(-2 * 60 * 60 * 1000),
      blockedUserIds: [],
      settings: defaultSettings(),
      createdAt: iso(-25 * 24 * 60 * 60 * 1000),
    },
  ];

  const chats: Chat[] = [
    {
      id: 'chat_seed_group',
      type: 'group',
      name: 'Mumbai Chai Circle',
      description: 'Weekend plans, cricket banter, and morning chai photos.',
      avatarUrl: '',
      memberIds: ['user_aarav', 'user_priya', 'user_rohan'],
      adminIds: ['user_aarav'],
      groupSettings: {
        onlyAdminsCanSend: false,
        onlyAdminsCanEditInfo: false,
      },
      createdBy: 'user_aarav',
      createdAt: iso(-7 * 24 * 60 * 60 * 1000),
      updatedAt: iso(-18 * 60 * 1000),
    },
  ];

  const messages: Message[] = [
    {
      id: 'msg_seed_1',
      chatId: 'chat_seed_group',
      senderId: 'user_aarav',
      type: 'text',
      text: 'Welcome to Mumbai Chai Circle! Anyone free for Marine Drive sunset on Saturday?',
      edited: false,
      deletedForEveryone: false,
      deletedForUserIds: [],
      readByUserIds: ['user_aarav', 'user_priya', 'user_rohan'],
      deliveredToUserIds: ['user_aarav', 'user_priya', 'user_rohan'],
      createdAt: iso(-95 * 60 * 1000),
    },
    {
      id: 'msg_seed_2',
      chatId: 'chat_seed_group',
      senderId: 'user_priya',
      type: 'text',
      text: 'Count me in! Just posted the sunrise photo from Varanasi ghats on Status too.',
      edited: false,
      deletedForEveryone: false,
      deletedForUserIds: [],
      readByUserIds: ['user_aarav', 'user_priya', 'user_rohan'],
      deliveredToUserIds: ['user_aarav', 'user_priya', 'user_rohan'],
      createdAt: iso(-42 * 60 * 1000),
    },
    {
      id: 'msg_seed_3',
      chatId: 'chat_seed_group',
      senderId: 'user_rohan',
      type: 'text',
      text: 'Perfect, let us meet around 5:30 PM near Nariman Point.',
      edited: false,
      deletedForEveryone: false,
      deletedForUserIds: [],
      readByUserIds: ['user_aarav', 'user_priya', 'user_rohan'],
      deliveredToUserIds: ['user_aarav', 'user_priya', 'user_rohan'],
      createdAt: iso(-18 * 60 * 1000),
    },
  ];

  const statuses: StatusItem[] = [
    {
      id: 'status_seed_priya',
      userId: 'user_priya',
      type: 'image',
      text: 'Morning stillness at Dashashwamedh Ghat, Varanasi',
      mediaUrl: STATUS_VARANASI,
      bgColor: '#0F172A',
      viewedByUserIds: [],
      createdAt: iso(-2 * 60 * 60 * 1000),
      expiresAt: iso(22 * 60 * 60 * 1000),
    },
    {
      id: 'status_seed_aarav',
      userId: 'user_aarav',
      type: 'image',
      text: 'Rainy Western Ghats + hot masala cutting chai',
      mediaUrl: STATUS_CHAI,
      bgColor: '#0B6E4F',
      viewedByUserIds: [],
      createdAt: iso(-4 * 60 * 60 * 1000),
      expiresAt: iso(20 * 60 * 60 * 1000),
    },
    {
      id: 'status_seed_rohan',
      userId: 'user_rohan',
      type: 'text',
      text: 'Shipping WhatsApp 0.2 Indian today — smooth, fast & private.',
      bgColor: '#0F4C5C',
      viewedByUserIds: [],
      createdAt: iso(-6 * 60 * 60 * 1000),
      expiresAt: iso(18 * 60 * 60 * 1000),
    },
  ];

  return {
    users,
    chats,
    messages,
    statuses,
    calls: [],
    reports: [],
    backups: [],
  };
}

function loadStore(): StoreData {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as StoreData;
      if (Array.isArray(parsed.users) && Array.isArray(parsed.chats) && Array.isArray(parsed.messages)) {
        return {
          users: parsed.users,
          chats: parsed.chats,
          messages: parsed.messages,
          statuses: Array.isArray(parsed.statuses) ? parsed.statuses : [],
          calls: Array.isArray(parsed.calls) ? parsed.calls : [],
          reports: Array.isArray(parsed.reports) ? parsed.reports : [],
          backups: Array.isArray(parsed.backups) ? parsed.backups : [],
        };
      }
    }
  } catch (err) {
    console.error('Failed to read store.json, recreating seed:', err);
  }
  const seed = createSeedStore();
  saveStore(seed);
  return seed;
}

function saveStore(data: StoreData): void {
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

const store = loadStore();

// In-memory OTP & session maps
const otpStore = new Map<string, OtpEntry>();
const sessionStore = new Map<string, { userId: string; createdAt: number }>();
const activeSockets = new Map<string, Set<WebSocket>>();
const activeCalls = new Map<
  string,
  {
    id: string;
    callerId: string;
    calleeId: string;
    chatId: string;
    type: 'voice' | 'video';
    startedAt: number;
    answeredAt: number | null;
  }
>();

function hashOtp(phone: string, code: string): string {
  return crypto.createHmac('sha256', OTP_SECRET).update(`${phone}:${code}`).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizePhone(input: string): string | null {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 13) {
    return `+91${digits.slice(-10)}`;
  }
  return null;
}

function isUserOnline(userId: string): boolean {
  const set = activeSockets.get(userId);
  return !!set && set.size > 0;
}

function isSafeMediaUrl(url?: string): boolean {
  if (!url) return true;
  if (url.startsWith('/api/uploads/') || url.startsWith('/src/assets/images/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function canSeeField(
  visibility: VisibilityOption,
  viewerId: string,
  target: StoredUser
): boolean {
  if (viewerId === target.id) return true;
  if (target.blockedUserIds.includes(viewerId)) return false;
  if (visibility === 'nobody') return false;
  if (visibility === 'everyone') return true;
  // contacts = shares at least one chat with target
  return store.chats.some(
    (c) => c.memberIds.includes(viewerId) && c.memberIds.includes(target.id)
  );
}

function toPublicUser(target: StoredUser, viewerId: string) {
  const canLastSeen = canSeeField(target.settings.privacy.lastSeen, viewerId, target);
  const canAvatar = canSeeField(target.settings.privacy.profilePhoto, viewerId, target);
  const canAbout = canSeeField(target.settings.privacy.about, viewerId, target);

  return {
    id: target.id,
    phone: target.phone,
    name: target.name,
    about: canAbout ? target.about : '',
    avatarUrl: canAvatar ? target.avatarUrl : '',
    isOnline: canLastSeen ? isUserOnline(target.id) : false,
    lastSeen: canLastSeen ? target.lastSeen : null,
  };
}

function formatMessageForUser(msg: Message, userId: string): Message {
  if (msg.deletedForEveryone) {
    return {
      ...msg,
      text: '',
      attachment: undefined,
      replyPreview: undefined,
    };
  }
  return msg;
}

function formatChatForUser(chat: Chat, userId: string) {
  const visibleMessages = store.messages
    .filter((m) => m.chatId === chat.id && !m.deletedForUserIds.includes(userId))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const last = visibleMessages.length > 0 ? visibleMessages[visibleMessages.length - 1] : null;
  const unreadCount = visibleMessages.filter(
    (m) => m.senderId !== userId && m.type !== 'system' && !m.readByUserIds.includes(userId)
  ).length;

  let displayName = chat.name;
  let displayAvatar = chat.avatarUrl;
  if (chat.type === 'personal') {
    const peerId = chat.memberIds.find((id) => id !== userId);
    const peer = store.users.find((u) => u.id === peerId);
    if (peer) {
      const pub = toPublicUser(peer, userId);
      displayName = pub.name;
      displayAvatar = pub.avatarUrl;
    }
  }

  return {
    ...chat,
    name: displayName,
    avatarUrl: displayAvatar,
    lastMessage: last ? formatMessageForUser(last, userId) : null,
    unreadCount,
  };
}

function sendWs(userId: string, payload: unknown): void {
  const sockets = activeSockets.get(userId);
  if (!sockets) return;
  const serialized = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function broadcastPresence(userId: string): void {
  const target = store.users.find((u) => u.id === userId);
  if (!target) return;
  for (const viewerId of activeSockets.keys()) {
    if (viewerId === userId) continue;
    const pub = toPublicUser(target, viewerId);
    sendWs(viewerId, {
      type: 'presence:update',
      userId,
      isOnline: pub.isOnline,
      lastSeen: pub.lastSeen,
    });
  }
}

function ensureStarterChatsForNewUser(newUser: StoredUser): void {
  const seedUsers = store.users.filter((u) =>
    ['user_aarav', 'user_priya', 'user_rohan'].includes(u.id) && u.id !== newUser.id
  );
  const now = Date.now();

  for (let i = 0; i < seedUsers.length; i++) {
    const contact = seedUsers[i];
    const existing = store.chats.find(
      (c) =>
        c.type === 'personal' &&
        c.memberIds.includes(newUser.id) &&
        c.memberIds.includes(contact.id)
    );
    if (!existing) {
      const chatId = `chat_${crypto.randomUUID().slice(0, 8)}`;
      const msgTime = new Date(now - (i + 1) * 28 * 60 * 1000).toISOString();
      store.chats.push({
        id: chatId,
        type: 'personal',
        name: contact.name,
        description: '',
        avatarUrl: contact.avatarUrl,
        memberIds: [newUser.id, contact.id],
        adminIds: [],
        groupSettings: { onlyAdminsCanSend: false, onlyAdminsCanEditInfo: false },
        createdBy: contact.id,
        createdAt: msgTime,
        updatedAt: msgTime,
      });

      const welcomeTexts: Record<string, string> = {
        user_aarav: 'Namaste! Welcome to WhatsApp 0.2 Indian. Try a voice note, status update, or video call anytime.',
        user_priya: 'Hey! Just shared a Varanasi sunrise photo in Status. How are you doing today?',
        user_rohan: 'Let me know once you want to test the group admin settings or chat backup export.',
      };

      store.messages.push({
        id: `msg_${crypto.randomUUID().slice(0, 10)}`,
        chatId,
        senderId: contact.id,
        type: 'text',
        text: welcomeTexts[contact.id] || 'Hello!',
        edited: false,
        deletedForEveryone: false,
        deletedForUserIds: [],
        readByUserIds: [contact.id],
        deliveredToUserIds: [contact.id, newUser.id],
        createdAt: msgTime,
      });
    }
  }

  // Add new user to Mumbai Chai Circle starter group
  const starterGroup = store.chats.find((c) => c.id === 'chat_seed_group');
  if (starterGroup && !starterGroup.memberIds.includes(newUser.id)) {
    starterGroup.memberIds.push(newUser.id);
    if (!starterGroup.adminIds.includes(newUser.id)) {
      starterGroup.adminIds.push(newUser.id);
    }
  }
}

function getActiveStatuses() {
  const now = Date.now();
  return store.statuses
    .filter((s) => new Date(s.expiresAt).getTime() > now)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const session = sessionStore.get(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const user = store.users.find((u) => u.id === session.userId);
  if (!user) {
    sessionStore.delete(token);
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  req.userId = user.id;
  req.token = token;
  next();
}

function sanitizeText(input: unknown, maxLen = 4000): string {
  return String(input ?? '').trim().slice(0, maxLen);
}

const ALLOWED_UPLOAD_TYPES = new Map<string, string>([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
  ['video/mp4', '.mp4'],
  ['video/webm', '.webm'],
  ['video/quicktime', '.mov'],
  ['audio/webm', '.webm'],
  ['audio/ogg', '.ogg'],
  ['audio/mpeg', '.mp3'],
  ['audio/mp4', '.m4a'],
  ['audio/wav', '.wav'],
  ['application/pdf', '.pdf'],
  ['text/plain', '.txt'],
  ['text/csv', '.csv'],
  ['application/json', '.json'],
  ['application/msword', '.doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
  ['application/zip', '.zip'],
]);

const INLINE_MEDIA_EXTS = new Set(['.jpg', '.png', '.webp', '.gif', '.mp4', '.webm', '.mov', '.ogg', '.mp3', '.m4a', '.wav']);

function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // --- Auth: Mobile Number + OTP ---
  app.post('/api/auth/request-otp', (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    if (!phone) {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = Date.now() + 5 * 60 * 1000;
    otpStore.set(phone, {
      hash: hashOtp(phone, code),
      expiresAt,
      attempts: 0,
    });

    res.json({
      phone,
      expiresInSec: 300,
      // Transparent preview code since no external SMS gateway is connected
      previewOtp: code,
      message: 'OTP generated for verification preview.',
    });
  });

  app.post('/api/auth/verify-otp', (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    const code = String(req.body?.otp || '').replace(/\D/g, '').slice(0, 6);

    if (!phone || code.length !== 6) {
      res.status(400).json({ error: 'Provide a valid mobile number and 6-digit OTP.' });
      return;
    }

    const entry = otpStore.get(phone);
    if (!entry) {
      res.status(400).json({ error: 'Request a new OTP code first.' });
      return;
    }
    if (Date.now() > entry.expiresAt) {
      otpStore.delete(phone);
      res.status(400).json({ error: 'OTP expired. Request a new code.' });
      return;
    }
    entry.attempts += 1;
    if (entry.attempts > 5) {
      otpStore.delete(phone);
      res.status(429).json({ error: 'Too many invalid attempts. Request a new OTP.' });
      return;
    }

    const candidateHash = hashOtp(phone, code);
    if (!safeEqualHex(entry.hash, candidateHash)) {
      res.status(400).json({ error: 'Incorrect OTP code. Try again.' });
      return;
    }

    otpStore.delete(phone);

    let user = store.users.find((u) => u.phone === phone);
    let isNewUser = false;
    if (!user) {
      isNewUser = true;
      user = {
        id: `user_${crypto.randomUUID().slice(0, 10)}`,
        phone,
        name: '',
        about: 'Available on WhatsApp 0.2 Indian',
        avatarUrl: '',
        lastSeen: new Date().toISOString(),
        blockedUserIds: [],
        settings: defaultSettings(),
        createdAt: new Date().toISOString(),
      };
      store.users.push(user);
      ensureStarterChatsForNewUser(user);
      saveStore(store);
    }

    const token = crypto.randomBytes(32).toString('base64url');
    sessionStore.set(token, { userId: user.id, createdAt: Date.now() });

    res.json({
      token,
      isNewUser,
      needsProfileSetup: !user.name.trim(),
      user: {
        ...user,
        isOnline: true,
      },
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    if (req.token) sessionStore.delete(req.token);
    const user = store.users.find((u) => u.id === userId);
    if (user) {
      user.lastSeen = new Date().toISOString();
      saveStore(store);
    }
    broadcastPresence(userId);
    res.json({ ok: true });
  });

  // --- Bootstrap ---
  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const me = store.users.find((u) => u.id === userId)!;

    const chats = store.chats
      .filter((c) => c.memberIds.includes(userId))
      .map((c) => formatChatForUser(c, userId))
      .sort((a, b) => {
        const tA = new Date(a.lastMessage?.createdAt || a.updatedAt).getTime();
        const tB = new Date(b.lastMessage?.createdAt || b.updatedAt).getTime();
        return tB - tA;
      });

    const contacts = store.users
      .filter((u) => u.id !== userId)
      .map((u) => toPublicUser(u, userId));

    const statuses = getActiveStatuses();
    const calls = store.calls
      .filter((c) => c.callerId === userId || c.calleeId === userId)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());

    const backups = store.backups
      .filter((b) => b.userId === userId)
      .map(({ payload: _payload, userId: _uid, ...meta }) => meta)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({
      me: {
        ...me,
        isOnline: true,
      },
      contacts,
      chats,
      statuses,
      calls,
      backups,
    });
  });

  // --- Safe File Upload & Serving ---
  app.post('/api/upload', requireAuth, (req: AuthedRequest, res) => {
    const rawDataUrl = String(req.body?.dataUrl || '');
    const originalName = sanitizeText(req.body?.name || 'file', 120).replace(/[^a-zA-Z0-9._\- ]/g, '_');

    const match = rawDataUrl.match(/^data:([a-zA-Z0-9/+.\-]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Invalid upload format.' });
      return;
    }

    const mimeType = match[1].toLowerCase().split(';')[0];
    const base64Data = match[2];
    const ext = ALLOWED_UPLOAD_TYPES.get(mimeType);
    if (!ext) {
      res.status(400).json({ error: `Unsupported file type (${mimeType}).` });
      return;
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0 || buffer.length > 11 * 1024 * 1024) {
      res.status(400).json({ error: 'File must be smaller than 10 MB.' });
      return;
    }

    const safeFileName = `${crypto.randomUUID()}${ext}`;
    const resolved = path.resolve(UPLOADS_DIR, safeFileName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid file destination.' });
      return;
    }

    fs.writeFileSync(resolved, buffer);
    res.json({
      url: `/api/uploads/${safeFileName}`,
      name: originalName || safeFileName,
      mimeType,
      size: buffer.length,
    });
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (!/^[a-f0-9\-]+\.[a-z0-9]+$/i.test(filename)) {
      res.status(400).send('Invalid file name.');
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).send('Not found.');
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!INLINE_MEDIA_EXTS.has(ext)) {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    }
    res.sendFile(resolved);
  });

  // --- Profile & Settings ---
  app.patch('/api/me/profile', requireAuth, (req: AuthedRequest, res) => {
    const me = store.users.find((u) => u.id === req.userId!)!;
    if (req.body?.name !== undefined) {
      const name = sanitizeText(req.body.name, 60);
      if (name.length < 1) {
        res.status(400).json({ error: 'Display name cannot be empty.' });
        return;
      }
      me.name = name;
    }
    if (req.body?.about !== undefined) {
      me.about = sanitizeText(req.body.about, 160);
    }
    if (req.body?.avatarUrl !== undefined) {
      const url = sanitizeText(req.body.avatarUrl, 300);
      if (!isSafeMediaUrl(url)) {
        res.status(400).json({ error: 'Invalid avatar URL.' });
        return;
      }
      me.avatarUrl = url;
    }
    saveStore(store);

    for (const viewerId of activeSockets.keys()) {
      sendWs(viewerId, {
        type: 'user:update',
        user: toPublicUser(me, viewerId),
      });
    }

    res.json({ me: { ...me, isOnline: true } });
  });

  app.patch('/api/me/settings', requireAuth, (req: AuthedRequest, res) => {
    const me = store.users.find((u) => u.id === req.userId!)!;
    const body = req.body || {};

    if (body.privacy && typeof body.privacy === 'object') {
      const validVis = new Set<VisibilityOption>(['everyone', 'contacts', 'nobody']);
      if (validVis.has(body.privacy.lastSeen)) me.settings.privacy.lastSeen = body.privacy.lastSeen;
      if (validVis.has(body.privacy.profilePhoto)) me.settings.privacy.profilePhoto = body.privacy.profilePhoto;
      if (validVis.has(body.privacy.about)) me.settings.privacy.about = body.privacy.about;
      if (typeof body.privacy.readReceipts === 'boolean') {
        me.settings.privacy.readReceipts = body.privacy.readReceipts;
      }
    }

    if (body.notifications && typeof body.notifications === 'object') {
      const validTones = new Set<NotificationTone>(['chime', 'sitar', 'pulse', 'silent']);
      if (typeof body.notifications.messages === 'boolean') {
        me.settings.notifications.messages = body.notifications.messages;
      }
      if (typeof body.notifications.groups === 'boolean') {
        me.settings.notifications.groups = body.notifications.groups;
      }
      if (typeof body.notifications.calls === 'boolean') {
        me.settings.notifications.calls = body.notifications.calls;
      }
      if (typeof body.notifications.showPreview === 'boolean') {
        me.settings.notifications.showPreview = body.notifications.showPreview;
      }
      if (validTones.has(body.notifications.tone)) {
        me.settings.notifications.tone = body.notifications.tone;
      }
    }

    if (body.theme === 'light' || body.theme === 'dark') {
      me.settings.theme = body.theme;
    }
    if (body.language === 'en' || body.language === 'hi') {
      me.settings.language = body.language;
    }

    saveStore(store);
    broadcastPresence(me.id);
    for (const viewerId of activeSockets.keys()) {
      if (viewerId !== me.id) {
        sendWs(viewerId, { type: 'user:update', user: toPublicUser(me, viewerId) });
      }
    }

    res.json({ me: { ...me, isOnline: true } });
  });

  // --- Block & Report ---
  app.post('/api/me/block/:targetId', requireAuth, (req: AuthedRequest, res) => {
    const me = store.users.find((u) => u.id === req.userId!)!;
    const targetId = String(req.params.targetId || '');
    if (targetId === me.id || !store.users.some((u) => u.id === targetId)) {
      res.status(400).json({ error: 'Invalid user.' });
      return;
    }
    if (!me.blockedUserIds.includes(targetId)) {
      me.blockedUserIds.push(targetId);
      saveStore(store);
    }
    res.json({ blockedUserIds: me.blockedUserIds });
  });

  app.delete('/api/me/block/:targetId', requireAuth, (req: AuthedRequest, res) => {
    const me = store.users.find((u) => u.id === req.userId!)!;
    const targetId = String(req.params.targetId || '');
    me.blockedUserIds = me.blockedUserIds.filter((id) => id !== targetId);
    saveStore(store);
    res.json({ blockedUserIds: me.blockedUserIds });
  });

  app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
    const targetUserId = sanitizeText(req.body?.targetUserId, 80);
    const reason = sanitizeText(req.body?.reason || 'Spam', 80);
    const details = sanitizeText(req.body?.details || '', 500);
    const messageId = req.body?.messageId ? sanitizeText(req.body.messageId, 80) : undefined;

    if (!store.users.some((u) => u.id === targetUserId)) {
      res.status(400).json({ error: 'Reported user not found.' });
      return;
    }

    const report: ReportRecord = {
      id: `rep_${crypto.randomUUID().slice(0, 8)}`,
      reporterId: req.userId!,
      targetUserId,
      messageId,
      reason,
      details,
      createdAt: new Date().toISOString(),
    };
    store.reports.push(report);
    saveStore(store);
    res.status(201).json({ report });
  });

  // --- Users & Global Search ---
  app.get('/api/search', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const q = sanitizeText(req.query.q, 100).toLowerCase();
    if (!q) {
      res.json({ messages: [], contacts: [] });
      return;
    }

    const userChatIds = new Set(
      store.chats.filter((c) => c.memberIds.includes(userId)).map((c) => c.id)
    );

    const contacts = store.users
      .filter((u) => u.id !== userId)
      .filter((u) => u.name.toLowerCase().includes(q) || u.phone.toLowerCase().includes(q))
      .map((u) => toPublicUser(u, userId));

    const matchedMessages = store.messages
      .filter(
        (m) =>
          userChatIds.has(m.chatId) &&
          !m.deletedForEveryone &&
          !m.deletedForUserIds.includes(userId) &&
          (m.text.toLowerCase().includes(q) || (m.attachment?.name || '').toLowerCase().includes(q))
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 40);

    res.json({ messages: matchedMessages, contacts });
  });

  // --- Chats & Groups ---
  app.post('/api/chats/personal', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    let targetUser = req.body?.targetUserId
      ? store.users.find((u) => u.id === req.body.targetUserId)
      : undefined;

    if (!targetUser && req.body?.phone) {
      const normalized = normalizePhone(req.body.phone);
      if (!normalized) {
        res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
        return;
      }
      targetUser = store.users.find((u) => u.phone === normalized);
      if (!targetUser) {
        // Create contact profile so user can message them immediately
        targetUser = {
          id: `user_${crypto.randomUUID().slice(0, 10)}`,
          phone: normalized,
          name: sanitizeText(req.body?.name, 50) || normalized,
          about: 'Invited on WhatsApp 0.2 Indian',
          avatarUrl: '',
          lastSeen: new Date().toISOString(),
          blockedUserIds: [],
          settings: defaultSettings(),
          createdAt: new Date().toISOString(),
        };
        store.users.push(targetUser);
      }
    }

    if (!targetUser || targetUser.id === userId) {
      res.status(400).json({ error: 'Select another contact to start a chat.' });
      return;
    }

    let chat = store.chats.find(
      (c) =>
        c.type === 'personal' &&
        c.memberIds.includes(userId) &&
        c.memberIds.includes(targetUser!.id)
    );
    if (!chat) {
      const now = new Date().toISOString();
      chat = {
        id: `chat_${crypto.randomUUID().slice(0, 10)}`,
        type: 'personal',
        name: targetUser.name,
        description: '',
        avatarUrl: targetUser.avatarUrl,
        memberIds: [userId, targetUser.id],
        adminIds: [],
        groupSettings: { onlyAdminsCanSend: false, onlyAdminsCanEditInfo: false },
        createdBy: userId,
        createdAt: now,
        updatedAt: now,
      };
      store.chats.push(chat);
      saveStore(store);

      for (const mId of chat.memberIds) {
        sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
      }
    }

    res.json({
      chat: formatChatForUser(chat, userId),
      contact: toPublicUser(targetUser, userId),
    });
  });

  app.post('/api/chats/group', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const me = store.users.find((u) => u.id === userId)!;
    const name = sanitizeText(req.body?.name, 60);
    const description = sanitizeText(req.body?.description || '', 240);
    const rawMembers = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];

    if (name.length < 2) {
      res.status(400).json({ error: 'Group name must be at least 2 characters.' });
      return;
    }

    const validMemberIds = Array.from(
      new Set([
        userId,
        ...rawMembers.filter((id: unknown) => typeof id === 'string' && store.users.some((u) => u.id === id)),
      ])
    ) as string[];

    const now = new Date().toISOString();
    const chat: Chat = {
      id: `grp_${crypto.randomUUID().slice(0, 10)}`,
      type: 'group',
      name,
      description,
      avatarUrl: '',
      memberIds: validMemberIds,
      adminIds: [userId],
      groupSettings: {
        onlyAdminsCanSend: false,
        onlyAdminsCanEditInfo: false,
      },
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    };
    store.chats.push(chat);

    const sysMsg: Message = {
      id: `msg_${crypto.randomUUID().slice(0, 10)}`,
      chatId: chat.id,
      senderId: userId,
      type: 'system',
      text: `${me.name || me.phone} created the group "${name}"`,
      edited: false,
      deletedForEveryone: false,
      deletedForUserIds: [],
      readByUserIds: [userId],
      deliveredToUserIds: validMemberIds,
      createdAt: now,
    };
    store.messages.push(sysMsg);
    saveStore(store);

    for (const mId of validMemberIds) {
      sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
      sendWs(mId, { type: 'message:new', message: sysMsg });
    }

    res.status(201).json({ chat: formatChatForUser(chat, userId) });
  });

  app.patch('/api/chats/:chatId/group', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const chat = store.chats.find((c) => c.id === req.params.chatId && c.type === 'group');
    if (!chat || !chat.memberIds.includes(userId)) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }

    const isAdmin = chat.adminIds.includes(userId);
    if (chat.groupSettings.onlyAdminsCanEditInfo && !isAdmin) {
      res.status(403).json({ error: 'Only group admins can edit group info.' });
      return;
    }

    if (req.body?.name !== undefined) {
      const name = sanitizeText(req.body.name, 60);
      if (name.length < 2) {
        res.status(400).json({ error: 'Group name must be at least 2 characters.' });
        return;
      }
      chat.name = name;
    }
    if (req.body?.description !== undefined) {
      chat.description = sanitizeText(req.body.description, 240);
    }
    if (req.body?.groupSettings && typeof req.body.groupSettings === 'object') {
      if (!isAdmin) {
        res.status(403).json({ error: 'Only group admins can change group permissions.' });
        return;
      }
      if (typeof req.body.groupSettings.onlyAdminsCanSend === 'boolean') {
        chat.groupSettings.onlyAdminsCanSend = req.body.groupSettings.onlyAdminsCanSend;
      }
      if (typeof req.body.groupSettings.onlyAdminsCanEditInfo === 'boolean') {
        chat.groupSettings.onlyAdminsCanEditInfo = req.body.groupSettings.onlyAdminsCanEditInfo;
      }
    }

    chat.updatedAt = new Date().toISOString();
    saveStore(store);

    for (const mId of chat.memberIds) {
      sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
    }

    res.json({ chat: formatChatForUser(chat, userId) });
  });

  app.post('/api/chats/:chatId/members', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const chat = store.chats.find((c) => c.id === req.params.chatId && c.type === 'group');
    if (!chat || !chat.memberIds.includes(userId)) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    if (!chat.adminIds.includes(userId)) {
      res.status(403).json({ error: 'Only group admins can add members.' });
      return;
    }

    const memberId = String(req.body?.memberId || '');
    const target = store.users.find((u) => u.id === memberId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (!chat.memberIds.includes(memberId)) {
      chat.memberIds.push(memberId);
      const sysMsg: Message = {
        id: `msg_${crypto.randomUUID().slice(0, 10)}`,
        chatId: chat.id,
        senderId: userId,
        type: 'system',
        text: `${target.name || target.phone} was added to the group`,
        edited: false,
        deletedForEveryone: false,
        deletedForUserIds: [],
        readByUserIds: [userId],
        deliveredToUserIds: chat.memberIds,
        createdAt: new Date().toISOString(),
      };
      store.messages.push(sysMsg);
      chat.updatedAt = sysMsg.createdAt;
      saveStore(store);

      for (const mId of chat.memberIds) {
        sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
        sendWs(mId, { type: 'message:new', message: sysMsg });
      }
    }

    res.json({ chat: formatChatForUser(chat, userId) });
  });

  app.delete('/api/chats/:chatId/members/:memberId', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const memberId = String(req.params.memberId || '');
    const chat = store.chats.find((c) => c.id === req.params.chatId && c.type === 'group');
    if (!chat || !chat.memberIds.includes(userId)) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    if (memberId !== userId && !chat.adminIds.includes(userId)) {
      res.status(403).json({ error: 'Only admins can remove other members.' });
      return;
    }

    const target = store.users.find((u) => u.id === memberId);
    chat.memberIds = chat.memberIds.filter((id) => id !== memberId);
    chat.adminIds = chat.adminIds.filter((id) => id !== memberId);
    if (chat.adminIds.length === 0 && chat.memberIds.length > 0) {
      chat.adminIds.push(chat.memberIds[0]);
    }

    const sysMsg: Message = {
      id: `msg_${crypto.randomUUID().slice(0, 10)}`,
      chatId: chat.id,
      senderId: userId,
      type: 'system',
      text:
        memberId === userId
          ? `${target?.name || 'Member'} left the group`
          : `${target?.name || 'Member'} was removed from the group`,
      edited: false,
      deletedForEveryone: false,
      deletedForUserIds: [],
      readByUserIds: [],
      deliveredToUserIds: chat.memberIds,
      createdAt: new Date().toISOString(),
    };
    store.messages.push(sysMsg);
    chat.updatedAt = sysMsg.createdAt;
    saveStore(store);

    sendWs(memberId, { type: 'chat:removed', chatId: chat.id });
    for (const mId of chat.memberIds) {
      sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
      sendWs(mId, { type: 'message:new', message: sysMsg });
    }

    res.json({ ok: true, chat: chat.memberIds.includes(userId) ? formatChatForUser(chat, userId) : null });
  });

  app.post('/api/chats/:chatId/admins/:memberId', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const memberId = String(req.params.memberId || '');
    const chat = store.chats.find((c) => c.id === req.params.chatId && c.type === 'group');
    if (!chat || !chat.adminIds.includes(userId)) {
      res.status(403).json({ error: 'Only group admins can manage admins.' });
      return;
    }
    if (!chat.memberIds.includes(memberId)) {
      res.status(404).json({ error: 'Member not in group.' });
      return;
    }
    if (!chat.adminIds.includes(memberId)) {
      chat.adminIds.push(memberId);
      saveStore(store);
      for (const mId of chat.memberIds) {
        sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
      }
    }
    res.json({ chat: formatChatForUser(chat, userId) });
  });

  app.delete('/api/chats/:chatId/admins/:memberId', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const memberId = String(req.params.memberId || '');
    const chat = store.chats.find((c) => c.id === req.params.chatId && c.type === 'group');
    if (!chat || !chat.adminIds.includes(userId)) {
      res.status(403).json({ error: 'Only group admins can manage admins.' });
      return;
    }
    if (chat.adminIds.length <= 1 && chat.adminIds.includes(memberId)) {
      res.status(400).json({ error: 'Group must have at least one admin.' });
      return;
    }
    chat.adminIds = chat.adminIds.filter((id) => id !== memberId);
    saveStore(store);
    for (const mId of chat.memberIds) {
      sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
    }
    res.json({ chat: formatChatForUser(chat, userId) });
  });

  // --- Messages ---
  app.get('/api/chats/:chatId/messages', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const chat = store.chats.find((c) => c.id === req.params.chatId && c.memberIds.includes(userId));
    if (!chat) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    const messages = store.messages
      .filter((m) => m.chatId === chat.id && !m.deletedForUserIds.includes(userId))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .map((m) => formatMessageForUser(m, userId));

    res.json({ messages });
  });

  app.post('/api/chats/:chatId/messages', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const chat = store.chats.find((c) => c.id === req.params.chatId && c.memberIds.includes(userId));
    if (!chat) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    if (chat.type === 'group' && chat.groupSettings.onlyAdminsCanSend && !chat.adminIds.includes(userId)) {
      res.status(403).json({ error: 'Only admins can send messages in this group.' });
      return;
    }

    if (chat.type === 'personal') {
      const peerId = chat.memberIds.find((id) => id !== userId);
      const peer = store.users.find((u) => u.id === peerId);
      const me = store.users.find((u) => u.id === userId)!;
      if (me.blockedUserIds.includes(peerId || '')) {
        res.status(403).json({ error: 'Unblock this contact to send a message.' });
        return;
      }
      if (peer && peer.blockedUserIds.includes(userId)) {
        res.status(403).json({ error: 'Message could not be delivered.' });
        return;
      }
    }

    const type: MessageType = ['text', 'image', 'video', 'document', 'voice'].includes(req.body?.type)
      ? req.body.type
      : 'text';
    const text = sanitizeText(req.body?.text, 4000);
    let attachment: Attachment | undefined;

    if (req.body?.attachment && typeof req.body.attachment === 'object') {
      const rawUrl = sanitizeText(req.body.attachment.url, 300);
      if (!isSafeMediaUrl(rawUrl)) {
        res.status(400).json({ error: 'Invalid attachment URL.' });
        return;
      }
      attachment = {
        url: rawUrl,
        name: sanitizeText(req.body.attachment.name || 'attachment', 140),
        mimeType: sanitizeText(req.body.attachment.mimeType || 'application/octet-stream', 100),
        size: Math.max(0, Math.min(Number(req.body.attachment.size) || 0, 20 * 1024 * 1024)),
        durationSec: req.body.attachment.durationSec
          ? Math.max(0, Math.min(Number(req.body.attachment.durationSec), 3600))
          : undefined,
      };
    }

    if (type === 'text' && !text) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    let replyPreview: Message['replyPreview'];
    const replyToId = req.body?.replyToId ? sanitizeText(req.body.replyToId, 80) : undefined;
    if (replyToId) {
      const target = store.messages.find((m) => m.id === replyToId && m.chatId === chat.id);
      if (target && !target.deletedForEveryone) {
        const targetSender = store.users.find((u) => u.id === target.senderId);
        replyPreview = {
          senderName: targetSender?.name || 'User',
          text: target.text || target.attachment?.name || target.type,
          type: target.type,
        };
      }
    }

    const now = new Date().toISOString();
    const onlineMembers = chat.memberIds.filter((id) => isUserOnline(id) || id === userId);
    const msg: Message = {
      id: `msg_${crypto.randomUUID().slice(0, 12)}`,
      chatId: chat.id,
      senderId: userId,
      type,
      text,
      attachment,
      replyToId,
      replyPreview,
      edited: false,
      deletedForEveryone: false,
      deletedForUserIds: [],
      readByUserIds: [userId],
      deliveredToUserIds: Array.from(new Set(onlineMembers)),
      createdAt: now,
    };

    store.messages.push(msg);
    chat.updatedAt = now;
    saveStore(store);

    for (const mId of chat.memberIds) {
      sendWs(mId, { type: 'message:new', message: msg });
      sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
    }

    res.status(201).json({ message: msg });
  });

  app.post('/api/chats/:chatId/read', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const me = store.users.find((u) => u.id === userId)!;
    const chat = store.chats.find((c) => c.id === req.params.chatId && c.memberIds.includes(userId));
    if (!chat) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }

    const changedIds: string[] = [];
    for (const msg of store.messages) {
      if (msg.chatId !== chat.id || msg.senderId === userId) continue;
      if (!msg.deliveredToUserIds.includes(userId)) {
        msg.deliveredToUserIds.push(userId);
      }
      if (!msg.readByUserIds.includes(userId)) {
        msg.readByUserIds.push(userId);
        changedIds.push(msg.id);
      }
    }

    if (changedIds.length > 0) {
      saveStore(store);
      if (me.settings.privacy.readReceipts) {
        for (const mId of chat.memberIds) {
          sendWs(mId, {
            type: 'message:read',
            chatId: chat.id,
            readerId: userId,
            messageIds: changedIds,
          });
        }
      }
    }

    res.json({ ok: true, count: changedIds.length });
  });

  app.patch('/api/messages/:messageId', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const msg = store.messages.find((m) => m.id === req.params.messageId);
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    if (msg.senderId !== userId) {
      res.status(403).json({ error: 'You can only edit your own messages.' });
      return;
    }
    if (msg.deletedForEveryone || msg.type !== 'text') {
      res.status(400).json({ error: 'This message cannot be edited.' });
      return;
    }
    const text = sanitizeText(req.body?.text, 4000);
    if (!text) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    msg.text = text;
    msg.edited = true;
    msg.editedAt = new Date().toISOString();
    saveStore(store);

    const chat = store.chats.find((c) => c.id === msg.chatId);
    if (chat) {
      for (const mId of chat.memberIds) {
        sendWs(mId, { type: 'message:edit', message: msg });
        sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
      }
    }

    res.json({ message: msg });
  });

  app.delete('/api/messages/:messageId', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const scope = req.query.scope === 'everyone' ? 'everyone' : 'me';
    const msg = store.messages.find((m) => m.id === req.params.messageId);
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const chat = store.chats.find((c) => c.id === msg.chatId && c.memberIds.includes(userId));
    if (!chat) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    if (scope === 'everyone') {
      if (msg.senderId !== userId) {
        res.status(403).json({ error: 'Only the sender can delete for everyone.' });
        return;
      }
      msg.deletedForEveryone = true;
      msg.text = '';
      msg.attachment = undefined;
      msg.replyPreview = undefined;
      saveStore(store);

      for (const mId of chat.memberIds) {
        sendWs(mId, { type: 'message:delete', scope: 'everyone', messageId: msg.id, chatId: chat.id });
        sendWs(mId, { type: 'chat:update', chat: formatChatForUser(chat, mId) });
      }
      res.json({ ok: true, scope: 'everyone' });
      return;
    }

    if (!msg.deletedForUserIds.includes(userId)) {
      msg.deletedForUserIds.push(userId);
      saveStore(store);
    }
    sendWs(userId, { type: 'chat:update', chat: formatChatForUser(chat, userId) });
    res.json({ ok: true, scope: 'me' });
  });

  // --- Status / Stories (24h TTL) ---
  app.post('/api/status', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const type: StatusItem['type'] = ['text', 'image', 'video'].includes(req.body?.type)
      ? req.body.type
      : 'text';
    const text = sanitizeText(req.body?.text, 300);
    const mediaUrl = req.body?.mediaUrl ? sanitizeText(req.body.mediaUrl, 300) : undefined;
    const bgColor = /^#[0-9a-fA-F]{6}$/.test(String(req.body?.bgColor || ''))
      ? String(req.body.bgColor)
      : '#0B6E4F';

    if (type === 'text' && !text) {
      res.status(400).json({ error: 'Enter status text.' });
      return;
    }
    if ((type === 'image' || type === 'video') && (!mediaUrl || !isSafeMediaUrl(mediaUrl))) {
      res.status(400).json({ error: 'Upload a valid photo or video.' });
      return;
    }

    const now = Date.now();
    const status: StatusItem = {
      id: `sts_${crypto.randomUUID().slice(0, 10)}`,
      userId,
      type,
      text,
      mediaUrl,
      bgColor,
      viewedByUserIds: [userId],
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    };
    store.statuses.push(status);
    saveStore(store);

    for (const viewerId of activeSockets.keys()) {
      sendWs(viewerId, { type: 'status:new', status });
    }

    res.status(201).json({ status });
  });

  app.post('/api/status/:statusId/view', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const status = store.statuses.find((s) => s.id === req.params.statusId);
    if (!status) {
      res.status(404).json({ error: 'Status not found.' });
      return;
    }
    if (!status.viewedByUserIds.includes(userId)) {
      status.viewedByUserIds.push(userId);
      saveStore(store);
      sendWs(status.userId, { type: 'status:view', statusId: status.id, viewerId: userId });
    }
    res.json({ status });
  });

  app.delete('/api/status/:statusId', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const idx = store.statuses.findIndex((s) => s.id === req.params.statusId && s.userId === userId);
    if (idx === -1) {
      res.status(404).json({ error: 'Status not found.' });
      return;
    }
    const [removed] = store.statuses.splice(idx, 1);
    saveStore(store);
    for (const viewerId of activeSockets.keys()) {
      sendWs(viewerId, { type: 'status:delete', statusId: removed.id });
    }
    res.json({ ok: true });
  });

  // --- Calls History ---
  app.post('/api/calls', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const calleeId = sanitizeText(req.body?.calleeId, 80);
    const chatId = sanitizeText(req.body?.chatId, 80);
    const type: 'voice' | 'video' = req.body?.type === 'video' ? 'video' : 'voice';
    const status: CallRecord['status'] = ['completed', 'missed', 'declined'].includes(req.body?.status)
      ? req.body.status
      : 'completed';
    const durationSec = Math.max(0, Math.min(Number(req.body?.durationSec) || 0, 12 * 3600));

    const record: CallRecord = {
      id: `call_${crypto.randomUUID().slice(0, 10)}`,
      callerId: userId,
      calleeId,
      chatId,
      type,
      status,
      durationSec,
      startedAt: new Date(Date.now() - durationSec * 1000).toISOString(),
      endedAt: new Date().toISOString(),
    };
    store.calls.push(record);
    saveStore(store);
    sendWs(userId, { type: 'call:logged', call: record });
    if (calleeId && calleeId !== userId) {
      sendWs(calleeId, { type: 'call:logged', call: record });
    }
    res.status(201).json({ call: record });
  });

  // --- Chat Backup ---
  app.post('/api/backups/snapshot', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const me = store.users.find((u) => u.id === userId)!;
    const myChats = store.chats.filter((c) => c.memberIds.includes(userId));
    const myChatIds = new Set(myChats.map((c) => c.id));
    const myMessages = store.messages.filter(
      (m) => myChatIds.has(m.chatId) && !m.deletedForUserIds.includes(userId)
    );

    const payload = { chats: myChats, messages: myMessages, settings: me.settings };
    const sizeBytes = Buffer.byteLength(JSON.stringify(payload), 'utf-8');
    const now = new Date().toISOString();

    const snapshot: BackupSnapshot = {
      id: `bkp_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      createdAt: now,
      chatCount: myChats.length,
      messageCount: myMessages.length,
      sizeBytes,
      payload,
    };
    store.backups.push(snapshot);
    me.settings.lastBackupAt = now;
    saveStore(store);

    res.status(201).json({
      backup: {
        id: snapshot.id,
        createdAt: snapshot.createdAt,
        chatCount: snapshot.chatCount,
        messageCount: snapshot.messageCount,
        sizeBytes: snapshot.sizeBytes,
      },
      lastBackupAt: now,
    });
  });

  app.get('/api/backups/export', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const me = store.users.find((u) => u.id === userId)!;
    const myChats = store.chats.filter((c) => c.memberIds.includes(userId));
    const myChatIds = new Set(myChats.map((c) => c.id));
    const myMessages = store.messages.filter(
      (m) => myChatIds.has(m.chatId) && !m.deletedForUserIds.includes(userId)
    );

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="whatsapp-indian-backup.json"');
    res.send(
      JSON.stringify(
        {
          app: 'WhatsApp 0.2 Indian',
          exportedAt: new Date().toISOString(),
          profile: { name: me.name, phone: me.phone, about: me.about },
          settings: me.settings,
          chats: myChats,
          messages: myMessages,
        },
        null,
        2
      )
    );
  });

  app.post('/api/backups/restore', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const snapshotId = req.body?.snapshotId ? String(req.body.snapshotId) : null;
    let restoredMessages = 0;

    if (snapshotId) {
      const snap = store.backups.find((b) => b.id === snapshotId && b.userId === userId);
      if (!snap) {
        res.status(404).json({ error: 'Backup snapshot not found.' });
        return;
      }
      for (const m of snap.payload.messages) {
        if (!store.messages.some((existing) => existing.id === m.id)) {
          store.messages.push(m);
          restoredMessages++;
        } else {
          const existing = store.messages.find((ex) => ex.id === m.id)!;
          if (existing.deletedForUserIds.includes(userId)) {
            existing.deletedForUserIds = existing.deletedForUserIds.filter((id) => id !== userId);
            restoredMessages++;
          }
        }
      }
    } else if (Array.isArray(req.body?.messages)) {
      const myChatIds = new Set(
        store.chats.filter((c) => c.memberIds.includes(userId)).map((c) => c.id)
      );
      for (const raw of req.body.messages.slice(0, 500)) {
        if (
          raw &&
          typeof raw.id === 'string' &&
          typeof raw.chatId === 'string' &&
          myChatIds.has(raw.chatId)
        ) {
          const existing = store.messages.find((ex) => ex.id === raw.id);
          if (existing && existing.deletedForUserIds.includes(userId)) {
            existing.deletedForUserIds = existing.deletedForUserIds.filter((id) => id !== userId);
            restoredMessages++;
          }
        }
      }
    } else {
      res.status(400).json({ error: 'Invalid backup payload.' });
      return;
    }

    saveStore(store);
    res.json({ ok: true, restoredMessages });
  });

  // --- Static / Vite Setup ---
  const httpServer = http.createServer(app);

  // Real-time WebSocket server (messages, presence, typing, WebRTC call signaling)
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    let authedUserId: string | null = null;

    ws.on('message', (rawData) => {
      let data: Record<string, any>;
      try {
        data = JSON.parse(String(rawData));
      } catch {
        return;
      }

      if (data.type === 'auth') {
        const token = String(data.token || '');
        const session = sessionStore.get(token);
        if (!session) {
          ws.send(JSON.stringify({ type: 'auth:error', error: 'Invalid session' }));
          ws.close();
          return;
        }
        authedUserId = session.userId;
        if (!activeSockets.has(authedUserId)) {
          activeSockets.set(authedUserId, new Set());
        }
        activeSockets.get(authedUserId)!.add(ws);
        ws.send(JSON.stringify({ type: 'auth:ok', userId: authedUserId }));
        broadcastPresence(authedUserId);
        return;
      }

      if (!authedUserId) return;

      if (data.type === 'typing:start' || data.type === 'typing:stop') {
        const chat = store.chats.find(
          (c) => c.id === data.chatId && c.memberIds.includes(authedUserId!)
        );
        if (!chat) return;
        for (const mId of chat.memberIds) {
          if (mId === authedUserId) continue;
          sendWs(mId, {
            type: data.type,
            chatId: chat.id,
            userId: authedUserId,
          });
        }
        return;
      }

      // Real-time Call Signaling (Voice / Video + WebRTC relay)
      if (data.type === 'call:invite') {
        const calleeId = String(data.calleeId || '');
        const chatId = String(data.chatId || '');
        const callType: 'voice' | 'video' = data.callType === 'video' ? 'video' : 'voice';
        const caller = store.users.find((u) => u.id === authedUserId);
        const callee = store.users.find((u) => u.id === calleeId);
        if (!caller || !callee) return;
        if (callee.blockedUserIds.includes(authedUserId) || caller.blockedUserIds.includes(calleeId)) {
          ws.send(JSON.stringify({ type: 'call:unavailable', callId: data.callId, reason: 'Blocked' }));
          return;
        }

        const callId = `call_${crypto.randomUUID().slice(0, 10)}`;
        activeCalls.set(callId, {
          id: callId,
          callerId: authedUserId,
          calleeId,
          chatId,
          type: callType,
          startedAt: Date.now(),
          answeredAt: null,
        });

        ws.send(JSON.stringify({ type: 'call:created', callId, calleeId, chatId, callType }));
        sendWs(calleeId, {
          type: 'call:incoming',
          callId,
          chatId,
          callType,
          caller: toPublicUser(caller, calleeId),
        });
        return;
      }

      if (data.type === 'call:accept') {
        const call = activeCalls.get(String(data.callId || ''));
        if (!call || call.calleeId !== authedUserId) return;
        call.answeredAt = Date.now();
        sendWs(call.callerId, { type: 'call:accepted', callId: call.id });
        sendWs(call.calleeId, { type: 'call:accepted', callId: call.id });
        return;
      }

      if (data.type === 'call:reject') {
        const call = activeCalls.get(String(data.callId || ''));
        if (!call) return;
        activeCalls.delete(call.id);
        const record: CallRecord = {
          id: call.id,
          callerId: call.callerId,
          calleeId: call.calleeId,
          chatId: call.chatId,
          type: call.type,
          status: 'declined',
          durationSec: 0,
          startedAt: new Date(call.startedAt).toISOString(),
          endedAt: new Date().toISOString(),
        };
        store.calls.push(record);
        saveStore(store);
        sendWs(call.callerId, { type: 'call:rejected', callId: call.id, record });
        sendWs(call.calleeId, { type: 'call:rejected', callId: call.id, record });
        return;
      }

      if (data.type === 'call:end') {
        const call = activeCalls.get(String(data.callId || ''));
        if (!call) return;
        activeCalls.delete(call.id);
        const durationSec = call.answeredAt ? Math.max(1, Math.round((Date.now() - call.answeredAt) / 1000)) : 0;
        const record: CallRecord = {
          id: call.id,
          callerId: call.callerId,
          calleeId: call.calleeId,
          chatId: call.chatId,
          type: call.type,
          status: call.answeredAt ? 'completed' : 'missed',
          durationSec,
          startedAt: new Date(call.startedAt).toISOString(),
          endedAt: new Date().toISOString(),
        };
        store.calls.push(record);
        saveStore(store);
        sendWs(call.callerId, { type: 'call:ended', callId: call.id, record });
        sendWs(call.calleeId, { type: 'call:ended', callId: call.id, record });
        return;
      }

      if (data.type === 'call:offer' || data.type === 'call:answer' || data.type === 'call:ice') {
        const call = activeCalls.get(String(data.callId || ''));
        if (!call) return;
        const peerId = call.callerId === authedUserId ? call.calleeId : call.callerId;
        sendWs(peerId, {
          type: data.type,
          callId: call.id,
          sdp: data.sdp,
          candidate: data.candidate,
        });
      }
    });

    ws.on('close', () => {
      if (!authedUserId) return;
      const set = activeSockets.get(authedUserId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          activeSockets.delete(authedUserId);
          const user = store.users.find((u) => u.id === authedUserId);
          if (user) {
            user.lastSeen = new Date().toISOString();
            saveStore(store);
          }
          broadcastPresence(authedUserId);
        }
      }
    });
  });

  if (!isProd) {
    import('vite').then(async ({ createServer }) => {
      const vite = await createServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`WhatsApp 0.2 Indian dev server running on http://localhost:${PORT}`);
      });
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`WhatsApp 0.2 Indian server running on http://localhost:${PORT}`);
    });
  }
}

startServer();
