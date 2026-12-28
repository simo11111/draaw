import {
  useEffect,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { RANK_TIERS, rankForLevel, useApp, type RankTier } from '../store';
import { avatarPalette, avatarSeedOrHash, resolveAvatarImage } from '../lib/avatar';
import { AvatarFace } from './AvatarFace';
import type { AvatarConfig } from '../store';

// ------------------------------------------------------------------ icons

const ICONS = {
  home: <><path d="M3 10.5 12 3l9 7.5V21H3z" /><path d="M9 21v-7h6v7" /></>,
  play: <><path d="M7 4.5v15l12-7.5z" /></>,
  pencil: <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></>,
  trophy: <><path d="M8 21h8" /><path d="M12 17v4" /><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4v2a4 4 0 0 0 4 4" /><path d="M17 6h3v2a4 4 0 0 1-4 4" /></>,
  medal: <><circle cx="12" cy="9" r="5" /><path d="M9 13.8 7 21l5-3 5 3-2-7.2" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" /><path d="M18 20a6 6 0 0 0-3-5.2" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" /></>,
  shield: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  volume: <><path d="M4 10v4h4l5 4V6l-5 4z" /><path d="M16 9a4 4 0 0 1 0 6" /><path d="M18.5 6.5a8 8 0 0 1 0 11" /></>,
  volumeOff: <><path d="M4 10v4h4l5 4V6l-5 4z" /><path d="m16 9 5 6M21 9l-5 6" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" /></>,
  arrowRight: <><path d="M4 12h16" /><path d="m13 5 7 7-7 7" /></>,
  arrowLeft: <><path d="M20 12H4" /><path d="m11 19-7-7 7-7" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  check: <><path d="m4 12 5 5L20 6" /></>,
  x: <><path d="M6 6l12 12M18 6 6 18" /></>,
  crown: <><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5z" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  chat: <><path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4z" /><path d="M22 2 11 13" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  eraser: <><path d="m7 21-4-4 11-11a2.8 2.8 0 0 1 4 4L9 19" /><path d="M2 21h19" /><path d="m11 8 5 5" /></>,
  bucket: <><path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2a2 2 0 0 0 2.8 0L19 11" /><path d="m5 2 5 5" /><path d="M2 13h15" /><path d="M22 20a2 2 0 0 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z" /></>,
  trash: <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 15h10l1-15" /><path d="M10 11v6M14 11v6" /></>,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.7 0 2-1.3 1.3-2.2-.8-1.1 0-2.8 1.7-2.8H18a3 3 0 0 0 3-3c0-5-4-10-9-10z" /><circle cx="7.5" cy="11" r="1" /><circle cx="9.5" cy="7" r="1" /><circle cx="14" cy="6.5" r="1" /><circle cx="17" cy="9.5" r="1" /></>,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></>,
  chevronDown: <><path d="m6 9 6 6 6-6" /></>,
  chevronRight: <><path d="m9 6 6 6-6 6" /></>,
  sparkles: <><path d="M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" /></>,
  heart: <><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3M15 8l2 2" /></>,
  mail: <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m2 6 10 7L22 6" /></>,
  camera: <><path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="4" /></>,
  edit: <><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" /></>,
  filter: <><path d="M3 5h18l-7 8v6l-4 2v-8z" /></>,
  menu: <><path d="M3 6h18M3 12h18M3 18h18" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  alert: <><path d="M12 3 2 21h20z" /><path d="M12 9v5M12 17.5v.5" /></>,
  ban: <><circle cx="12" cy="12" r="9" /><path d="m5.5 5.5 13 13" /></>,
  flag: <><path d="M4 21V4" /><path d="M4 4h13l-2 4 2 4H4" /></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>,
  list: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>,
  refresh: <><path d="M21 12a9 9 0 1 1-2.6-6.4" /><path d="M21 3v6h-6" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5" /><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5" /></>,
  download: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 21h16" /></>,
  upload: <><path d="M12 21V9" /><path d="m7 14 5-5 5 5" /><path d="M4 3h16" /></>,
  bot: <><rect x="4" y="8" width="16" height="12" rx="3" /><path d="M12 4v4M8 14h.01M16 14h.01" /><path d="M9 18h6" /></>,
  wifi: <><path d="M2 8.8a16 16 0 0 1 20 0" /><path d="M5 12.5a11 11 0 0 1 14 0" /><path d="M8.5 16a6 6 0 0 1 7 0" /><path d="M12 20h.01" /></>,
  pause: <><path d="M8 5v14M16 5v14" /></>,
  lightbulb: <><path d="M9 18h6" /><path d="M10 21h4" /><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0 0 12 3z" /></>,
  star: <><path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3-5.6 3 1.2-6.2L3 9.5l6.3-.8z" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M10 21h4" /></>,
  moon: <><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /></>,
  door: <><path d="M13 4H4v16h9" /><path d="M17 8l4 4-4 4" /><path d="M21 12H10" /></>,
  maximize: <><path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M21 8V5a2 2 0 0 0-2-2h-3" /><path d="M3 16v3a2 2 0 0 0 2 2h3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" /><path d="M8 3v5H3" /><path d="M21 8h-5" /><path d="M3 16h5" /><path d="M16 21v-5" /></>,
  minimize: <><path d="M4 14h6v6" /><path d="M20 10h-6V4" /><path d="M14 10l7-7" /><path d="M3 21l7-7" /></>,
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, className = '', strokeWidth = 1.8 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

// ------------------------------------------------------------------ brand

export function LogoMark({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="mimo-mark" x1="8" y1="6" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E54858" />
          <stop offset="0.55" stopColor="#A3162D" />
          <stop offset="1" stopColor="#6A0C1B" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="19" fill="url(#mimo-mark)" />
      <rect x="2" y="2" width="60" height="60" rx="19" stroke="rgba(248,242,243,0.22)" strokeWidth="2" />
      <path d="M17 46c5-2 9-6 12-12 3-6 7-9 12-10" stroke="#F8F2F3" strokeWidth="5" strokeLinecap="round" />
      <path d="M40 20c2.5-1 5.5-.4 7 1.6 1.4 2 .9 4.8-1.2 6.2" stroke="#F8F2F3" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
      <circle cx="23" cy="28" r="3.1" fill="#F8F2F3" />
      <circle cx="37" cy="27" r="3.1" fill="#F8F2F3" />
      <path d="M24 38c3 3.4 8 3.8 11.5.8" stroke="#F8F2F3" strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact = false, size = 36 }: { compact?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <LogoMark size={size} />
      {!compact && (
        <span className="font-display text-[1.15rem] font-extrabold leading-none tracking-tight">
          MIMO <span className="text-accent">DRAW</span>
        </span>
      )}
    </span>
  );
}

// ------------------------------------------------------------------ avatar

function Mascot({ variant }: { variant: string }) {
  switch (variant) {
    case 'cat':
      return <><path d="M18 22 20 9l9 7M46 22 44 9l-9 7" fill="#F8F2F3" /><ellipse cx="32" cy="37" rx="17" ry="15" fill="#F8F2F3" /><circle cx="26" cy="35" r="2.2" fill="#211219" /><circle cx="38" cy="35" r="2.2" fill="#211219" /><path d="M28 42c2 2 6 2 8 0" stroke="#211219" strokeWidth="2" strokeLinecap="round" /><path d="M16 38h6M42 38h6" stroke="#211219" strokeWidth="1.6" strokeLinecap="round" /></>;
    case 'owl':
      return <><ellipse cx="32" cy="35" rx="18" ry="19" fill="#F8F2F3" /><circle cx="25" cy="31" r="6.5" fill="#211219" /><circle cx="39" cy="31" r="6.5" fill="#211219" /><circle cx="26.5" cy="29" r="2" fill="#F8F2F3" /><circle cx="40.5" cy="29" r="2" fill="#F8F2F3" /><path d="m32 36-4 5h8z" fill="#E54858" /><path d="M18 24 14 16l8 4M46 24l4-8-8 4" fill="#F8F2F3" /></>;
    case 'ghost':
      return <><path d="M16 48V30a16 16 0 0 1 32 0v18l-5-4-5 4-6-4-6 4-5-4z" fill="#F8F2F3" /><circle cx="26" cy="31" r="2.4" fill="#211219" /><circle cx="38" cy="31" r="2.4" fill="#211219" /><ellipse cx="32" cy="38" rx="3.5" ry="4" fill="#211219" /></>;
    case 'robot':
      return <><path d="M32 12v6" stroke="#F8F2F3" strokeWidth="3" /><circle cx="32" cy="10" r="3" fill="#F8F2F3" /><rect x="16" y="18" width="32" height="28" rx="9" fill="#F8F2F3" /><rect x="23" y="27" width="7" height="7" rx="2" fill="#211219" /><rect x="34" y="27" width="7" height="7" rx="2" fill="#211219" /><path d="M26 38h12" stroke="#E54858" strokeWidth="3" strokeLinecap="round" /><rect x="11" y="27" width="5" height="10" rx="2.5" fill="#F8F2F3" /><rect x="48" y="27" width="5" height="10" rx="2.5" fill="#F8F2F3" /></>;
    case 'blob':
      return <><path d="M13 36c0-13 9-21 19-21s19 8 19 21-8 17-19 17-19-4-19-17z" fill="#F8F2F3" /><circle cx="25" cy="34" r="2.5" fill="#211219" /><circle cx="39" cy="34" r="2.5" fill="#211219" /><path d="M26 42c3.5 3 8.5 3 12 0" stroke="#211219" strokeWidth="2.4" strokeLinecap="round" /><ellipse cx="18" cy="40" rx="3" ry="2" fill="#E54858" opacity=".55" /><ellipse cx="46" cy="40" rx="3" ry="2" fill="#E54858" opacity=".55" /></>;
    case 'frog':
      return <><circle cx="21" cy="21" r="8" fill="#F8F2F3" /><circle cx="43" cy="21" r="8" fill="#F8F2F3" /><circle cx="21" cy="21" r="3.4" fill="#211219" /><circle cx="43" cy="21" r="3.4" fill="#211219" /><ellipse cx="32" cy="38" rx="18" ry="14" fill="#F8F2F3" /><path d="M21 40c3 5 8 7 11 7s8-2 11-7" stroke="#211219" strokeWidth="2.4" strokeLinecap="round" /><circle cx="27" cy="33" r="1.6" fill="#E54858" opacity=".6" /><circle cx="37" cy="33" r="1.6" fill="#E54858" opacity=".6" /></>;
    case 'lion':
      return <><circle cx="32" cy="36" r="22" fill="#F8F2F3" opacity=".28" /><circle cx="32" cy="36" r="17" fill="#F8F2F3" /><circle cx="26" cy="34" r="2.2" fill="#211219" /><circle cx="38" cy="34" r="2.2" fill="#211219" /><ellipse cx="32" cy="41" rx="4" ry="3" fill="#211219" /><path d="M25 45c2 1.5 4 2 7 2s5-.5 7-2" stroke="#211219" strokeWidth="1.8" strokeLinecap="round" /><path d="M13 26c2 4 4 6 6 7M51 26c-2 4-4 6-6 7M12 40c2 1 4 2 6 2M52 40c-2 1-4 2-6 2" stroke="#F8F2F3" strokeWidth="2" strokeLinecap="round" opacity=".7" /></>;
    case 'panda':
      return <><circle cx="17" cy="22" r="8" fill="#211219" /><circle cx="47" cy="22" r="8" fill="#211219" /><ellipse cx="32" cy="37" rx="18" ry="16" fill="#F8F2F3" /><ellipse cx="24" cy="33" rx="5" ry="6" fill="#211219" /><ellipse cx="40" cy="33" rx="5" ry="6" fill="#211219" /><circle cx="24" cy="33" r="1.8" fill="#F8F2F3" /><circle cx="40" cy="33" r="1.8" fill="#F8F2F3" /><ellipse cx="32" cy="41" rx="3.4" ry="2.4" fill="#211219" /></>;
    case 'tiger':
      return <><ellipse cx="32" cy="36" rx="18" ry="16" fill="#F8F2F3" /><path d="M17 28l-6-9 10 3M47 28l6-9-10 3" fill="#F8F2F3" /><circle cx="26" cy="34" r="2.2" fill="#211219" /><circle cx="38" cy="34" r="2.2" fill="#211219" /><ellipse cx="32" cy="40" rx="3.6" ry="2.6" fill="#E54858" /><path d="M28 46c2 1.6 6 1.6 8 0" stroke="#211219" strokeWidth="1.8" strokeLinecap="round" /><path d="M24 20v6M32 18v7M40 20v6" stroke="#E54858" strokeWidth="2.4" strokeLinecap="round" /></>;
    case 'penguin':
      return <><ellipse cx="32" cy="36" rx="16" ry="20" fill="#211219" /><ellipse cx="32" cy="40" rx="10" ry="13" fill="#F8F2F3" /><circle cx="27" cy="30" r="2" fill="#F8F2F3" /><circle cx="37" cy="30" r="2" fill="#F8F2F3" /><path d="m32 34-4 5h8z" fill="#F5C66B" /><path d="M14 42c-3 5-1 9 3 10M50 42c3 5 1 9-3 10" stroke="#211219" strokeWidth="2.4" strokeLinecap="round" /></>;
    case 'bear':
      return <><circle cx="18" cy="22" r="8" fill="#F8F2F3" /><circle cx="46" cy="22" r="8" fill="#F8F2F3" /><circle cx="18" cy="22" r="3.4" fill="#E54858" opacity=".65" /><circle cx="46" cy="22" r="3.4" fill="#E54858" opacity=".65" /><ellipse cx="32" cy="38" rx="18" ry="16" fill="#F8F2F3" /><ellipse cx="32" cy="42" rx="7" ry="5.5" fill="#E7D9DD" /><ellipse cx="32" cy="39" rx="2.8" ry="2" fill="#211219" /><circle cx="25" cy="32" r="2.1" fill="#211219" /><circle cx="39" cy="32" r="2.1" fill="#211219" /></>;
    case 'unicorn':
      return <><path d="m32 4 3 10h-6z" fill="#F5C66B" /><ellipse cx="32" cy="38" rx="17" ry="16" fill="#F8F2F3" /><path d="M17 28c-4-6-1-12 4-13-1 5 1 8 4 10M47 28c4-6 1-12-4-13 1 5-1 8-4 10" fill="#F0A6FF" /><circle cx="26" cy="35" r="2.2" fill="#211219" /><circle cx="38" cy="35" r="2.2" fill="#211219" /><ellipse cx="32" cy="42" rx="4" ry="3" fill="#E54858" /><path d="M28 47c2 1.4 6 1.4 8 0" stroke="#211219" strokeWidth="1.8" strokeLinecap="round" /></>;
    case 'dragon':
      return <><path d="M15 24c-4-7 0-14 7-14l-2 7M49 24c4-7 0-14-7-14l2 7" fill="#4FD1A1" /><ellipse cx="32" cy="38" rx="18" ry="16" fill="#F8F2F3" /><path d="M22 26l3-6 3 6M36 26l3-6 3 6" fill="#E54858" /><circle cx="26" cy="36" r="2.2" fill="#211219" /><circle cx="38" cy="36" r="2.2" fill="#211219" /><ellipse cx="32" cy="43" rx="6" ry="4" fill="#E7D9DD" /><circle cx="29.5" cy="43" r="1.1" fill="#211219" /><circle cx="34.5" cy="43" r="1.1" fill="#211219" /><path d="m28 50 4 4 4-4" fill="#F8F2F3" /></>;
    case 'koala':
      return <><circle cx="14" cy="32" r="9" fill="#F8F2F3" /><circle cx="50" cy="32" r="9" fill="#F8F2F3" /><circle cx="14" cy="32" r="4.4" fill="#E54858" opacity=".55" /><circle cx="50" cy="32" r="4.4" fill="#E54858" opacity=".55" /><ellipse cx="32" cy="37" rx="17" ry="16" fill="#F8F2F3" /><ellipse cx="32" cy="39" rx="4.6" ry="5.6" fill="#211219" /><circle cx="24" cy="31" r="2" fill="#211219" /><circle cx="40" cy="31" r="2" fill="#211219" /><path d="M27 47c2.5 2 7.5 2 10 0" stroke="#211219" strokeWidth="1.8" strokeLinecap="round" /></>;
    case 'whale':
      return <><path d="M12 38c10-14 28-16 40-6-1 12-14 18-26 16-8-1-13-5-14-10z" fill="#F8F2F3" /><path d="M50 30c5-5 10-5 12-1-3 1-4 3-4 6" fill="#F8F2F3" /><ellipse cx="24" cy="36" rx="5" ry="6" fill="#F8F2F3" opacity=".9" /><circle cx="22" cy="34" r="2" fill="#211219" /><path d="M18 44c6 3 13 3 18-1" stroke="#211219" strokeWidth="1.8" strokeLinecap="round" /><path d="M28 50c1 3 4 4 7 3" stroke="#8FC9FF" strokeWidth="2.4" strokeLinecap="round" /></>;
    case 'pig':
      return <><ellipse cx="32" cy="37" rx="18" ry="16" fill="#F8F2F3" /><path d="M19 25l-4-9 9 3M45 25l4-9-9 3" fill="#F8F2F3" /><circle cx="26" cy="34" r="2.1" fill="#211219" /><circle cx="38" cy="34" r="2.1" fill="#211219" /><ellipse cx="32" cy="42" rx="6" ry="4.4" fill="#FF9A76" /><circle cx="29.8" cy="42" r="1.2" fill="#211219" /><circle cx="34.2" cy="42" r="1.2" fill="#211219" /><path d="M27 48c2.5 1.8 7.5 1.8 10 0" stroke="#211219" strokeWidth="1.8" strokeLinecap="round" /></>;
    case 'bee':
      return <><ellipse cx="32" cy="38" rx="17" ry="16" fill="#F8F2F3" /><path d="M22 26c-3 8-3 16 0 24M42 26c3 8 3 16 0 24" stroke="#211219" strokeWidth="3" /><ellipse cx="20" cy="20" rx="9" ry="6" fill="#8FC9FF" opacity=".75" /><ellipse cx="44" cy="20" rx="9" ry="6" fill="#8FC9FF" opacity=".75" /><circle cx="27" cy="34" r="2" fill="#211219" /><circle cx="37" cy="34" r="2" fill="#211219" /><path d="M28 43c2 2 6 2 8 0" stroke="#211219" strokeWidth="1.8" strokeLinecap="round" /></>;
    case 'monkey':
      return <><circle cx="15" cy="30" r="7" fill="#F8F2F3" /><circle cx="49" cy="30" r="7" fill="#F8F2F3" /><ellipse cx="32" cy="36" rx="18" ry="17" fill="#F8F2F3" /><ellipse cx="32" cy="41" rx="10" ry="8" fill="#E7D9DD" /><circle cx="26" cy="33" r="2.1" fill="#211219" /><circle cx="38" cy="33" r="2.1" fill="#211219" /><ellipse cx="32" cy="39" rx="2.8" ry="2" fill="#211219" /><path d="M27 46c2.5 2.2 7.5 2.2 10 0" stroke="#211219" strokeWidth="1.8" strokeLinecap="round" /></>;
    case 'squid':
      return <><path d="M16 38c0-14 7-22 16-22s16 8 16 22l-4-3-4 5-4-5-4 5-4-5z" fill="#F8F2F3" /><circle cx="26" cy="32" r="2.4" fill="#211219" /><circle cx="38" cy="32" r="2.4" fill="#211219" /><ellipse cx="32" cy="39" rx="3.4" ry="4" fill="#211219" /><ellipse cx="20" cy="38" rx="2.6" ry="1.8" fill="#E54858" opacity=".55" /><ellipse cx="44" cy="38" rx="2.6" ry="1.8" fill="#E54858" opacity=".55" /></>;
    default:
      return <><path d="M17 22 19 9l9 7M47 22 45 9l-9 7" fill="#F8F2F3" /><ellipse cx="32" cy="37" rx="17" ry="15" fill="#F8F2F3" /><path d="M25 33 20 35l5 2M39 33l5 2-5 2" fill="#211219" /><circle cx="27" cy="35" r="2" fill="#211219" /><circle cx="37" cy="35" r="2" fill="#211219" /><path d="M29 42h6" stroke="#211219" strokeWidth="2" strokeLinecap="round" /></>;
  }
}

export function Avatar({ seed, imageUrl, bg, name, size = 44, frame = 'none', config, className = '', vip = false, vipFrame = 'ring', admin = false }: { seed: string; imageUrl?: string | null; bg?: string | null; name?: string; size?: number; frame?: 'none' | 'bronze' | 'silver' | 'gold' | 'crimson'; config?: AvatarConfig | null; className?: string; vip?: boolean; vipFrame?: string; admin?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const image = resolveAvatarImage(seed, imageUrl);
  const palette = avatarPalette(seed, bg);
  const mascot = avatarSeedOrHash(seed);
  const frameStyle: Record<string, string> = {
    none: '0 0 0 1px rgba(248,242,243,0.16)',
    bronze: '0 0 0 2px #b87b52, 0 0 0 4px rgba(184,123,82,0.25)',
    silver: '0 0 0 2px #c7c9d1, 0 0 0 4px rgba(199,201,209,0.22)',
    gold: '0 0 0 2px #f5c66b, 0 0 0 4px rgba(245,198,107,0.22)',
    crimson: '0 0 0 2px #e54858, 0 0 0 4px rgba(229,72,88,0.25)',
  };
  const vipFrameClass = vipFrame === 'glow' ? 'vip-frame-glow'
    : vipFrame === 'orbit' ? 'vip-frame-orbit'
    : vipFrame === 'sparkles' ? 'vip-frame-sparkles'
    : vipFrame === 'rainbow' ? 'vip-frame-rainbow'
    : vipFrame === 'aurora' ? 'vip-frame-aurora'
    : vipFrame === 'inferno' ? 'vip-frame-inferno'
    : vipFrame === 'prism' ? 'vip-frame-prism'
    : vipFrame === 'sakura' ? 'vip-frame-sakura'
    : vipFrame === 'nebula' ? 'vip-frame-nebula'
    : vipFrame === 'phoenix' ? 'vip-frame-phoenix'
    : vipFrame === 'crystal' ? 'vip-frame-crystal'
    : vipFrame === 'dragon' ? 'vip-frame-dragon'
    : vipFrame === 'flamecore' ? 'vip-frame-flamecore'
    : vipFrame === 'storm' ? 'vip-frame-storm'
    : 'vip-ring';
  return (
    <span className={`relative inline-grid shrink-0 place-items-center ${className}`}>
    {(vip || admin) && <span aria-hidden="true" className={admin ? 'admin-frame' : vipFrameClass} />}
    {vip && (
      <span aria-hidden="true" className="animate-float-slow pointer-events-none absolute -top-1 -end-1 z-10 text-gold">
        <Icon name="sparkles" size={Math.max(10, Math.round(size / 3))} />
      </span>
    )}
    <span
      className="relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full"
      style={{ width: size, height: size, containerType: 'inline-size', boxShadow: frameStyle[frame] }}
      role={name ? 'img' : undefined}
      aria-label={name}
      title={name}
    >
      {image ? (
        <img src={image} alt={name ?? "Player avatar"} className="h-full w-full object-cover" />
      ) : config ? (
        <AvatarFace config={config} size={size} name={name} />
      ) : (
      <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id={`av-${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop stopColor={palette[0]} />
            <stop offset="1" stopColor={palette[1]} />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill={`url(#av-${uid})`} />
        <circle cx="50" cy="12" r="14" fill="rgba(248,242,243,0.12)" />
        <circle cx="12" cy="54" r="16" fill="rgba(16,9,12,0.14)" />
        <Mascot variant={mascot} />
      </svg>
      )}
    </span>
    </span>
  );
}

/** Small crown chip shown next to VIP players' names. */
export function AdminBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#e54858]/60 bg-[#e54858]/15 px-1.5 py-px text-[9px] font-black tracking-wider text-[#ff8a94]" title="Admin">
      <Icon name="shield" size={10} /> ADMIN
    </span>
  );
}

export function VipBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-gold/50 bg-gold/15 px-1.5 py-px text-[9px] font-black tracking-wider text-gold" title="VIP">
      <Icon name="crown" size={10} /> VIP
    </span>
  );
}

// ------------------------------------------------------------------ rank

export function RankEmblem({ tier, size = 48 }: { tier?: RankTier; size?: number }) {
  const rank = tier ?? RANK_TIERS[0];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`rank-${rank.id}`} x1="12" y1="4" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor={rank.color} />
          <stop offset="1" stopColor="#211219" />
        </linearGradient>
      </defs>
      <path d="M32 3 55 11v18c0 14-10 24-23 30C19 53 9 43 9 29V11z" fill={`url(#rank-${rank.id})`} stroke={rank.color} strokeWidth="2" />
      <path d="M32 10.5 48.5 16v13c0 10-7 18-16.5 23C22.5 47 15.5 39 15.5 29V16z" fill="rgba(16,9,12,0.38)" stroke="rgba(248,242,243,0.25)" strokeWidth="1" />
      <path d="m32 20 3.6 7.4 8.1 1.1-5.9 5.7 1.5 8-7.3-3.9-7.3 3.9 1.5-8-5.9-5.7 8.1-1.1z" fill="#F8F2F3" opacity=".92" />
    </svg>
  );
}

