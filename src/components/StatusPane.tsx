import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Image as ImageIcon,
  Plus,
  Send,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { PublicUser, StatusItem, UserProfile } from '../types';
import { STATUS_BG_COLORS, formatTime, safeUrl, uploadFile } from '../utils/api';
import { Avatar } from './Avatar';

interface StatusPaneProps {
  me: UserProfile;
  token: string;
  contacts: PublicUser[];
  statuses: StatusItem[];
  onCreateStatus: (payload: {
    type: 'text' | 'image' | 'video';
    text: string;
    mediaUrl?: string;
    bgColor: string;
  }) => Promise<void>;
  onMarkViewed: (statusId: string) => void;
  onDeleteStatus: (statusId: string) => Promise<void>;
  onReplyToStatus: (targetUserId: string, caption: string, replyText: string) => Promise<void>;
  hiMode?: boolean;
}

export const StatusPane: React.FC<StatusPaneProps> = ({
  me,
  token,
  contacts,
  statuses,
  onCreateStatus,
  onMarkViewed,
  onDeleteStatus,
  onReplyToStatus,
  hiMode = false,
}) => {
  const [viewerGroup, setViewerGroup] = useState<{ userId: string; items: StatusItem[]; idx: number } | null>(null);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [showViewers, setShowViewers] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<'text' | 'media'>('text');
  const [statusText, setStatusText] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_BG_COLORS[0]);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const userMap = useMemo(() => {
    const map = new Map<string, { id: string; name: string; avatarUrl: string }>();
    map.set(me.id, { id: me.id, name: me.name || 'You', avatarUrl: me.avatarUrl });
    contacts.forEach((c) => map.set(c.id, { id: c.id, name: c.name, avatarUrl: c.avatarUrl }));
    return map;
  }, [me, contacts]);

  const myStatuses = useMemo(
    () => statuses.filter((s) => s.userId === me.id),
    [statuses, me.id]
  );

  const contactGroups = useMemo(() => {
    const map = new Map<string, StatusItem[]>();
    statuses
      .filter((s) => s.userId !== me.id)
      .forEach((s) => {
        if (!map.has(s.userId)) map.set(s.userId, []);
        map.get(s.userId)!.push(s);
      });
    return Array.from(map.entries()).map(([userId, items]) => ({
      userId,
      user: userMap.get(userId),
      items: items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
      hasUnviewed: items.some((i) => !i.viewedByUserIds.includes(me.id)),
    }));
  }, [statuses, me.id, userMap]);

  const currentStory = viewerGroup ? viewerGroup.items[viewerGroup.idx] : null;

  useEffect(() => {
    if (!currentStory) return;
    if (!currentStory.viewedByUserIds.includes(me.id)) {
      onMarkViewed(currentStory.id);
    }
    setProgress(0);
    setShowViewers(false);
  }, [currentStory?.id]);

  useEffect(() => {
    if (!viewerGroup || paused || showViewers) return;
    const duration = currentStory?.type === 'video' ? 9000 : 5500;
    const stepMs = 100;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / duration) * 100;
        if (next >= 100) {
          setViewerGroup((cur) => {
            if (!cur) return null;
            if (cur.idx + 1 < cur.items.length) {
              return { ...cur, idx: cur.idx + 1 };
            }
            return null;
          });
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [viewerGroup?.userId, viewerGroup?.idx, paused, showViewers, currentStory?.type]);

  const handleMediaPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await uploadFile(file, file.name, token);
      setMediaUrl(uploaded.url);
      setMediaType(uploaded.mimeType.startsWith('video/') ? 'video' : 'image');
      setCreateMode('media');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handlePostStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (createMode === 'text' && !statusText.trim()) {
      setError('Write something for your status.');
      return;
    }
    if (createMode === 'media' && !mediaUrl) {
      setError('Choose a photo or video first.');
      return;
    }
    setPosting(true);
    try {
      await onCreateStatus({
        type: createMode === 'media' ? mediaType : 'text',
        text: statusText.trim(),
        mediaUrl: createMode === 'media' ? mediaUrl : undefined,
        bgColor,
      });
      setShowCreateModal(false);
      setStatusText('');
      setMediaUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post status.');
    } finally {
      setPosting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStory || !replyText.trim()) return;
    await onReplyToStatus(currentStory.userId, currentStory.text || 'Status', replyText.trim());
    setReplyText('');
    setViewerGroup(null);
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#111B21]">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 flex items-center justify-between shrink-0">
        <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {hiMode ? 'स्टेटस' : 'Status'}
        </h2>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setCreateMode('text');
              setShowCreateModal(true);
            }}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202C33]"
            title="New text status"
            aria-label="New text status"
          >
            <Type className="h-5 w-5" />
          </button>
          <button
            onClick={() => {
              setCreateMode('media');
              setShowCreateModal(true);
            }}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202C33]"
            title="New photo or video status"
            aria-label="New photo or video status"
          >
            <ImageIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {/* My Status Row */}
        <div className="px-4 py-2">
          <button
            onClick={() => {
              if (myStatuses.length > 0) {
                setViewerGroup({ userId: me.id, items: myStatuses, idx: 0 });
              } else {
                setCreateMode('text');
                setShowCreateModal(true);
              }
            }}
            className="w-full py-2.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/60 rounded-xl px-2 -mx-2 transition-colors"
          >
            <div className="relative">
              <div
                className={`p-0.5 rounded-full ${
                  myStatuses.length > 0 ? 'ring-2 ring-[#0B6E4F] dark:ring-[#00A884]' : ''
                }`}
              >
                <Avatar src={me.avatarUrl} name={me.name || 'You'} size="md" />
              </div>
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  setCreateMode('text');
                  setShowCreateModal(true);
                }}
                className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] flex items-center justify-center ring-2 ring-white dark:ring-[#111B21]"
              >
                <Plus className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">My Status</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {myStatuses.length > 0
                  ? `${myStatuses.length} update${myStatuses.length > 1 ? 's' : ''} · ${formatTime(myStatuses[0].createdAt)}`
                  : 'Tap to add a status update (disappears in 24h)'}
              </p>
            </div>
          </button>
        </div>

        {/* Recent Updates */}
        <div className="px-4 pt-3 pb-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            {hiMode ? 'हाल के अपडेट' : 'Recent updates'}
          </p>
          {contactGroups.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No recent stories from contacts.</p>
          ) : (
            <div className="space-y-1">
              {contactGroups.map((group) => (
                <button
                  key={group.userId}
                  onClick={() => setViewerGroup({ userId: group.userId, items: group.items, idx: 0 })}
                  className="w-full py-2.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/60 rounded-xl px-2 -mx-2 transition-colors"
                >
                  <div
                    className={`p-0.5 rounded-full ${
                      group.hasUnviewed
                        ? 'ring-2 ring-[#0B6E4F] dark:ring-[#00A884]'
                        : 'ring-2 ring-slate-300 dark:ring-slate-600'
                    }`}
                  >
                    <Avatar
                      src={group.user?.avatarUrl}
                      name={group.user?.name || 'Contact'}
                      size="md"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {group.user?.name || 'Contact'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {formatTime(group.items[group.items.length - 1].createdAt)}
                      {group.items.length > 1 ? ` · ${group.items.length} stories` : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Visual Story Grid Preview */}
        {statuses.some((s) => s.type === 'image' && s.mediaUrl) && (
          <div className="px-4 pt-4 pb-6">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
              Featured stories
            </p>
            <div className="grid grid-cols-2 gap-3">
              {statuses
                .filter((s) => s.type === 'image' && s.mediaUrl)
                .slice(0, 4)
                .map((item) => {
                  const owner = userMap.get(item.userId);
                  return (
                    <button
                      key={item.id}
                      onClick={() =>
                        setViewerGroup({ userId: item.userId, items: [item], idx: 0 })
                      }
                      className="relative aspect-[3/4] rounded-xl overflow-hidden bg-slate-900 group text-left"
                    >
                      <img
                        src={safeUrl(item.mediaUrl)}
                        alt={item.text || 'Status photo'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      <div className="absolute bottom-2.5 left-2.5 right-2.5">
                        <p className="text-xs font-semibold text-white truncate">
                          {owner?.name || 'Contact'}
                        </p>
                        {item.text && (
                          <p className="text-[11px] text-white/80 line-clamp-2 mt-0.5">{item.text}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Create Status Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handlePostStatus}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden animate-sheet-up"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Add Status Update
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-[#2A3942]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111B21] rounded-lg">
                <button
                  type="button"
                  onClick={() => setCreateMode('text')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md ${
                    createMode === 'text'
                      ? 'bg-white dark:bg-[#233138] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Text Status
                </button>
                <button
                  type="button"
                  onClick={() => setCreateMode('media')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md ${
                    createMode === 'media'
                      ? 'bg-white dark:bg-[#233138] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Photo / Video
                </button>
              </div>

              {createMode === 'text' ? (
                <>
                  <div
                    className="h-56 rounded-xl flex items-center justify-center p-6 text-center transition-colors"
                    style={{ backgroundColor: bgColor }}
                  >
                    <textarea
                      value={statusText}
                      onChange={(e) => setStatusText(e.target.value)}
                      maxLength={220}
                      placeholder="Type a status update..."
                      className="w-full bg-transparent text-white placeholder:text-white/60 text-xl font-display font-semibold text-center outline-none resize-none"
                      rows={4}
                      autoFocus
                    />
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    {STATUS_BG_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setBgColor(color)}
                        className={`h-7 w-7 rounded-full transition-transform ${
                          bgColor === color ? 'ring-2 ring-offset-2 ring-slate-500 scale-110' : ''
                        }`}
                        style={{ backgroundColor: color }}
                        aria-label={`Select color ${color}`}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  {mediaUrl ? (
                    <div className="rounded-xl overflow-hidden bg-black relative">
                      {mediaType === 'video' ? (
                        <video src={safeUrl(mediaUrl)} controls className="w-full max-h-60 object-contain" />
                      ) : (
                        <img src={safeUrl(mediaUrl)} alt="Status preview" className="w-full max-h-60 object-cover" />
                      )}
                      <button
                        type="button"
                        onClick={() => setMediaUrl('')}
                        className="absolute top-2 right-2 h-8 w-8 rounded-full bg-black/60 text-white flex items-center justify-center"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="w-full h-44 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 hover:border-[#0B6E4F] transition-colors"
                    >
                      <ImageIcon className="h-8 w-8" />
                      <span className="text-sm font-medium">
                        {uploading ? 'Uploading...' : 'Choose photo or video'}
                      </span>
                    </button>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                    onChange={handleMediaPick}
                    className="hidden"
                  />
                  <input
                    type="text"
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder="Add a caption..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#111B21] text-sm outline-none text-slate-900 dark:text-white"
                  />
                </div>
              )}

              {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

              <button
                type="submit"
                disabled={posting || uploading}
                className="w-full min-h-[44px] rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {posting ? 'Posting...' : 'Share Status'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      {viewerGroup && currentStory && (
        <div
          className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center"
          onMouseDown={() => setPaused(true)}
          onMouseUp={() => setPaused(false)}
        >
          {/* Progress bars */}
          <div className="absolute top-0 left-0 right-0 p-4 max-w-lg mx-auto z-20 space-y-3">
            <div className="flex items-center gap-1.5">
              {viewerGroup.items.map((item, idx) => (
                <div key={item.id} className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden">
                  <div
                    className="h-full bg-white transition-all duration-100"
                    style={{
                      width:
                        idx < viewerGroup.idx
                          ? '100%'
                          : idx === viewerGroup.idx
                            ? `${progress}%`
                            : '0%',
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Avatar
                  src={userMap.get(currentStory.userId)?.avatarUrl}
                  name={userMap.get(currentStory.userId)?.name || 'User'}
                  size="sm"
                />
                <div>
                  <p className="text-sm font-semibold text-white">
                    {currentStory.userId === me.id ? 'My Status' : userMap.get(currentStory.userId)?.name}
                  </p>
                  <p className="text-[11px] font-mono text-white/75 tabular-nums">
                    {formatTime(currentStory.createdAt)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {currentStory.userId === me.id && (
                  <button
                    onClick={async () => {
                      await onDeleteStatus(currentStory.id);
                      setViewerGroup(null);
                    }}
                    className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/15"
                    aria-label="Delete status"
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                )}
                <button
                  onClick={() => setViewerGroup(null)}
                  className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/15"
                  aria-label="Close status viewer"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>
            </div>
          </div>

          {/* Nav arrows */}
          {viewerGroup.idx > 0 && (
            <button
              onClick={() => setViewerGroup((cur) => (cur ? { ...cur, idx: cur.idx - 1 } : null))}
              className="absolute left-3 sm:left-8 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center z-20"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}
          {viewerGroup.idx + 1 < viewerGroup.items.length && (
            <button
              onClick={() => setViewerGroup((cur) => (cur ? { ...cur, idx: cur.idx + 1 } : null))}
              className="absolute right-3 sm:right-8 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center z-20"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}

          {/* Story Content */}
          <div className="w-full max-w-lg h-full flex items-center justify-center px-4 py-20">
            {currentStory.type === 'text' ? (
              <div
                className="w-full h-full max-h-[70vh] rounded-2xl flex items-center justify-center p-8 text-center"
                style={{ backgroundColor: currentStory.bgColor || '#0B6E4F' }}
              >
                <p className="font-display text-2xl sm:text-3xl font-bold text-white leading-snug">
                  {currentStory.text}
                </p>
              </div>
            ) : currentStory.type === 'video' ? (
              <video
                src={safeUrl(currentStory.mediaUrl)}
                autoPlay
                controls
                className="max-h-[75vh] w-auto rounded-xl"
              />
            ) : (
              <img
                src={safeUrl(currentStory.mediaUrl)}
                alt={currentStory.text || 'Story'}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto object-contain rounded-xl"
              />
            )}
          </div>

          {/* Caption / Reply / Viewers */}
          <div className="absolute bottom-0 left-0 right-0 p-4 max-w-lg mx-auto z-20 space-y-3">
            {currentStory.type !== 'text' && currentStory.text && (
              <p className="text-sm text-white text-center bg-black/50 backdrop-blur-sm rounded-xl px-4 py-2">
                {currentStory.text}
              </p>
            )}

            {currentStory.userId === me.id ? (
              <div className="flex flex-col items-center">
                <button
                  onClick={() => setShowViewers((v) => !v)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-medium"
                >
                  <Eye className="h-4 w-4" />
                  <span className="font-mono tabular-nums">
                    {currentStory.viewedByUserIds.filter((id) => id !== me.id).length} views
                  </span>
                </button>
                {showViewers && (
                  <div className="w-full mt-3 p-4 rounded-2xl bg-[#111B21] text-white space-y-2 max-h-48 overflow-y-auto">
                    <p className="text-xs font-semibold text-slate-300">Viewed by</p>
                    {currentStory.viewedByUserIds.filter((id) => id !== me.id).length === 0 ? (
                      <p className="text-xs text-slate-400">No views yet.</p>
                    ) : (
                      currentStory.viewedByUserIds
                        .filter((id) => id !== me.id)
                        .map((vId) => {
                          const viewer = userMap.get(vId);
                          return (
                            <div key={vId} className="flex items-center gap-2.5">
                              <Avatar src={viewer?.avatarUrl} name={viewer?.name || 'User'} size="xs" />
                              <span className="text-xs">{viewer?.name || 'Contact'}</span>
                            </div>
                          );
                        })
                    )}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSendReply} className="flex items-center gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onFocus={() => setPaused(true)}
                  onBlur={() => setPaused(false)}
                  placeholder="Reply to status..."
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-white/15 backdrop-blur-sm text-white placeholder:text-white/70 text-sm outline-none focus:ring-2 focus:ring-white/40"
                />
                <button
                  type="submit"
                  className="h-11 w-11 rounded-full bg-[#00A884] text-[#0B141A] flex items-center justify-center shrink-0"
                  aria-label="Send reply"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
