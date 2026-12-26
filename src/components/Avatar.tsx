import React, { useState } from 'react';
import { Users } from 'lucide-react';
import { avatarColorFor, getInitials, safeUrl } from '../utils/api';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isGroup?: boolean;
  isOnline?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-24 w-24 text-2xl',
};

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  isGroup = false,
  isOnline = false,
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const validSrc = safeUrl(src);

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {validSrc && !imgError ? (
        <img
          src={validSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover object-center bg-slate-200 dark:bg-slate-700`}
        />
      ) : (
        <div
          className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center font-display font-semibold select-none ${
            isGroup ? 'bg-teal-800 dark:bg-teal-700 text-white' : avatarColorFor(name || 'user')
          }`}
          aria-label={name}
        >
          {isGroup ? (
            <Users className={size === 'xl' ? 'h-10 w-10' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5'} />
          ) : (
            getInitials(name)
          )}
        </div>
      )}
      {isOnline && (
        <span
          className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-[#00A884] ring-2 ring-white dark:ring-[#111B21]"
          title="Online"
        />
      )}
    </div>
  );
};
