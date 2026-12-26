import React, { useRef, useState } from 'react';
import {
  Bell,
  Camera,
  ChevronRight,
  DatabaseBackup,
  Download,
  Lock,
  LogOut,
  Moon,
  Sun,
  Upload,
  User,
  Volume2,
} from 'lucide-react';
import type {
  BackupSnapshot,
  NotificationTone,
  PublicUser,
  UserProfile,
  VisibilityOption,
} from '../types';
import {
  PRESET_AVATARS,
  formatFileSize,
  formatPhoneDisplay,
  formatTime,
  playNotificationTone,
  uploadFile,
} from '../utils/api';
import { Avatar } from './Avatar';

interface SettingsPaneProps {
  me: UserProfile;
  token: string;
  contacts: PublicUser[];
  backups: BackupSnapshot[];
  onUpdateProfile: (payload: { name?: string; about?: string; avatarUrl?: string }) => Promise<void>;
  onUpdateSettings: (patch: Record<string, any>) => Promise<void>;
  onUnblockUser: (targetId: string) => Promise<void>;
  onCreateSnapshot: () => Promise<void>;
  onDownloadBackup: () => Promise<void>;
  onRestoreSnapshot: (snapshotId: string) => Promise<number>;
  onRestoreFromFile: (file: File) => Promise<number>;
  onLogout: () => void;
}

type SettingsSection = 'profile' | 'privacy' | 'notifications' | 'appearance' | 'backup';

