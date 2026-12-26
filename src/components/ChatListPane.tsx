import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  FileText,
  Image as ImageIcon,
  MessageSquarePlus,
  Mic,
  Search,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { Chat, Message, PublicUser } from '../types';
import { formatChatTimestamp } from '../utils/api';
import { Avatar } from './Avatar';

interface ChatListPaneProps {
  meId: string;
  chats: Chat[];
  contacts: PublicUser[];
  activeChatId: string | null;
  typingByChat: Record<string, string[]>;
  globalSearchResults: Message[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectChat: (chatId: string, highlightMessageId?: string) => void;
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  hiMode?: boolean;
}

type FilterKey = 'all' | 'unread' | 'groups';

export const ChatListPane: React.FC<ChatListPaneProps> = ({
  meId,
  chats,
  contacts,
  activeChatId,
  typingByChat,
  globalSearchResults,
  searchQuery,
  onSearchChange,
  onSelectChat,
  onOpenNewChat,
  onOpenNewGroup,
  hiMode = false,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');

  const contactMap = useMemo(() => {
    const map = new Map<string, PublicUser>();
    contacts.forEach((c) => map.set(c.id, c));
    return map;
  }, [contacts]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chats.filter((chat) => {
      if (filter === 'unread' && !(chat.unreadCount && chat.unreadCount > 0)) return false;
      if (filter === 'groups' && chat.type !== 'group') return false;
      if (!q) return true;
      if (chat.name.toLowerCase().includes(q)) return true;
      if (chat.description.toLowerCase().includes(q)) return true;
      if (chat.type === 'personal') {
        const peerId = chat.memberIds.find((id) => id !== meId);
        const peer = peerId ? contactMap.get(peerId) : undefined;
        if (peer && (peer.phone.toLowerCase().includes(q) || peer.name.toLowerCase().includes(q))) return true;
      }
      if (chat.lastMessage?.text?.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [chats, filter, searchQuery, meId, contactMap]);

  const renderPreview = (chat: Chat) => {
    const typers = (typingByChat[chat.id] || []).filter((id) => id !== meId);
    if (typers.length > 0) {
      return (
        <span className="text-[#0B6E4F] dark:text-[#00A884] font-medium truncate">
          {hiMode ? 'टाइप कर रहे हैं...' : 'typing...'}
        </span>
      );
    }

    const msg = chat.lastMessage;
    if (!msg) {
      return (
        <span className="text-slate-400 dark:text-slate-500 truncate">
          {chat.type === 'group' ? 'Group created' : 'Start a conversation'}
        </span>
      );
    }

    if (msg.deletedForEveryone) {
      return <span className="italic text-slate-400 dark:text-slate-500 truncate">This message was deleted</span>;
    }

    const isMine = msg.senderId === meId;
    const isRead = isMine && msg.readByUserIds.some((id) => id !== meId);
    const isDelivered = isMine && msg.deliveredToUserIds.some((id) => id !== meId);

    const senderPrefix =
      chat.type === 'group' && msg.type !== 'system'
        ? isMine
          ? 'You: '
          : `${contactMap.get(msg.senderId)?.name.split(' ')[0] || 'Member'}: `
        : '';

    return (
      <span className="flex items-center gap-1 min-w-0 text-slate-500 dark:text-slate-400">
        {isMine && msg.type !== 'system' && (
          <span className="shrink-0">
            {isRead ? (
              <CheckCheck className="h-3.5 w-3.5 text-sky-500" />
            ) : isDelivered ? (
              <CheckCheck className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <Check className="h-3.5 w-3.5 text-slate-400" />
            )}
          </span>
        )}
        {msg.type === 'image' && <ImageIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
        {msg.type === 'video' && <Video className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
        {msg.type === 'document' && <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
        {msg.type === 'voice' && <Mic className="h-3.5 w-3.5 shrink-0 text-[#0B6E4F] dark:text-[#00A884]" />}
        <span className="truncate">
          {senderPrefix}
          {msg.type === 'image'
            ? msg.text || 'Photo'
            : msg.type === 'video'
              ? msg.text || 'Video'
              : msg.type === 'document'
                ? msg.attachment?.name || 'Document'
                : msg.type === 'voice'
                  ? 'Voice message'
                  : msg.text}
        </span>
      </span>
    );
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#111B21]">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
        <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          {hiMode ? 'चैट्स' : 'Chats'}
        </h2>
        <div className="flex items-center gap-1">
          <button
            onClick={onOpenNewGroup}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202C33] transition-colors"
            title="New group"
            aria-label="New group"
          >
            <Users className="h-5 w-5" />
          </button>
          <button
            onClick={onOpenNewChat}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202C33] transition-colors"
            title="New chat"
            aria-label="New chat"
          >
            <MessageSquarePlus className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="px-4 pb-3 shrink-0">
        <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#202C33] focus-within:ring-2 focus-within:ring-[#0B6E4F]/40 dark:focus-within:ring-[#00A884]/40">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={hiMode ? 'चैट या मैसेज खोजें...' : 'Search chats or messages...'}
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Segmented Filter Control */}
      <div className="px-4 pb-2 shrink-0">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#202C33] rounded-lg">
          {(
            [
              { key: 'all', label: hiMode ? 'सभी' : 'All' },
              { key: 'unread', label: hiMode ? 'अपठित' : 'Unread' },
              { key: 'groups', label: hiMode ? 'ग्रुप' : 'Groups' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              onClick={() => setFilter(item.key)}
              className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === item.key
                  ? 'bg-white dark:bg-[#111B21] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Chat List */}
      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-slate-100 dark:divide-slate-800/70">
        {filteredChats.length === 0 && globalSearchResults.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {searchQuery ? 'No matching chats found' : 'No conversations here yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {searchQuery ? 'Try another name, phone number, or keyword.' : 'Start a personal chat or create a group.'}
            </p>
            {!searchQuery && (
              <button
                onClick={onOpenNewChat}
                className="mt-4 px-4 py-2 rounded-lg bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold"
              >
                New Chat
              </button>
            )}
          </div>
        ) : (
          filteredChats.map((chat) => {
            const peerId = chat.type === 'personal' ? chat.memberIds.find((id) => id !== meId) : undefined;
            const peer = peerId ? contactMap.get(peerId) : undefined;
            const isActive = chat.id === activeChatId;
            const timestamp = formatChatTimestamp(chat.lastMessage?.createdAt || chat.updatedAt);

            return (
              <button
                key={chat.id}
                onClick={() => onSelectChat(chat.id)}
                className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors ${
                  isActive
                    ? 'bg-[#EAF3EF] dark:bg-[#2A3942]'
                    : 'hover:bg-slate-50 dark:hover:bg-[#202C33]/70'
                }`}
              >
                <Avatar
                  src={chat.avatarUrl}
                  name={chat.name}
                  size="md"
                  isGroup={chat.type === 'group'}
                  isOnline={chat.type === 'personal' && !!peer?.isOnline}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {chat.name}
                    </span>
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        chat.unreadCount && chat.unreadCount > 0
                          ? 'text-[#0B6E4F] dark:text-[#00A884] font-semibold'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {timestamp}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5 text-xs">
                    {renderPreview(chat)}
                    {chat.unreadCount && chat.unreadCount > 0 ? (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[11px] font-mono font-semibold flex items-center justify-center shrink-0 tabular-nums">
                        {chat.unreadCount}
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            );
          })
        )}

        {/* Matched Messages from Global Search */}
        {searchQuery.trim() && globalSearchResults.length > 0 && (
          <div className="pt-3 pb-4">
            <p className="px-4 pb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              Messages matching "{searchQuery.trim()}"
            </p>
            {globalSearchResults.map((msg) => {
              const chat = chats.find((c) => c.id === msg.chatId);
              if (!chat) return null;
              return (
                <button
                  key={msg.id}
                  onClick={() => onSelectChat(msg.chatId, msg.id)}
                  className="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/70 transition-colors"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {chat.name}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {formatChatTimestamp(msg.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {msg.text || msg.attachment?.name}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