export type GameThemeId = 'crimson' | 'ember' | 'rose' | 'ocean' | 'forest' | 'inferno' | 'frost' | 'aurora' | 'sakura';
export const GAME_THEMES: { id: GameThemeId; name: string; from: string; to: string; vip?: boolean }[] = [
  { id: 'crimson', name: 'Crimson', from: '#E54858', to: '#7A1020' },
  { id: 'ember', name: 'Ember', from: '#F59E5B', to: '#8A3A12' },
  { id: 'rose', name: 'Rose', from: '#F0A6FF', to: '#6F2C86' },
  { id: 'ocean', name: 'Ocean', from: '#38BDF8', to: '#075985' },
  { id: 'forest', name: 'Forest', from: '#4ADE80', to: '#14532D' },
  { id: 'inferno', name: 'Inferno', from: '#F97316', to: '#7F1D1D', vip: true },
  { id: 'frost', name: 'Frost', from: '#22D3EE', to: '#155E75' },
  { id: 'aurora', name: 'Aurora', from: '#2DD4BF', to: '#6D28D9', vip: true },
  { id: 'sakura', name: 'Sakura', from: '#F472B6', to: '#9D174D' },
];

export function LevelBadge({ level, size = 'md' }: { level: number; size?: 'sm' | 'md' }) {
  const rank = rankForLevel(level);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill font-display font-bold ${size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-xs'}`}
      style={{ background: `${rank.color}22`, color: rank.color, border: `1px solid ${rank.color}66` }}
      title={`Level ${level} · ${rank.name}`}
    >
      <RankEmblem tier={rank} size={size === 'sm' ? 14 : 17} /> <span className="hidden min-[420px]:inline">{rank.name}</span>
    </span>
  );
}

