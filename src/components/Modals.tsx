import React, { useState } from 'react';
import { Check, Flag, Phone, Users, X } from 'lucide-react';
import type { PublicUser } from '../types';
import { formatPhoneDisplay } from '../utils/api';
import { Avatar } from './Avatar';

interface NewChatModalProps {
  contacts: PublicUser[];
  onClose: () => void;
  onSelectContact: (userId: string) => void;
  onAddByPhone: (phone: string, name: string) => Promise<void>;
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  contacts,
  onClose,
  onSelectContact,
  onAddByPhone,
}) => {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length !== 10) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onAddByPhone(cleaned, name.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start chat.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden animate-sheet-up"
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">New Chat</h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 border-b border-slate-100 dark:border-slate-700">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Message by mobile number (+91)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="tel"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="10-digit number"
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#111B21] text-sm font-mono text-slate-900 dark:text-white outline-none"
            />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contact name (optional)"
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#111B21] text-sm text-slate-900 dark:text-white outline-none"
            />
          </div>
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[42px] rounded-xl bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Phone className="h-4 w-4" />
            <span>{busy ? 'Starting...' : 'Start Chat'}</span>
          </button>
        </form>

        <div className="max-h-64 overflow-y-auto custom-scrollbar p-2">
          <p className="px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">Contacts</p>
          {contacts.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                onSelectContact(c.id);
                onClose();
              }}
              className="w-full px-3 py-2.5 rounded-xl flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-[#2A3942] text-left"
            >
              <Avatar src={c.avatarUrl} name={c.name} size="sm" isOnline={c.isOnline} />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{c.name}</p>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatPhoneDisplay(c.phone)}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface NewGroupModalProps {
  contacts: PublicUser[];
  onClose: () => void;
  onCreateGroup: (name: string, description: string, memberIds: string[]) => Promise<void>;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({
  contacts,
  onClose,
  onCreateGroup,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) => {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter a group name (at least 2 characters).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreateGroup(name.trim(), description.trim(), selected);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden animate-sheet-up"
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-[#0B6E4F] dark:text-[#00A884]" />
            Create Group
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="Group name (e.g. Family Updates)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#111B21] text-sm text-slate-900 dark:text-white outline-none"
            autoFocus
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={200}
            placeholder="Short description (optional)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#111B21] text-sm text-slate-900 dark:text-white outline-none"
          />

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Add members ({selected.length} selected)
            </p>
            <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-1">
              {contacts.map((c) => {
                const picked = selected.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggle(c.id)}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                      picked
                        ? 'bg-[#EAF3EF] dark:bg-[#2A3942]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#111B21]/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={c.avatarUrl} name={c.name} size="sm" />
                      <span className="text-sm font-medium text-slate-900 dark:text-white truncate">{c.name}</span>
                    </div>
                    <span
                      className={`h-5 w-5 rounded-full flex items-center justify-center border ${
                        picked
                          ? 'bg-[#0B6E4F] dark:bg-[#00A884] border-transparent text-white dark:text-[#0B141A]'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {picked && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-sm font-semibold"
          >
            {busy ? 'Creating...' : 'Create Group'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface ReportModalProps {
  targetName: string;
  onClose: () => void;
  onSubmit: (reason: string, details: string) => Promise<void>;
}

const REPORT_REASONS = ['Spam', 'Harassment', 'Impersonation', 'Inappropriate Content', 'Other'];

export const ReportModal: React.FC<ReportModalProps> = ({ targetName, onClose, onSubmit }) => {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit(reason, details.trim());
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-xl p-6 space-y-4 animate-sheet-up"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Flag className="h-4 w-4 text-rose-500" />
            Report {targetName}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2">
          {REPORT_REASONS.map((r) => (
            <label key={r} className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="radio"
                name="report-reason"
                checked={reason === r}
                onChange={() => setReason(r)}
                className="accent-rose-600"
              />
              {r}
            </label>
          ))}
        </div>

        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={2}
          placeholder="Optional details..."
          className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#111B21] text-sm text-slate-900 dark:text-white outline-none resize-none"
        />

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[42px] rounded-xl bg-slate-100 dark:bg-[#2A3942] text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
          >
            {busy ? 'Sending...' : 'Submit Report'}
          </button>
        </div>
      </form>
    </div>
  );
};
