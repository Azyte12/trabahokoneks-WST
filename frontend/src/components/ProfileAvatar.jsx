import { useState } from 'react';

export default function ProfileAvatar({ user, large = false }) {
  const [failed, setFailed] = useState(null);
  const initials = (user?.full_name || 'User').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <span className={`profile-avatar${large ? ' large' : ''}`}>
    {user?.avatar_url && failed !== user.avatar_url ? <img src={user.avatar_url} alt={`${user.full_name || 'User'}'s profile`} onError={() => setFailed(user.avatar_url)} /> : <span aria-label={`${user?.full_name || 'User'}'s initials`}>{initials}</span>}
  </span>;
}