// ------------------------------------------------------------------ achievement

export function AchievementMedallion({ icon, unlocked = true, color = '#E54858', size = 64 }: { icon: IconName; unlocked?: boolean; color?: string; size?: number }) {
  return (
    <span
      className={`achievement-medallion relative inline-grid shrink-0 place-items-center rounded-full ${unlocked ? 'achievement-medallion-on' : ''}`}
      style={{
        width: size,
        height: size,
        background: unlocked
          ? `radial-gradient(circle at 30% 25%, ${color}55, #211219 70%)`
          : 'radial-gradient(circle at 30% 25%, #2a1620, #170c11 70%)',
        border: `1.5px solid ${unlocked ? color : '#40202B'}`,
        boxShadow: unlocked ? `0 0 28px -8px ${color}` : 'none',
      }}
    >
      <Icon name={unlocked ? icon : 'lock'} size={size * 0.42} className={unlocked ? 'text-cream' : 'text-muted'} />
      {unlocked && <span className="absolute inset-1.5 rounded-full border border-white/10" />}
    </span>
  );
}

// ------------------------------------------------------------------ buttons

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'text-white bg-[linear-gradient(135deg,#C93B50_0%,#A3162D_45%,#7A1020_100%)] border border-[#E54858]/40 shadow-[0_10px_30px_-12px_rgba(229,72,88,0.7),inset_0_1px_0_rgba(255,255,255,0.18)] hover:brightness-110 active:brightness-95',
  secondary:
    'text-cream bg-card/80 border border-line hover:border-accent/60 hover:bg-card-2',
  ghost: 'text-muted hover:text-cream hover:bg-white/5 border border-transparent',
  danger: 'text-white bg-danger/90 hover:bg-danger border border-white/10',
  gold: 'text-[#2b1a05] bg-[linear-gradient(135deg,#FFE3A3,#F5C66B_55%,#D99A32)] border border-[#F5C66B]/50 hover:brightness-105',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[13px] gap-1.5 rounded-xl',
  md: 'h-11 px-5 text-sm gap-2 rounded-xl',
  lg: 'h-13 px-7 text-[15px] gap-2.5 rounded-2xl',
};

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; icon?: IconName; iconRight?: IconName }) {
  return (
    <button
      className={`focus-ring inline-flex items-center justify-center font-semibold transition-all duration-200 disabled:pointer-events-none disabled:opacity-45 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} size={size === 'lg' ? 20 : 17} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === 'lg' ? 20 : 17} />}
    </button>
  );
}

export function IconButton({ name, label, className = '', size = 18, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { name: IconName; label: string; size?: number }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={`focus-ring inline-grid h-9 w-9 place-items-center rounded-xl border border-line/70 bg-card/60 text-muted transition hover:border-accent/50 hover:text-cream ${className}`}
      {...props}
    >
      <Icon name={name} size={size} />
    </button>
  );
}

// ------------------------------------------------------------------ surfaces

export function Card({ className = '', children, glow = false, id }: { className?: string; children: ReactNode; glow?: boolean; id?: string }) {
  return <div id={id} className={`card-surface ${glow ? 'shadow-glow' : ''} ${className}`}>{children}</div>;
}

export function Chip({ children, active = false, onClick, icon, className = '' }: { children: ReactNode; active?: boolean; onClick?: () => void; icon?: IconName; className?: string }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-pill border px-3 py-1.5 text-xs font-medium transition ${
        active
          ? 'border-accent/60 bg-accent/15 text-cream'
          : 'border-line bg-card/50 text-muted hover:border-accent/40 hover:text-cream'
      } ${className}`}
    >
      {icon && <Icon name={icon} size={13} />}
      {children}
    </Tag>
  );
}

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'success' | 'gold' | 'danger'; className?: string }) {
  const tones = {
    neutral: 'bg-white/5 text-muted border-line',
    accent: 'bg-accent/12 text-accent border-accent/35',
    success: 'bg-success/12 text-success border-success/35',
    gold: 'bg-gold/12 text-gold border-gold/35',
    danger: 'bg-danger/12 text-danger border-danger/35',
  };
  return <span className={`inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${tones[tone]} ${className}`}>{children}</span>;
}

