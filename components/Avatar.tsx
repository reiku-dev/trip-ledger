'use client';

import { useApp, useFirstName } from '@/app/providers';

/** Profile photo, else the Google account picture, else the first initial. */
export default function Avatar({ size = '' }: { size?: '' | 'lg' }) {
  const { profile, user } = useApp();
  const first = useFirstName();
  const src = profile.photo || (typeof user?.user_metadata?.avatar_url === 'string' ? user.user_metadata.avatar_url : '');
  return (
    <span className={`avatar ${size}`} aria-hidden="true">
      {src ? <img src={src} alt="" referrerPolicy="no-referrer" /> : (first || user?.email || '?').slice(0, 1).toUpperCase()}
    </span>
  );
}
