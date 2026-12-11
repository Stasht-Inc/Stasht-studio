import React from 'react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { initialsInk, type AdminAccountDisplay } from '../utils/adminSwitchAccounts';

/**
 * An admin account's logo (its profile photo), else its initials on its profile colour. Shared by the Choose Account
 * screen and the profile menu's Admin Accounts list (Chris 10 Dec 2026: "These used to be avatars? now they are switch
 * icons?" — the switch icon is only for going back to your own account).
 */
export default function AdminAccountAvatar({ shown, size = 'w-10 h-10' }: { shown: Pick<AdminAccountDisplay, 'name' | 'image' | 'color' | 'initials'>; size?: string }) {
  const initialsCircle = (
    <span
      className={`${size} rounded-full flex items-center justify-center flex-shrink-0 font-semibold text-xs ${shown.color ? '' : 'bg-gradient-to-br from-[#6C60FF] to-purple-600 text-white'}`}
      style={shown.color ? { backgroundColor: shown.color, color: initialsInk(shown.color) } : undefined}
      aria-hidden="true"
      data-admin-avatar="initials"
    >
      {shown.initials}
    </span>
  );
  if (!shown.image) return initialsCircle;
  return (
    <Avatar className={`${size} flex-shrink-0`} data-admin-avatar="image">
      <AvatarImage src={shown.image} alt={shown.name} className="object-cover" />
      <AvatarFallback className="p-0 bg-transparent">{initialsCircle}</AvatarFallback>
    </Avatar>
  );
}
