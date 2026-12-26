export type VisibilityOption = 'everyone' | 'contacts' | 'nobody';
export type NotificationTone = 'chime' | 'sitar' | 'pulse' | 'silent';
export type ThemeMode = 'light' | 'dark';
export type MainTab = 'chats' | 'status' | 'calls' | 'settings';
export type MessageType = 'text' | 'image' | 'video' | 'document' | 'voice' | 'system';

export interface PrivacySettings {
  lastSeen: VisibilityOption;
  profilePhoto: VisibilityOption;
  about: VisibilityOption;
  readReceipts: boolean;
}

export interface NotificationSettings {
  messages: boolean;
  groups: boolean;
  calls: boolean;
  showPreview: boolean;
  tone: NotificationTone;
}

export interface UserSettings {
  privacy: PrivacySettings;
  notifications: NotificationSettings;
  theme: ThemeMode;
  language: 'en' | 'hi';
  lastBackupAt: string | null;
}

export interface UserProfile {
  id: string;
  phone: string;
  name: string;
  about: string;
  avatarUrl: string;
  isOnline: boolean;
  lastSeen: string;
  blockedUserIds: string[];
  settings: UserSettings;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  phone: string;
  name: string;
  about: string;
  avatarUrl: string;
  isOnline: boolean;
  lastSeen: string | null;
}

export interface GroupSettings {
  onlyAdminsCanSend: boolean;
  onlyAdminsCanEditInfo: boolean;
}

export interface Chat {
  id: string;
  type: 'personal' | 'group';
  name: string;
  description: string;
  avatarUrl: string;
  memberIds: string[];
  adminIds: string[];
  groupSettings: GroupSettings;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastMessage?: Message | null;
  unreadCount?: number;
}

export interface Attachment {
  url: string;
  name: string;
  mimeType: string;
  size: number;
  durationSec?: number;
}

export interface Message {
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

export interface StatusItem {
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

export interface CallRecord {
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

export interface ReportRecord {
  id: string;
  reporterId: string;
  targetUserId: string;
  messageId?: string;
  reason: string;
  details: string;
  createdAt: string;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  chatCount: number;
  messageCount: number;
  sizeBytes: number;
}

export interface ActiveCallSession {
  callId: string;
  chatId: string;
  peerId: string;
  peerName: string;
  peerAvatar: string;
  type: 'voice' | 'video';
  direction: 'incoming' | 'outgoing';
  state: 'ringing' | 'connecting' | 'connected' | 'ended';
  startedAt: number | null;
  muted: boolean;
  cameraOff: boolean;
  speakerOn: boolean;
}
