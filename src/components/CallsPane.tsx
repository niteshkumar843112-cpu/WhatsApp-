import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Phone,
  PhoneMissed,
  Video,
} from 'lucide-react';
import type { CallRecord, PublicUser } from '../types';
import { formatChatTimestamp, formatDuration } from '../utils/api';
import { Avatar } from './Avatar';

interface CallsPaneProps {
  meId: string;
  calls: CallRecord[];
  contacts: PublicUser[];
  onStartCall: (type: 'voice' | 'video', peer: PublicUser) => void;
  hiMode?: boolean;
}

export const CallsPane: React.FC<CallsPaneProps> = ({
  meId,
  calls,
  contacts,
  onStartCall,
  hiMode = false,
}) => {
  const [filter, setFilter] = useState<'all' | 'missed'>('all');

  const contactMap = useMemo(() => {
    const map = new Map<string, PublicUser>();
    contacts.forEach((c) => map.set(c.id, c));
    return map;
  }, [contacts]);

  const filteredCalls = useMemo(() => {
    if (filter === 'missed') return calls.filter((c) => c.status === 'missed' || c.status === 'declined');
    return calls;
  }, [calls, filter]);

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#111B21]">
      <div className="px-4 pt-4 pb-3 shrink-0">
        <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {hiMode ? 'कॉल्स' : 'Calls'}
        </h2>
      </div>

      {/* Segmented filter */}
      <div className="px-4 pb-3 shrink-0">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#202C33] rounded-lg">
          <button
            onClick={() => setFilter('all')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              filter === 'all'
                ? 'bg-white dark:bg-[#111B21] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('missed')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              filter === 'missed'
                ? 'bg-white dark:bg-[#111B21] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Missed
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-slate-100 dark:divide-slate-800/70">
        {/* Quick Call Section */}
        <div className="px-4 pb-4 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Start a call
          </p>
          <div className="space-y-1">
            {contacts.slice(0, 5).map((contact) => (
              <div
                key={contact.id}
                className="flex items-center justify-between gap-3 py-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={contact.avatarUrl} name={contact.name} size="sm" isOnline={contact.isOnline} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{contact.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {contact.isOnline ? 'Online' : contact.about || 'Available'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => onStartCall('voice', contact)}
                    className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#0B6E4F] dark:text-[#00A884] hover:bg-slate-100 dark:hover:bg-[#202C33]"
                    title={`Voice call ${contact.name}`}
                  >
                    <Phone className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => onStartCall('video', contact)}
                    className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#0B6E4F] dark:text-[#00A884] hover:bg-slate-100 dark:hover:bg-[#202C33]"
                    title={`Video call ${contact.name}`}
                  >
                    <Video className="h-[18px] w-[18px]" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Call History */}
        <div className="px-4 pt-4 pb-6 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Recent
          </p>
          {filteredCalls.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              {filter === 'missed' ? 'No missed calls.' : 'Your voice and video call history will appear here.'}
            </p>
          ) : (
            <div className="space-y-1">
              {filteredCalls.map((call) => {
                const isOutgoing = call.callerId === meId;
                const peerId = isOutgoing ? call.calleeId : call.callerId;
                const peer = contactMap.get(peerId);
                const isMissed = call.status === 'missed' || call.status === 'declined';

                return (
                  <div
                    key={call.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={peer?.avatarUrl} name={peer?.name || 'Contact'} size="md" />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isMissed ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {peer?.name || 'Contact'}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {isMissed ? (
                            <PhoneMissed className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                          ) : isOutgoing ? (
                            <ArrowUpRight className="h-3.5 w-3.5 text-[#0B6E4F] dark:text-[#00A884] shrink-0" />
                          ) : (
                            <ArrowDownLeft className="h-3.5 w-3.5 text-[#0B6E4F] dark:text-[#00A884] shrink-0" />
                          )}
                          <span className="font-mono tabular-nums truncate">
                            {formatChatTimestamp(call.startedAt)}
                            {call.durationSec > 0 ? ` · ${formatDuration(call.durationSec)}` : ''}
                            {isMissed ? ` · ${call.status === 'declined' ? 'Declined' : 'Missed'}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                    {peer && (
                      <button
                        onClick={() => onStartCall(call.type, peer)}
                        className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#0B6E4F] dark:text-[#00A884] hover:bg-slate-100 dark:hover:bg-[#202C33] shrink-0"
                        title={`Call back (${call.type})`}
                      >
                        {call.type === 'video' ? <Video className="h-5 w-5" /> : <Phone className="h-4 w-4" />}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