export const SettingsPane: React.FC<SettingsPaneProps> = ({
  me,
  token,
  contacts,
  backups,
  onUpdateProfile,
  onUpdateSettings,
  onUnblockUser,
  onCreateSnapshot,
  onDownloadBackup,
  onRestoreSnapshot,
  onRestoreFromFile,
  onLogout,
}) => {
  const [section, setSection] = useState<SettingsSection>('profile');
  const [nameInput, setNameInput] = useState(me.name);
  const [aboutInput, setAboutInput] = useState(me.about);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3000);
  };

  const blockedUsers = contacts.filter((c) => me.blockedUserIds.includes(c.id));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setSaving(true);
    try {
      await onUpdateProfile({ name: nameInput.trim(), about: aboutInput.trim() });
      flash('Profile updated.');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSaving(true);
    try {
      const uploaded = await uploadFile(file, file.name, token);
      await onUpdateProfile({ avatarUrl: uploaded.url });
      flash('Profile photo updated.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSaving(false);
    }
  };

  const navItems: { key: SettingsSection; label: string; desc: string; icon: React.ReactNode }[] = [
    { key: 'profile', label: 'Profile', desc: 'Photo, name & about', icon: <User className="h-4 w-4" /> },
    { key: 'privacy', label: 'Privacy', desc: 'Last seen, receipts & blocked', icon: <Lock className="h-4 w-4" /> },
    { key: 'notifications', label: 'Notifications', desc: 'Alerts & message tones', icon: <Bell className="h-4 w-4" /> },
    { key: 'appearance', label: 'Theme & Language', desc: 'Dark mode, light mode, हिन्दी', icon: me.settings.theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" /> },
    { key: 'backup', label: 'Chat Backup', desc: 'Snapshots & JSON export', icon: <DatabaseBackup className="h-4 w-4" /> },
  ];

  const visibilitySelect = (
    label: string,
    description: string,
    value: VisibilityOption,
    onChange: (val: VisibilityOption) => void
  ) => (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900 dark:text-white">{label}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as VisibilityOption)}
        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-xs font-medium text-slate-800 dark:text-slate-100 outline-none shrink-0"
      >
        <option value="everyone">Everyone</option>
        <option value="contacts">My contacts</option>
        <option value="nobody">Nobody</option>
      </select>
    </div>
  );

  return (
    <div className="h-full w-full flex flex-col lg:flex-row bg-white dark:bg-[#111B21]">
      {/* Settings Sidebar */}
      <div className="w-full lg:w-[340px] lg:border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0">
        <div className="px-4 pt-4 pb-3">
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Settings
          </h2>
        </div>

        {/* Profile quick card */}
        <div className="px-4 pb-4 flex items-center gap-3.5 border-b border-slate-100 dark:border-slate-800">
          <Avatar src={me.avatarUrl} name={me.name || 'You'} size="lg" />
          <div className="min-w-0">
            <p className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
              {me.name}
            </p>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {formatPhoneDisplay(me.phone)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{me.about}</p>
          </div>
        </div>

        <nav className="p-2 space-y-0.5 overflow-x-auto lg:overflow-x-visible flex lg:flex-col gap-1 lg:gap-0">
          {navItems.map((item) => {
            const active = section === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setSection(item.key)}
                className={`px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors shrink-0 lg:w-full ${
                  active
                    ? 'bg-[#EAF3EF] dark:bg-[#202C33] text-[#0B6E4F] dark:text-[#00A884]'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#202C33]/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="shrink-0">{item.icon}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold whitespace-nowrap">{item.label}</p>
                    <p className="hidden lg:block text-xs text-slate-500 dark:text-slate-400 truncate">
                      {item.desc}
                    </p>
                  </div>
                </div>
                <ChevronRight className="hidden lg:block h-4 w-4 opacity-50 shrink-0" />
              </button>
            );
          })}
          <button
            onClick={onLogout}
            className="px-3 py-2.5 rounded-xl flex items-center gap-3 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors shrink-0 lg:w-full lg:mt-4"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className="text-sm font-semibold whitespace-nowrap">Log out</span>
          </button>
        </nav>
      </div>

      {/* Settings Detail Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-5 sm:p-8 lg:p-10 bg-slate-50/70 dark:bg-[#0B141A]">
        <div className="max-w-xl space-y-6">
          {feedback && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-800 dark:text-emerald-300">
              {feedback}
            </div>
          )}

          {section === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-6">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Profile</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Visible to contacts based on your privacy settings.
                </p>
              </div>

              <div className="flex items-center gap-5">
                <div className="relative">
                  <Avatar src={me.avatarUrl} name={me.name || 'You'} size="xl" />
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    className="absolute bottom-0 right-0 h-9 w-9 rounded-full bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] flex items-center justify-center shadow"
                    aria-label="Change profile photo"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleAvatarFile}
                    className="hidden"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Quick portraits</p>
                  <div className="flex items-center gap-2">
                    {PRESET_AVATARS.map((p) => (
                      <button
                        key={p.url}
                        type="button"
                        onClick={() => onUpdateProfile({ avatarUrl: p.url }).then(() => flash('Photo updated.'))}
                        className={`rounded-full p-0.5 ${
                          me.avatarUrl === p.url ? 'ring-2 ring-[#0B6E4F] dark:ring-[#00A884]' : ''
                        }`}
                      >
                        <Avatar src={p.url} name={p.label} size="sm" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Display Name
                  </label>
                  <input
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={60}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B21] text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0B6E4F]/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    About
                  </label>
                  <input
                    value={aboutInput}
                    onChange={(e) => setAboutInput(e.target.value)}
                    maxLength={160}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B21] text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0B6E4F]/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Registered Mobile Number
                  </label>
                  <p className="text-sm font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                    {formatPhoneDisplay(me.phone)}
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-6 rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          )}

          {section === 'privacy' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Privacy Settings</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Control who sees your online presence, profile photo, and read receipts.
                </p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {visibilitySelect(
                  'Last seen & online',
                  'Who can see when you are active',
                  me.settings.privacy.lastSeen,
                  (val) => onUpdateSettings({ privacy: { lastSeen: val } }).then(() => flash('Privacy updated.'))
                )}
                {visibilitySelect(
                  'Profile photo',
                  'Who can view your portrait',
                  me.settings.privacy.profilePhoto,
                  (val) => onUpdateSettings({ privacy: { profilePhoto: val } }).then(() => flash('Privacy updated.'))
                )}
                {visibilitySelect(
                  'About',
                  'Who can read your about status',
                  me.settings.privacy.about,
                  (val) => onUpdateSettings({ privacy: { about: val } }).then(() => flash('Privacy updated.'))
                )}
                <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">Read receipts</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Show blue double ticks when messages are read
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={me.settings.privacy.readReceipts}
                    onChange={(e) =>
                      onUpdateSettings({ privacy: { readReceipts: e.target.checked } }).then(() =>
                        flash('Read receipts updated.')
                      )
                    }
                    className="h-4 w-4 accent-[#0B6E4F]"
                  />
                </label>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Blocked Contacts ({blockedUsers.length})
                </h4>
                {blockedUsers.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    You have not blocked anyone.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {blockedUsers.map((user) => (
                      <div
                        key={user.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar src={user.avatarUrl} name={user.name} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{user.name}</p>
                            <p className="text-xs font-mono text-slate-500 tabular-nums">{formatPhoneDisplay(user.phone)}</p>
                          </div>
                        </div>
                        <button
                          onClick={() => onUnblockUser(user.id).then(() => flash(`${user.name} unblocked.`))}
                          className="text-xs font-semibold text-[#0B6E4F] dark:text-[#00A884] hover:underline shrink-0"
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'notifications' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Notifications</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Manage sound alerts and previews for incoming messages and calls.
                </p>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {[
                  { key: 'messages', label: 'Message notifications', desc: 'Play sound for personal chats' },
                  { key: 'groups', label: 'Group notifications', desc: 'Alerts for group chat messages' },
                  { key: 'calls', label: 'Incoming call ring', desc: 'Alert on voice & video calls' },
                  { key: 'showPreview', label: 'Show message preview', desc: 'Display snippet text in banners' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center justify-between gap-4 py-3 cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{item.label}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={me.settings.notifications[item.key as 'messages' | 'groups' | 'calls' | 'showPreview']}
                      onChange={(e) =>
                        onUpdateSettings({ notifications: { [item.key]: e.target.checked } }).then(() =>
                          flash('Notification preference saved.')
                        )
                      }
                      className="h-4 w-4 accent-[#0B6E4F]"
                    />
                  </label>
                ))}
                <div className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">Notification tone</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Preview and select alert sound</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={me.settings.notifications.tone}
                      onChange={(e) => {
                        const tone = e.target.value as NotificationTone;
                        playNotificationTone(tone);
                        onUpdateSettings({ notifications: { tone } });
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-xs font-medium text-slate-800 dark:text-slate-100 outline-none"
                    >
                      <option value="chime">Chime</option>
                      <option value="sitar">Sitar Drop</option>
                      <option value="pulse">Pulse</option>
                      <option value="silent">Silent</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => playNotificationTone(me.settings.notifications.tone)}
                      className="p-2 rounded-lg bg-slate-200 dark:bg-[#202C33] text-slate-700 dark:text-slate-200"
                      title="Test tone"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'appearance' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Theme & Language
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Switch between crisp Light Mode and comfortable Dark Mode.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    { key: 'light', label: 'Light Mode', icon: <Sun className="h-5 w-5" /> },
                    { key: 'dark', label: 'Dark Mode', icon: <Moon className="h-5 w-5" /> },
                  ] as const
                ).map((mode) => {
                  const active = me.settings.theme === mode.key;
                  return (
                    <button
                      key={mode.key}
                      onClick={() => onUpdateSettings({ theme: mode.key })}
                      className={`p-4 rounded-xl border text-left transition-all flex items-center gap-3 ${
                        active
                          ? 'border-[#0B6E4F] dark:border-[#00A884] bg-[#EAF3EF] dark:bg-[#202C33] text-[#0B6E4F] dark:text-[#00A884]'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B21] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {mode.icon}
                      <span className="text-sm font-semibold">{mode.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <p className="text-sm font-medium text-slate-900 dark:text-white">App Language Labels</p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onUpdateSettings({ language: 'en' }).then(() => flash('Language set to English.'))}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold border ${
                      me.settings.language === 'en'
                        ? 'border-[#0B6E4F] dark:border-[#00A884] bg-[#EAF3EF] dark:bg-[#202C33] text-[#0B6E4F] dark:text-[#00A884]'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    English
                  </button>
                  <button
                    onClick={() => onUpdateSettings({ language: 'hi' }).then(() => flash('भाषा हिन्दी सेट हुई।'))}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold border ${
                      me.settings.language === 'hi'
                        ? 'border-[#0B6E4F] dark:border-[#00A884] bg-[#EAF3EF] dark:bg-[#202C33] text-[#0B6E4F] dark:text-[#00A884]'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    हिन्दी (Hindi)
                  </button>
                </div>
              </div>
            </div>
          )}

          {section === 'backup' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Chat Backup</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Create snapshots on the server or export your chats as a JSON backup file.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Last backup</p>
                  <p className="text-sm font-mono font-medium text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {me.settings.lastBackupAt
                      ? `${new Date(me.settings.lastBackupAt).toLocaleDateString('en-IN')} at ${formatTime(me.settings.lastBackupAt)}`
                      : 'No backup created yet'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => onCreateSnapshot().then(() => flash('Server backup snapshot created.'))}
                    className="min-h-[42px] px-4 rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold flex items-center gap-2"
                  >
                    <DatabaseBackup className="h-4 w-4" />
                    Back Up Now
                  </button>
                  <button
                    onClick={onDownloadBackup}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#202C33] text-xs font-semibold flex items-center gap-2"
                  >
                    <Download className="h-4 w-4" />
                    Export JSON
                  </button>
                  <button
                    onClick={() => restoreInputRef.current?.click()}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#202C33] text-xs font-semibold flex items-center gap-2"
                  >
                    <Upload className="h-4 w-4" />
                    Restore File
                  </button>
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const count = await onRestoreFromFile(file);
                        flash(`Restored ${count} message(s) from file.`);
                      } catch (err) {
                        flash(err instanceof Error ? err.message : 'Restore failed.');
                      }
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Saved Snapshots ({backups.length})
                </h4>
                {backups.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">No server snapshots saved yet.</p>
                ) : (
                  <div className="space-y-2">
                    {backups.map((snap) => (
                      <div
                        key={snap.id}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-mono font-medium text-slate-900 dark:text-white tabular-nums">
                            {new Date(snap.createdAt).toLocaleString('en-IN')}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                            {snap.chatCount} chats · {snap.messageCount} messages · {formatFileSize(snap.sizeBytes)}
                          </p>
                        </div>
                        <button
                          onClick={async () => {
                            const count = await onRestoreSnapshot(snap.id);
                            flash(`Restored ${count} hidden message(s).`);
                          }}
                          className="text-xs font-semibold text-[#0B6E4F] dark:text-[#00A884] hover:underline shrink-0"
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
