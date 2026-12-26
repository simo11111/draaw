import { useMemo } from 'react';
import type { AvatarConfig } from '../store';

export const AVATAR_COLORS = ['#7A1020', '#A3162D', '#E54858', '#F59E5B', '#4F8EF7', '#47C98A', '#A78BFA', '#F2C86E', '#2EC4B6', '#FF7BAC', '#6C5CE7', '#F97316', '#1F2937', '#E5E7EB'];
export const EYE_OPTIONS = ['happy', 'round', 'wink', 'star', 'sleepy', 'spiral', 'heart', 'wink_smile', 'dizzy', 'sparkle'] as const;
export const MOUTH_OPTIONS = ['smile', 'grin', 'toothy', 'flat', 'o', 'tongue', 'cat', 'surprised', 'moustache_thin', 'moustache_thick', 'handlebar', 'moustache_beard', 'moustache_only'] as const;
export const ACCESSORY_OPTIONS = ['none', 'cap', 'glasses', 'crown', 'leaf', 'flower', 'headphones', 'star_glasses', 'party_hat', 'leaf_sprout'] as const;

export function randomAvatarConfig(): AvatarConfig {
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)]!;
  return { color: pick(AVATAR_COLORS), eyes: pick(EYE_OPTIONS), mouth: pick(MOUTH_OPTIONS), accessory: pick(ACCESSORY_OPTIONS) };
}

export function normalizeAvatarConfig(config?: Partial<AvatarConfig> | null): AvatarConfig {
  const color = AVATAR_COLORS.includes(config?.color ?? '') ? (config!.color as string) : AVATAR_COLORS[0];
  const eyes = (EYE_OPTIONS as readonly string[]).includes(config?.eyes ?? '') ? (config!.eyes as string) : 'happy';
  const mouth = (MOUTH_OPTIONS as readonly string[]).includes(config?.mouth ?? '') ? (config!.mouth as string) : 'smile';
  const accessory = (ACCESSORY_OPTIONS as readonly string[]).includes(config?.accessory ?? '') ? (config!.accessory as string) : 'none';
  return { color, eyes, mouth, accessory };
}

