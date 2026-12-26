import React, { useMemo, useState } from 'react';
import {
  Ban,
  Flag,
  LogOut,
  Phone,
  Shield,
  UserMinus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import type { Chat, PublicUser, UserProfile } from '../types';
import { formatLastSeen, formatPhoneDisplay } from '../utils/api';
import { Avatar } from './Avatar';

interface InfoDrawerProps {
  me: UserProfile;
  chat: Chat;
  contacts: PublicUser[];
  onClose: () => void;
  onStartCall: (type: 'voice' | 'video', peer: PublicUser) => void;
  onToggleBlock: (targetId: string, currentlyBlocked: boolean) => void;
  onOpenReport: (targetUserId: string) => void;
  onUpdateGroup: (chatId: string, payload: { name?: string; description?: string; groupSettings?: Partial<Chat['groupSettings']> }) => Promise<void>;
  onAddMember: (chatId: string, memberId: string) => Promise<void>;
  onRemoveMember: (chatId: string, memberId: string) => Promise<void>;
  onToggleAdmin: (chatId: string, memberId: string, makeAdmin: boolean) => Promise<void>;
}

export const InfoDrawer: React.FC<InfoDrawerProps> = ({
  me,
  chat,
  contacts,
  onClose,
  onStartCall,
  onToggleBlock,
  onOpenReport,
  onUpdateGroup,
  onAddMember,
  onRemoveMember,
  onToggleAdmin,
}) => {
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(chat.name);
  const [descInput, setDescInput] = useState(chat.description);
  const [busy, setBusy] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [error, setError] = useState('');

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

  const isAdmin = chat.adminIds.includes(me.id);
  const canEditInfo = chat.type === 'group' && (!chat.groupSettings.onlyAdminsCanEditInfo || isAdmin);
  const isBlocked = peer ? me.blockedUserIds.includes(peer.id) : false;

  const nonMembers = contacts.filter((c) => !chat.memberIds.includes(c.id));

  const saveGroupInfo = async () => {
    setBusy(true);
    setError('');
    try {
      await onUpdateGroup(chat.id, { name: nameInput.trim(), description: descInput.trim() });
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update group.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="w-full sm:w-[340px] lg:w-[360px] h-full bg-white dark:bg-[#111B21] border-l border-slate-200 dark:border-slate-800 flex flex-col shrink-0 z-30">
      <header className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 shrink-0">
        <button
          onClick={onClose}
          className="min-h-[40px] min-w-[40px] -ml-1 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202C33]"
          aria-label="Close info"
        >
          <X className="h-5 w-5" />
        </button>
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          {chat.type === 'group' ? 'Group Info' : 'Contact Info'}
        </h3>
      </header>

      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-slate-100 dark:divide-slate-800">
        {/* Profile / Group Summary */}
        <div className="p-6 flex flex-col items-center text-center gap-3">
          <Avatar
            src={chat.avatarUrl}
            name={chat.name}
            size="xl"
            isGroup={chat.type === 'group'}
            isOnline={chat.type === 'personal' && !isBlocked && !!peer?.isOnline}
          />
          {!editing ? (
            <>
              <div>
                <h4 className="font-display text-xl font-bold text-slate-900 dark:text-white">{chat.name}</h4>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {chat.type === 'group'
                    ? `${chat.memberIds.length} members`
                    : peer
                      ? formatPhoneDisplay(peer.phone)
                      : ''}
                </p>
              </div>
              {chat.type === 'personal' && peer && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatLastSeen(peer.isOnline, peer.lastSeen)}
                </p>
              )}
              {chat.type === 'personal' && peer && (
                <div className="flex items-center gap-3 pt-2">
                  <button
                    onClick={() => onStartCall('voice', peer)}
                    className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-[#202C33] hover:bg-slate-200 dark:hover:bg-[#2A3942] text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center gap-2"
                  >
                    <Phone className="h-4 w-4 text-[#0B6E4F] dark:text-[#00A884]" />
                    Voice
                  </button>
                  <button
                    onClick={() => onStartCall('video', peer)}
                    className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-[#202C33] hover:bg-slate-200 dark:hover:bg-[#2A3942] text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center gap-2"
                  >
                    <Video className="h-4 w-4 text-[#0B6E4F] dark:text-[#00A884]" />
                    Video
                  </button>
                </div>
              )}
              {chat.type === 'group' && canEditInfo && (
                <button
                  onClick={() => {
                    setNameInput(chat.name);
                    setDescInput(chat.description);
                    setEditing(true);
                  }}
                  className="text-xs font-semibold text-[#0B6E4F] dark:text-[#00A884] hover:underline"
                >
                  Edit group info
                </button>
              )}
            </>
          ) : (
            <div className="w-full space-y-3 text-left pt-2">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Group Name</label>
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Description</label>
                <textarea
                  value={descInput}
                  onChange={(e) => setDescInput(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-sm outline-none resize-none"
                />
              </div>
              {error && <p className="text-xs text-rose-600">{error}</p>}
              <div className="flex items-center gap-2">
                <button
                  onClick={saveGroupInfo}
                  disabled={busy}
                  className="flex-1 py-2 rounded-lg bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold"
                >
                  Save
                </button>
                <button
                  onClick={() => setEditing(false)}
                  className="flex-1 py-2 rounded-lg bg-slate-100 dark:bg-[#202C33] text-slate-700 dark:text-slate-200 text-xs font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* About / Description */}
        <div className="p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {chat.type === 'group' ? 'Description' : 'About'}
          </p>
          <p className="text-sm text-slate-800 dark:text-slate-200">
            {chat.type === 'group'
              ? chat.description || 'No group description.'
              : peer?.about || 'No about text.'}
          </p>
        </div>

        {/* Group Admin Controls */}
        {chat.type === 'group' && isAdmin && (
          <div className="p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Shield className="h-4 w-4 text-[#0B6E4F] dark:text-[#00A884]" />
              <span>Admin & Group Settings</span>
            </div>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-sm text-slate-800 dark:text-slate-200">Only admins can send messages</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Broadcast mode for announcements</p>
              </div>
              <input
                type="checkbox"
                checked={chat.groupSettings.onlyAdminsCanSend}
                onChange={(e) =>
                  onUpdateGroup(chat.id, {
                    groupSettings: { onlyAdminsCanSend: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-[#0B6E4F]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-sm text-slate-800 dark:text-slate-200">Only admins can edit info</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Lock group name & description</p>
              </div>
              <input
                type="checkbox"
                checked={chat.groupSettings.onlyAdminsCanEditInfo}
                onChange={(e) =>
                  onUpdateGroup(chat.id, {
                    groupSettings: { onlyAdminsCanEditInfo: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-[#0B6E4F]"
              />
            </label>
          </div>
        )}

        {/* Group Members */}
        {chat.type === 'group' && (
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Members ({chat.memberIds.length})
              </p>
              {isAdmin && nonMembers.length > 0 && (
                <button
                  onClick={() => setShowAddMember((s) => !s)}
                  className="text-xs font-semibold text-[#0B6E4F] dark:text-[#00A884] flex items-center gap-1 hover:underline"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add member
                </button>
              )}
            </div>

            {showAddMember && (
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#202C33] space-y-1.5">
                {nonMembers.map((user) => (
                  <button
                    key={user.id}
                    onClick={async () => {
                      await onAddMember(chat.id, user.id);
                      setShowAddMember(false);
                    }}
                    className="w-full flex items-center gap-2.5 p-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-[#2A3942] text-left"
                  >
                    <Avatar src={user.avatarUrl} name={user.name} size="xs" />
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                      {user.name}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {chat.memberIds.map((mId) => {
                const isSelf = mId === me.id;
                const member = isSelf ? me : contactMap.get(mId);
                const memberIsAdmin = chat.adminIds.includes(mId);
                if (!member) return null;

                return (
                  <div key={mId} className="flex items-center justify-between gap-2 py-1">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={member.avatarUrl} name={member.name} size="sm" isOnline={!isSelf && !!member.isOnline} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {isSelf ? 'You' : member.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {memberIsAdmin ? 'Group admin' : 'Member'}
                        </p>
                      </div>
                    </div>
                    {isAdmin && !isSelf && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => onToggleAdmin(chat.id, mId, !memberIsAdmin)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#0B6E4F] hover:bg-slate-100 dark:hover:bg-[#202C33]"
                          title={memberIsAdmin ? 'Dismiss admin' : 'Make admin'}
                        >
                          <Shield className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => onRemoveMember(chat.id, mId)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#202C33]"
                          title="Remove from group"
                        >
                          <UserMinus className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Danger Actions */}
        <div className="p-5 space-y-2">
          {chat.type === 'personal' && peer && (
            <>
              <button
                onClick={() => onToggleBlock(peer.id, isBlocked)}
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                <Ban className="h-4 w-4" />
                <span>{isBlocked ? `Unblock ${peer.name}` : `Block ${peer.name}`}</span>
              </button>
              <button
                onClick={() => onOpenReport(peer.id)}
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                <Flag className="h-4 w-4" />
                <span>Report {peer.name}</span>
              </button>
            </>
          )}
          {chat.type === 'group' && (
            <button
              onClick={() => onRemoveMember(chat.id, me.id)}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
            >
              <LogOut className="h-4 w-4" />
              <span>Exit group</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
