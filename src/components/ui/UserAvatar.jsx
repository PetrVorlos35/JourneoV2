import React, { useState } from 'react';
import { avatarPresets } from './avatarPresets';
import { avatarSrc, getAvatarImage } from '../../utils/media';

// Profilovka uživatele. Priorita: nahraná fotka → přednastavená ikonka →
// iniciály. API vrací uživatele v snake_case i camelCase, proto čteme obojí.
const UserAvatar = ({ user, size = "md", className = "" }) => {
  const imageKey = getAvatarImage(user);
  const [failedKey, setFailedKey] = useState(null);
  const [loadedKey, setLoadedKey] = useState(null);

  const firstName = user?.first_name ?? user?.firstName;
  const lastName = user?.last_name ?? user?.lastName;
  const preset = user?.avatar_url ?? user?.avatarUrl;

  const getInitials = () => {
    if (firstName && lastName) {
      return `${firstName[0]}${lastName[0]}`.toUpperCase();
    }
    if (firstName) return firstName[0].toUpperCase();
    if (user?.email) return user.email.substring(0, 2).toUpperCase();
    return '??';
  };

  const sizeClasses = {
    xs: "w-6 h-6 text-[9px]",
    sm: "w-8 h-8 text-[11px]",
    md: "w-10 h-10 text-xs",
    lg: "w-14 h-14 text-base",
    xl: "w-20 h-20 text-xl"
  };

  const iconSizes = {
    xs: 12,
    sm: 14,
    md: 18,
    lg: 24,
    xl: 32
  };

  const baseClasses = `rounded-full bg-active text-accent border-2 border-blue-600/30 flex items-center justify-center shrink-0 ${className}`;

  // Fotka: jemný rámeček místo modrého okraje, do načtení tlumená plocha
  // (skeleton), při chybě načtení se vrátí iniciály.
  if (imageKey && failedKey !== imageKey) {
    const loaded = loadedKey === imageKey;
    return (
      <div className={`${sizeClasses[size] || sizeClasses.md} relative rounded-full shrink-0 overflow-hidden bg-subtle ring-1 ring-black/5 dark:ring-white/10 ${loaded ? '' : 'animate-pulse'} ${className}`}>
        <img
          src={avatarSrc(imageKey)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoadedKey(imageKey)}
          onError={() => setFailedKey(imageKey)}
          className={`w-full h-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
    );
  }

  if (preset && avatarPresets[preset]) {
    const Icon = avatarPresets[preset];
    return (
      <div className={`${sizeClasses[size] || sizeClasses.md} ${baseClasses}`}>
        <Icon size={iconSizes[size] || iconSizes.md} strokeWidth={2.5} />
      </div>
    );
  }

  return (
    <div className={`${sizeClasses[size] || sizeClasses.md} ${baseClasses} font-bold`}>
      {getInitials()}
    </div>
  );
};

export default UserAvatar;