function Eyes({ kind }: { kind: string }) {
  const common = { stroke: '#2A1218', strokeWidth: 2.2, strokeLinecap: 'round' as const };
  switch (kind) {
    case 'round':
      return <g><circle cx="38" cy="44" r="4.5" fill="#2A1218" /><circle cx="62" cy="44" r="4.5" fill="#2A1218" /><circle cx="39.5" cy="42.5" r="1.5" fill="#fff" /><circle cx="63.5" cy="42.5" r="1.5" fill="#fff" /></g>;
    case 'wink':
      return <g><circle cx="38" cy="44" r="4.5" fill="#2A1218" /><circle cx="39.5" cy="42.5" r="1.5" fill="#fff" /><path d="M56 44 Q62 39 68 44" fill="none" {...common} /></g>;
    case 'wink_smile':
      return <g><path d="M32 45 Q38 39 44 45" fill="none" {...common} /><path d="M56 46 Q62 41 68 46" fill="none" {...common} /><path d="M58 42 l2-2" fill="none" {...common} /></g>;
    case 'star':
      return <g fill="#F2C86E" stroke="#D89B2B" strokeWidth="1"><path d="M38 38l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4L32.2 42l4-.6z" /><path d="M62 38l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4L56.2 42l4-.6z" /></g>;
    case 'sleepy':
      return <g fill="none" {...common}><path d="M32 45 Q38 48 44 45" /><path d="M56 45 Q62 48 68 45" /></g>;
    case 'spiral':
      return <g fill="none" stroke="#2A1218" strokeWidth="1.8"><path d="M38 40c3 0 4 2 4 4s-2 4-4 4-4-2-4-4 1-3 3-3" /><path d="M62 40c3 0 4 2 4 4s-2 4-4 4-4-2-4-4 1-3 3-3" /></g>;
    case 'dizzy':
      return <g fill="none" stroke="#2A1218" strokeWidth="1.8"><path d="M33 40 l10 8 M43 40 l-10 8" /><path d="M57 40 l10 8 M67 40 l-10 8" /></g>;
    case 'heart':
      return <g fill="#E54858"><path d="M38 40c-2.2-3.2-6.5-1.8-6.5 1.6 0 3 3.6 5 6.5 7.4 2.9-2.4 6.5-4.4 6.5-7.4 0-3.4-4.3-4.8-6.5-1.6z" /><path d="M62 40c-2.2-3.2-6.5-1.8-6.5 1.6 0 3 3.6 5 6.5 7.4 2.9-2.4 6.5-4.4 6.5-7.4 0-3.4-4.3-4.8-6.5-1.6z" /></g>;
    case 'sparkle':
      return <g><circle cx="38" cy="44" r="4.5" fill="#2A1218" /><circle cx="62" cy="44" r="4.5" fill="#2A1218" /><circle cx="39.5" cy="42.5" r="1.5" fill="#fff" /><circle cx="63.5" cy="42.5" r="1.5" fill="#fff" /><path d="M30 36 l2 0 0 2 0-2 2 0-2 0 0-2 0 2z" fill="#F2C86E" /><path d="M66 36 l2 0 0 2 0-2 2 0-2 0 0-2 0 2z" fill="#F2C86E" /></g>;
    default:
      return <g fill="none" {...common}><path d="M32 45 Q38 39 44 45" /><path d="M56 45 Q62 39 68 45" /></g>;
  }
}
function Mouth({ kind }: { kind: string }) {
  switch (kind) {
    case 'grin':
      return <path d="M36 58 Q50 70 64 58" fill="none" stroke="#2A1218" strokeWidth="2.4" strokeLinecap="round" />;
    case 'toothy':
      return <g><path d="M35 57 Q50 71 65 57 Z" fill="#fff7f7" stroke="#2A1218" strokeWidth="2" /><path d="M43 58v5M50 58v6M57 58v5" stroke="#E6CACA" strokeWidth="1.4" /></g>;
    case 'flat':
      return <path d="M40 61 H60" fill="none" stroke="#2A1218" strokeWidth="2.4" strokeLinecap="round" />;
    case 'o':
      return <ellipse cx="50" cy="62" rx="5" ry="6" fill="#5A1A24" stroke="#2A1218" strokeWidth="2" />;
    case 'surprised':
      return <g><ellipse cx="50" cy="62" rx="6" ry="7" fill="#5A1A24" stroke="#2A1218" strokeWidth="2" /><ellipse cx="50" cy="64" rx="3" ry="3" fill="#E86A7A" /></g>;
    case 'tongue':
      return <g><path d="M36 58 Q50 70 64 58" fill="none" stroke="#2A1218" strokeWidth="2.2" /><path d="M46 64 Q50 74 56 64 Q51 67 46 64Z" fill="#E86A7A" /></g>;
    case 'cat':
      return <g fill="none" stroke="#2A1218" strokeWidth="2.2" strokeLinecap="round"><path d="M44 60 L50 64 L56 60" /><path d="M50 64 L50 68" /><path d="M45 68 Q50 72 55 68" /></g>;
    case 'moustache_thin':
      return <g fill="none" stroke="#2A1218" strokeWidth="2" strokeLinecap="round"><path d="M38 61 Q50 67 62 61" /><path d="M42 58 Q50 62 58 58" /></g>;
    case 'moustache_thick':
      return <g><path d="M38 61 Q50 67 62 61" fill="none" stroke="#2A1218" strokeWidth="2.2" strokeLinecap="round" /><path d="M50 60 C44 60 40 56 34 58 C40 62 44 66 50 64 C56 66 60 62 66 58 C60 56 56 60 50 60Z" fill="#2A1218" /></g>;
    case 'handlebar':
      return <g fill="none" stroke="#2A1218" strokeWidth="2.4" strokeLinecap="round"><path d="M38 61 Q50 67 62 61" /><path d="M34 58 C38 55 42 60 50 60 C58 60 62 55 66 58" /><path d="M34 58 C32 60 33 63 36 62" /><path d="M66 58 C68 60 67 63 64 62" /></g>;
    case 'moustache_beard':
      return <g><path d="M38 60 Q50 66 62 60" fill="none" stroke="#2A1218" strokeWidth="2.2" strokeLinecap="round" /><path d="M50 59 C44 59 40 56 35 58 C41 62 45 65 50 63 C55 65 59 62 65 58 C60 56 56 59 50 59Z" fill="#2A1218" /><path d="M44 68 Q50 76 56 68 Q50 72 44 68Z" fill="#2A1218" opacity="0.9" /></g>;
    case 'moustache_only':
      return <g><path d="M50 60 C44 60 39 56 33 58 C40 63 45 66 50 64 C55 66 60 63 67 58 C61 56 56 60 50 60Z" fill="#2A1218" /><path d="M42 67 H58" stroke="#2A1218" strokeWidth="2" strokeLinecap="round" /></g>;
    default:
      return <path d="M38 60 Q50 67 62 60" fill="none" stroke="#2A1218" strokeWidth="2.4" strokeLinecap="round" />;
  }
}
function Accessory({ kind }: { kind: string }) {
  switch (kind) {
    case 'cap':
      return <g><path d="M25 34 C30 18 70 18 75 34" fill="#1E1A22" /><rect x="20" y="32" width="60" height="7" rx="3.5" fill="#1E1A22" /><rect x="62" y="34" width="18" height="5" rx="2.5" fill="#E54858" /></g>;
    case 'glasses':
      return <g fill="none" stroke="#1E1A22" strokeWidth="2.2"><circle cx="38" cy="44" r="8" /><circle cx="62" cy="44" r="8" /><path d="M46 44h8M30 44h-4M70 44h4" /></g>;
    case 'crown':
      return <g><path d="M30 30 L36 16 L50 28 L64 16 L70 30 Z" fill="#F2C86E" stroke="#C9962A" strokeWidth="2" /><circle cx="36" cy="16" r="2" fill="#E54858" /><circle cx="50" cy="26" r="2" fill="#E54858" /><circle cx="64" cy="16" r="2" fill="#E54858" /></g>;
    case 'leaf':
      return <g><path d="M64 14 C78 14 82 28 70 36 C58 30 54 22 64 14Z" fill="#47C98A" /><path d="M64 18 C66 24 68 28 70 34" stroke="#2E8A5E" strokeWidth="1.5" fill="none" /></g>;
    case 'leaf_sprout':
      return <g><path d="M50 18 C50 10 58 6 64 8 C62 14 58 18 50 18Z" fill="#47C98A" /><path d="M50 18 C50 10 42 6 36 8 C38 14 42 18 50 18Z" fill="#6EE7A8" /><path d="M50 18 L50 30" stroke="#2E8A5E" strokeWidth="2" strokeLinecap="round" /></g>;
    case 'flower':
      return <g><circle cx="72" cy="24" r="4" fill="#FF7BAC" /><circle cx="78" cy="28" r="4" fill="#FFB3D1" /><circle cx="72" cy="32" r="4" fill="#FF7BAC" /><circle cx="66" cy="28" r="4" fill="#FFB3D1" /><circle cx="72" cy="28" r="2.5" fill="#F2C86E" /></g>;
    case 'headphones':
      return <g fill="none" stroke="#1E1A22" strokeWidth="3"><path d="M24 50 C24 28 30 20 50 20 C70 20 76 28 76 50" /><rect x="18" y="44" width="10" height="14" rx="4" fill="#1E1A22" stroke="none" /><rect x="72" y="44" width="10" height="14" rx="4" fill="#1E1A22" stroke="none" /></g>;
    case 'star_glasses':
      return <g fill="#F2C86E" stroke="#C9962A" strokeWidth="1.5"><path d="M38 38l2 4 4.5.6-3.2 3.1.8 4.3-4.1-2.1-4.1 2.1.8-4.3-3.2-3.1 4.5-.6z" /><path d="M62 38l2 4 4.5.6-3.2 3.1.8 4.3-4.1-2.1-4.1 2.1.8-4.3-3.2-3.1 4.5-.6z" /><path d="M43 44h14" fill="none" stroke="#1E1A22" strokeWidth="2" /></g>;
    case 'party_hat':
      return <g><path d="M50 8 L68 32 L32 32 Z" fill="#E54858" stroke="#A3162D" strokeWidth="2" /><circle cx="50" cy="8" r="3" fill="#F2C86E" /><path d="M40 24h20M36 28h28" stroke="#F8F2F3" strokeWidth="2" /></g>;
    default:
      return null;
  }
}

export function AvatarFace({ config, size = 96, className = '', name }: { config?: Partial<AvatarConfig> | null; size?: number; className?: string; name?: string }) {
  const c = useMemo(() => normalizeAvatarConfig(config), [config]);
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  const gid = `bg-${c.color.replace('#', '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} role="img" aria-label={name ?? 'Avatar'}>
      <defs>
        <radialGradient id={gid} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.15" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill={c.color} />
      <circle cx="50" cy="50" r="48" fill={`url(#${gid})`} />
      <ellipse cx="50" cy="56" rx="26" ry="24" fill="#FBE3D8" />
      <Eyes kind={c.eyes} />
      <Mouth kind={c.mouth} />
      <Accessory kind={c.accessory} />
      <text x="50" y="92" textAnchor="middle" fontSize="10" fill="rgba(255,255,255,0.55)" fontWeight="700">{initial}</text>
    </svg>
  );
}