const CONNECTION_STYLES = {
  live: { label: 'Live', box: 'border-success/35 bg-success/10 text-success', dot: 'bg-success animate-pulse-soft' },
  reconnecting: { label: 'Reconnecting', box: 'border-gold/35 bg-gold/10 text-gold', dot: 'bg-gold animate-pulse' },
  offline: { label: 'Offline', box: 'border-danger/35 bg-danger/10 text-danger', dot: 'bg-danger' },
  practice: { label: 'Practice', box: 'border-line bg-white/5 text-muted', dot: 'bg-muted' },
} as const;

/** Small live / reconnecting / offline indicator used in rooms and the lobby. */
export function ConnectionBadge({ status, className = '' }: { status: keyof typeof CONNECTION_STYLES; className?: string }) {
  const style = CONNECTION_STYLES[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-pill border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${style.box} ${className}`} role="status">
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}

export function Progress({ value, max = 100, className = '', tone = 'crimson' }: { value: number; max?: number; className?: string; tone?: 'crimson' | 'gold' | 'success' }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  const tones = {
    crimson: 'from-[#E54858] to-[#A3162D]',
    gold: 'from-[#FFE3A3] to-[#D99A32]',
    success: 'from-[#7ff0c8] to-[#2a9d78]',
  };
  return (
    <span className={`block h-2 w-full overflow-hidden rounded-pill bg-white/8 ${className}`}>
      <span className={`block h-full rounded-pill bg-gradient-to-r ${tones[tone]} transition-[width] duration-500`} style={{ width: `${pct}%` }} />
    </span>
  );
}

export function SectionTitle({ kicker, title, subtitle, align = 'start', action }: { kicker?: string; title: ReactNode; subtitle?: ReactNode; align?: 'start' | 'center'; action?: ReactNode }) {
  return (
    <div className={`flex flex-wrap items-end gap-4 ${align === 'center' ? 'flex-col items-center text-center' : 'justify-between'}`}>
      <div className={align === 'center' ? 'max-w-2xl' : ''}>
        {kicker && <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.24em] text-accent">{kicker}</p>}
        <h2 className="font-display text-2xl font-bold text-cream sm:text-3xl">{title}</h2>
        {subtitle && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Stat({ value, label, icon }: { value: ReactNode; label: string; icon?: IconName }) {
  return (
    <div className="flex items-center gap-3">
      {icon && <span className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-card/70 text-accent"><Icon name={icon} size={18} /></span>}
      <div>
        <div className="font-display text-lg font-bold leading-none text-cream">{value}</div>
        <div className="mt-1 text-[11px] uppercase tracking-wider text-muted">{label}</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ forms

export function Input({ label, hint, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{label}</span>}
      <input
        className={`focus-ring h-11 w-full rounded-xl border border-line bg-ink-2/70 px-3.5 text-sm text-cream placeholder:text-muted/50 transition focus:border-accent/60 ${className}`}
        {...props}
      />
      {hint && <span className="mt-1 block text-[11px] text-muted/80">{hint}</span>}
    </label>
  );
}

export function Select({ label, children, className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{label}</span>}
      <span className="relative block">
        <select
          className={`focus-ring h-11 w-full appearance-none rounded-xl border border-line bg-ink-2/70 px-3.5 pr-9 text-sm text-cream transition focus:border-accent/60 ${className}`}
          {...props}
        >
          {children}
        </select>
        <Icon name="chevronDown" size={15} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted" />
      </span>
    </label>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div>
        <div className="text-sm font-medium text-cream">{label}</div>
        {description && <div className="mt-0.5 text-xs text-muted">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`focus-ring relative h-6 w-11 shrink-0 rounded-pill border transition ${checked ? 'border-accent/50 bg-accent/80' : 'border-line bg-ink-2'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-cream shadow transition-all ${checked ? 'start-5.5' : 'start-0.5'}`} style={{ insetInlineStart: checked ? 22 : 2 }} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, className = '' }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={`inline-flex rounded-xl border border-line bg-ink-2/60 p-1 ${className}`}>
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          className={`focus-ring rounded-lg px-3 py-1.5 text-xs font-semibold transition ${value === option.value ? 'bg-crimson-2/60 text-cream shadow-sm' : 'text-muted hover:text-cream'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string; icon?: IconName }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line/70 pb-0">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={`relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs font-semibold transition ${value === tab.id ? 'text-cream' : 'text-muted hover:text-cream'}`}
        >
          {tab.icon && <Icon name={tab.icon} size={14} />}
          {tab.label}
          {value === tab.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ overlay

export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' };
  // Portal to <body>: a backdrop-filter ancestor (the sticky header) would
  // otherwise become the containing block and clip the dialog to the header.
  return createPortal(
    <div className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : 'Dialog'}
        className={`card-surface animate-pop my-4 flex w-full ${widths[size]} max-h-[calc(100dvh-2rem)] flex-col overflow-hidden`}
        onClick={(event) => event.stopPropagation()}
      >
        {title && (
          <div className="flex shrink-0 items-center justify-between gap-4 border-b border-line/70 px-5 py-4">
            <h3 className="font-display text-base font-bold">{title}</h3>
            <IconButton name="x" label="Close" onClick={onClose} />
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line/70 bg-card/95 px-5 py-4 backdrop-blur">{footer}</div>}
      </div>
    </div>
  , document.body);
}

export function EmptyState({ title, text, action, icon = 'pencil' }: { title: string; text?: string; action?: ReactNode; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="relative mb-4 grid h-16 w-16 place-items-center rounded-2xl border border-line bg-card/70 text-accent">
        <Icon name={icon} size={26} />
        <span className="absolute -inset-3 -z-10 rounded-full bg-accent/8 blur-xl" />
      </div>
      <h3 className="font-display text-base font-bold text-cream">{title}</h3>
      {text && <p className="mt-1.5 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ toasts

export interface AchievementCelebrationData {
  id: string;
  title: string;
  desc: string;
  icon: IconName;
  color: string;
  xp: number;
}

/** Center-screen celebration shown the moment an achievement unlocks. */
export function AchievementCelebration({ achievement, onClose }: { achievement: AchievementCelebrationData | null; onClose: () => void }) {
  const { tr } = useApp();
  // Stays open until the player presses the button to collect the XP.
  if (!achievement) return null;
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-label={`${tr('Achievement unlocked', 'Succès débloqué', 'تم فتح إنجاز')}: ${achievement.title}`}>
      <div className="card-surface animate-pop w-full max-w-sm overflow-hidden text-center shadow-glow" style={{ borderColor: `${achievement.color}88` }}>
        <div className="relative px-6 pb-6 pt-8">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40" style={{ background: `radial-gradient(60% 100% at 50% 0%, ${achievement.color}33, transparent 70%)` }} aria-hidden="true" />
          <p className="relative text-[11px] font-bold uppercase tracking-[0.28em] text-accent">{tr('Achievement unlocked', 'Succès débloqué', 'تم فتح إنجاز')}</p>
          <div className="relative mt-4 flex justify-center">
            <span className="animate-float-slow"><AchievementMedallion icon={achievement.icon} color={achievement.color} size={104} /></span>
          </div>
          <span className="absolute left-8 top-16 text-gold animate-float-slow" aria-hidden="true"><Icon name="sparkles" size={20} /></span>
          <span className="absolute right-8 top-24 text-accent animate-float" aria-hidden="true"><Icon name="star" size={18} /></span>
          <h2 className="relative mt-4 font-display text-2xl font-extrabold text-cream">{achievement.title}</h2>
          <p className="relative mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-muted">{achievement.desc}</p>
          <p className="relative mt-3 inline-flex items-center gap-1.5 rounded-pill border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-bold text-gold">
            <Icon name="sparkles" size={13} /> +{achievement.xp} XP
          </p>
          <Button className="relative mt-5 w-full" icon="check" onClick={onClose}>{tr('Awesome', 'Super', 'رائع')}</Button>
        </div>
      </div>
    </div>
  );
}

export function ToastViewport({ toasts }: { toasts: { id: number; text: string; tone: 'info' | 'success' | 'error' | 'gold' }[] }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex flex-col items-center gap-2 px-4">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`animate-slide-up pointer-events-auto flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm shadow-2xl backdrop-blur-md ${
            toast.tone === 'success'
              ? 'border-success/40 bg-[#12241d]/90 text-success'
              : toast.tone === 'gold'
                ? 'border-gold/60 bg-[#2a2110]/95 text-gold shadow-[0_0_24px_rgba(245,198,107,0.35)]'
                : toast.tone === 'error'
                  ? 'border-danger/40 bg-[#2a1116]/90 text-danger'
                  : 'border-line bg-card/95 text-cream'
          }`}
        >
          <Icon name={toast.tone === 'success' ? 'check' : toast.tone === 'gold' ? 'bell' : toast.tone === 'error' ? 'alert' : 'sparkles'} size={15} />
          {toast.text}
        </div>
      ))}
    </div>
  );
}
