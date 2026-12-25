/**
 * Avatar identity helpers shared by every screen.
 *
 * A player has three layers, in priority order:
 *  1. an uploaded photo (`avatarUrl`) - always wins when present,
 *  2. a mascot seed (`avatar`) drawn on a chosen background colour,
 *  3. the same mascot on a colour hashed from the seed ("auto").
 * Centralising the choice here is what keeps the header, profile, chat,
 * rooms, rankings and friends all showing the same picture.
 */

export const AVATAR_SEEDS = [
  'fox', 'cat', 'owl', 'ghost', 'robot', 'blob', 'frog', 'lion',
  'panda', 'tiger', 'penguin', 'bear', 'unicorn', 'dragon', 'koala', 'whale',
  'pig', 'bee', 'monkey', 'squid',
] as const;

export type AvatarSeedId = (typeof AVATAR_SEEDS)[number];

export interface AvatarBackground {
  id: string;
  label: string;
  from: string;
  to: string;
}

/** `auto` keeps the per-seed hashed colours; every other id is a user choice. */
export const AVATAR_BACKGROUNDS: AvatarBackground[] = [
  { id: 'auto', label: 'Auto', from: '#E54858', to: '#7A1020' },
  { id: 'crimson', label: 'Crimson', from: '#E54858', to: '#7A1020' },
  { id: 'amber', label: 'Amber', from: '#F5C66B', to: '#A35B16' },
  { id: 'emerald', label: 'Emerald', from: '#4FD1A1', to: '#1E6B52' },
  { id: 'ocean', label: 'Ocean', from: '#8FC9FF', to: '#2A4E85' },
  { id: 'violet', label: 'Violet', from: '#F0A6FF', to: '#6F2C86' },
  { id: 'ember', label: 'Ember', from: '#FF9A76', to: '#8C3425' },
  { id: 'teal', label: 'Teal', from: '#7FE3D2', to: '#1F6E63' },
  { id: 'graphite', label: 'Graphite', from: '#C7C9D1', to: '#4A4F63' },
  { id: 'midnight', label: 'Midnight', from: '#7C8CF8', to: '#232B5E' },
];

const AUTO_PALETTES: [string, string][] = AVATAR_BACKGROUNDS.slice(1).map((bg) => [bg.from, bg.to]);

export function isImageUrl(value: string | undefined | null): boolean {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

function hashString(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h;
}

/** The uploaded photo to render, if any. An uploaded photo always wins. */
export function resolveAvatarImage(
  seed: string | undefined | null,
  imageUrl?: string | null,
): string | undefined {
  if (isImageUrl(imageUrl)) return (imageUrl as string).trim();
  if (isImageUrl(seed)) return (seed as string).trim();
  return undefined;
}

/** Any object shaped like a profile can be resolved the same way. */
export function profileAvatarImage(player: {
  avatar?: string | null;
  avatarUrl?: string | null;
  avatar_url?: string | null;
}): string | undefined {
  return resolveAvatarImage(player.avatar, player.avatarUrl ?? player.avatar_url);
}

/** Background gradient colours for a mascot tile. */
export function avatarPalette(seed: string, background?: string | null): [string, string] {
  const chosen = AVATAR_BACKGROUNDS.find((bg) => bg.id === background && bg.id !== 'auto');
  if (chosen) return [chosen.from, chosen.to];
  return AUTO_PALETTES[hashString(seed) % AUTO_PALETTES.length];
}

export function avatarSeedOrHash(seed: string): AvatarSeedId {
  return (AVATAR_SEEDS as readonly string[]).includes(seed)
    ? (seed as AvatarSeedId)
    : AVATAR_SEEDS[hashString(seed) % AVATAR_SEEDS.length];
}

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 16;
/** Username rule for first-visit onboarding and guest profiles. */
export const USERNAME_PATTERN = /^[a-z0-9_]{3,16}$/;

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export type UsernameProblem = 'empty' | 'short' | 'long' | 'chars' | null;

export function usernameProblem(value: string): UsernameProblem {
  const clean = normalizeUsername(value);
  if (!clean) return 'empty';
  if (clean.length < USERNAME_MIN_LENGTH) return 'short';
  if (clean.length > USERNAME_MAX_LENGTH) return 'long';
  if (!/^[a-z0-9_]+$/.test(clean)) return 'chars';
  return null;
}

/** True when this profile is the signed-in player's own profile. */
export function isOwnProfile(
  subject: { id?: string | null; username?: string | null } | null | undefined,
  me: { id?: string | null; username?: string | null } | null | undefined,
): boolean {
  if (!subject || !me) return false;
  if (subject.id && me.id && subject.id === me.id) return true;
  return Boolean(
    subject.username && me.username && subject.username.toLowerCase() === me.username.toLowerCase(),
  );
}
