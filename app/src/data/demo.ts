import type { IconName } from '../components/ui';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  icon: IconName;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  xp: number;
  color: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-game', title: 'First Game', desc: 'Play your very first match in MIMO DRAW.', icon: 'play', rarity: 'common', xp: 50, color: '#4FD1A1' },
  { id: 'first-win', title: 'First Victory', desc: 'Finish a match in first place.', icon: 'trophy', rarity: 'common', xp: 100, color: '#F5C66B' },
  { id: 'perfect-round', title: 'Perfect Round', desc: 'Guess every word in a round without a miss.', icon: 'star', rarity: 'rare', xp: 150, color: '#8FC9FF' },
  { id: 'fast-guesser', title: 'Fast Guesser', desc: 'Guess a word in under five seconds.', icon: 'lightbulb', rarity: 'rare', xp: 120, color: '#F0A6FF' },
  { id: 'master-artist', title: 'Master Artist', desc: 'Earn 150 drawer points in a single round.', icon: 'palette', rarity: 'epic', xp: 200, color: '#E54858' },
  { id: 'winning-streak', title: 'Winning Streak', desc: 'Win three matches in a row.', icon: 'crown', rarity: 'epic', xp: 250, color: '#F5C66B' },
  { id: 'social-player', title: 'Social Player', desc: 'Add five friends to your circle.', icon: 'users', rarity: 'common', xp: 80, color: '#7FE3D2' },
  { id: 'daily-player', title: 'Daily Player', desc: 'Play on three different days.', icon: 'clock', rarity: 'common', xp: 60, color: '#C7C9D1' },
  { id: 'tournament-champion', title: 'Tournament Champion', desc: 'Reach 25 total victories.', icon: 'medal', rarity: 'legendary', xp: 500, color: '#E54858' },
  { id: 'polyglot', title: 'Polyglot', desc: 'Play in English, French and Arabic rooms.', icon: 'globe', rarity: 'rare', xp: 140, color: '#8FC9FF' },
  { id: 'host-most', title: 'Host With The Most', desc: 'Host ten rooms of your own.', icon: 'door', rarity: 'rare', xp: 110, color: '#7FE3D2' },
  { id: 'night-owl', title: 'Night Owl', desc: 'Draw past midnight and still guess right.', icon: 'moon', rarity: 'common', xp: 70, color: '#F0A6FF' },
  { id: 'sharp-eye', title: 'Sharp Eye', desc: 'Guess at least 3 words in one match.', icon: 'star', rarity: 'rare', xp: 120, color: '#8FC9FF' },
  { id: 'team-artist', title: 'Team Artist', desc: 'Help at least 4 players guess your drawings in a match.', icon: 'palette', rarity: 'rare', xp: 150, color: '#E54858' },
  { id: 'podium', title: 'Podium Finish', desc: 'Finish in the top 3 of a match.', icon: 'medal', rarity: 'common', xp: 80, color: '#F5C66B' },
  { id: 'sharpshooter', title: 'Sharpshooter', desc: 'Guess 8 words correctly in one match.', icon: 'sparkles', rarity: 'epic', xp: 220, color: '#FF9A76' },
  { id: 'hot-streak', title: 'Hot Streak', desc: 'Win 5 matches in a row.', icon: 'crown', rarity: 'epic', xp: 300, color: '#FF9A76' },
  { id: 'marathon', title: 'Marathon Player', desc: 'Play 25 matches in total.', icon: 'clock', rarity: 'rare', xp: 180, color: '#7FE3D2' },
  { id: 'big-score', title: 'Big Score', desc: 'Score 1,000 points in a single match.', icon: 'trophy', rarity: 'epic', xp: 250, color: '#F5C66B' },
  { id: 'regular-player', title: 'Regular Player', desc: 'Play 10 matches in total.', icon: 'play', rarity: 'common', xp: 100, color: '#4FD1A1' },
  { id: 'champion-10', title: 'Ten-Time Champion', desc: 'Win 10 matches in total.', icon: 'trophy', rarity: 'rare', xp: 200, color: '#F5C66B' },
  { id: 'high-scorer', title: 'High Scorer', desc: 'Score 500 points in a single match.', icon: 'star', rarity: 'rare', xp: 150, color: '#FF9A76' },
  { id: 'point-collector', title: 'Point Collector', desc: 'Reach 5,000 lifetime points.', icon: 'sparkles', rarity: 'epic', xp: 250, color: '#F5C66B' },
  { id: 'streak-master', title: 'Streak Master', desc: 'Reach a 5-match winning streak at any time.', icon: 'medal', rarity: 'epic', xp: 280, color: '#FF9A76' },
  { id: 'first-drawing', title: 'First Drawing', desc: 'Help players guess one of your drawings.', icon: 'pencil', rarity: 'common', xp: 60, color: '#8FC9FF' },
] as AchievementDef[];

/** Localized achievement names/descriptions: [title, desc] per language. */
export const ACHIEVEMENT_TEXT: Record<string, { fr: [string, string]; ar: [string, string] }> = {
  'first-game': { fr: ['Première partie', 'Jouez votre toute première partie sur MIMO DRAW.'], ar: ['أول مباراة', 'العب أول مباراة لك في MIMO DRAW.'] },
  'first-win': { fr: ['Première victoire', 'Terminez une partie en première place.'], ar: ['أول فوز', 'أنهِ مباراة في المرتبة الأولى.'] },
  'perfect-round': { fr: ['Manche parfaite', 'Devinez tous les mots d’une manche sans erreur.'], ar: ['جولة مثالية', 'خمّن كل كلمات جولة دون أي خطأ.'] },
  'fast-guesser': { fr: ['Rapide', 'Devinez un mot en moins de cinq secondes.'], ar: ['سريع التخمين', 'خمّن كلمة في أقل من خمس ثوانٍ.'] },
  'master-artist': { fr: ['Artiste maître', 'Gagnez 150 points de dessinateur en une manche.'], ar: ['فنان محترف', 'اكسب 150 نقطة رسام في جولة واحدة.'] },
  'winning-streak': { fr: ['Série de victoires', 'Gagnez trois parties de suite.'], ar: ['سلسلة انتصارات', 'افُز بثلاث مباريات متتالية.'] },
  'social-player': { fr: ['Joueur social', 'Ajoutez cinq amis à votre cercle.'], ar: ['لاعب اجتماعي', 'أضف خمسة أصدقاء إلى دائرتك.'] },
  'daily-player': { fr: ['Joueur quotidien', 'Jouez sur trois jours différents.'], ar: ['لاعب يومي', 'العب في ثلاثة أيام مختلفة.'] },
  'tournament-champion': { fr: ['Champion de tournois', 'Atteignez 25 victoires au total.'], ar: ['بطل البطولات', 'حقق 25 انتصاراً إجمالاً.'] },
  'polyglot': { fr: ['Polyglotte', 'Jouez dans des salons anglais, français et arabes.'], ar: ['متعدد اللغات', 'العب في غرف إنجليزية وفرنسية وعربية.'] },
  'host-most': { fr: ['Hôte en chef', 'Créez dix de vos propres salons.'], ar: ['أفضل مضيف', 'استضف عشر غرف خاصة بك.'] },
  'night-owl': { fr: ['Oiseau de nuit', 'Dessinez après minuit et devinez juste.'], ar: ['ساهر الليل', 'ارسم بعد منتصف الليل وخمّن صائباً.'] },
  'sharp-eye': { fr: ['Œil vif', 'Devinez au moins 3 mots en une partie.'], ar: ['عين حادة', 'خمّن 3 كلمات على الأقل في مباراة واحدة.'] },
  'team-artist': { fr: ['Artiste d’équipe', 'Aidez au moins 4 joueurs à trouver vos dessins.'], ar: ['فنان الفريق', 'ساعد 4 لاعبين على الأقل في تخمين رسوماتك.'] },
  'podium': { fr: ['Sur le podium', 'Terminez dans le top 3 d’une partie.'], ar: ['على المنصة', 'أنهِ مباراة ضمن الثلاثة الأوائل.'] },
  'sharpshooter': { fr: ['Tireur d’élite', 'Devinez 8 mots correctement en une partie.'], ar: ['القناص', 'خمّن 8 كلمات بشكل صحيح في مباراة واحدة.'] },
  'hot-streak': { fr: ['Série brûlante', 'Gagnez 5 parties d’affilée.'], ar: ['سلسلة ساخنة', 'اربح 5 مباريات متتالية.'] },
  'marathon': { fr: ['Marathonien', 'Jouez 25 parties au total.'], ar: ['لاعب الماراثون', 'العب 25 مباراة في المجموع.'] },
  'big-score': { fr: ['Gros score', 'Marquez 1 000 points en une seule partie.'], ar: ['نتيجة كبيرة', 'سجّل 1,000 نقطة في مباراة واحدة.'] },
  'regular-player': { fr: ['Joueur régulier', 'Jouez 10 parties au total.'], ar: ['لاعب منتظم', 'العب 10 مباريات في المجموع.'] },
  'champion-10': { fr: ['Champion x10', 'Gagnez 10 parties au total.'], ar: ['بطل ×10', 'اربح 10 مباريات في المجموع.'] },
  'high-scorer': { fr: ['Grand scoreur', 'Marquez 500 points en une seule partie.'], ar: ['هداف كبير', 'سجّل 500 نقطة في مباراة واحدة.'] },
  'point-collector': { fr: ['Collectionneur de points', 'Atteignez 5 000 points au total.'], ar: ['جامع النقاط', 'اجمع 5,000 نقطة في المجموع.'] },
  'streak-master': { fr: ['Maître de la série', 'Atteignez une série de 5 victoires.'], ar: ['سيد السلاسل', 'حقق سلسلة 5 انتصارات في أي وقت.'] },
  'first-drawing': { fr: ['Premier dessin', 'Aidez des joueurs à deviner un de vos dessins.'], ar: ['أول رسمة', 'ساعد لاعبين على تخمين إحدى رسوماتك.'] },
};

export function achievementText(def: AchievementDef, lang: string): { title: string; desc: string } {
  const localized = ACHIEVEMENT_TEXT[def.id];
  if (!localized) return { title: def.title, desc: def.desc };
  if (lang === 'fr') return { title: localized.fr[0], desc: localized.fr[1] };
  if (lang === 'ar' || lang === 'ary') return { title: localized.ar[0], desc: localized.ar[1] };
  return { title: def.title, desc: def.desc };
}

export interface LadderPlayer {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string | null;
  avatarConfig?: { color: string; eyes: string; mouth: string; accessory: string } | null;
  isVip?: boolean;
  vipFrame?: string;
  role?: string;
  country: string;
  level: number;
  xp: number;
  wins: number;
  points: number;
  trend: number;
}

export const LADDER: LadderPlayer[] = [
  { id: 'l1', username: 'inkqueen', displayName: 'Ines Belkacem', avatar: 'cat', country: 'MA', level: 42, xp: 20840, wins: 188, points: 98240, trend: 2 },
  { id: 'l2', username: 'doodleshark', displayName: 'Théo Marchand', avatar: 'ghost', country: 'FR', level: 39, xp: 19220, wins: 171, points: 94120, trend: -1 },
  { id: 'l3', username: 'qalam', displayName: 'Yara Mansour', avatar: 'owl', country: 'AE', level: 37, xp: 18110, wins: 164, points: 90380, trend: 1 },
  { id: 'l4', username: 'pixelmomo', displayName: 'Momo Takahashi', avatar: 'robot', country: 'JP', level: 34, xp: 16780, wins: 149, points: 84200, trend: 3 },
  { id: 'l5', username: 'sardine', displayName: 'Sofia Costa', avatar: 'blob', country: 'BR', level: 31, xp: 15330, wins: 137, points: 79810, trend: -2 },
  { id: 'l6', username: 'wahbi', displayName: 'Wahbi Nouri', avatar: 'lion', country: 'TN', level: 29, xp: 14420, wins: 129, points: 76540, trend: 0 },
  { id: 'l7', username: 'nordvane', displayName: 'Elin Sørensen', avatar: 'frog', country: 'DK', level: 27, xp: 13280, wins: 118, points: 72190, trend: 4 },
  { id: 'l8', username: 'zaid', displayName: 'Zaid Haddad', avatar: 'fox', country: 'AE', level: 15, xp: 7460, wins: 42, points: 31240, trend: 1 },
  { id: 'l9', username: 'lumi', displayName: 'Lumi Sato', avatar: 'ghost', country: 'JP', level: 24, xp: 11890, wins: 96, points: 63120, trend: -3 },
  { id: 'l10', username: 'kito', displayName: 'Kito Benali', avatar: 'cat', country: 'MA', level: 9, xp: 4230, wins: 18, points: 12480, trend: 2 },
  { id: 'l11', username: 'mina', displayName: 'Mina Costa', avatar: 'blob', country: 'BR', level: 7, xp: 3310, wins: 11, points: 9420, trend: 0 },
  { id: 'l12', username: 'wren', displayName: 'Wren Okafor', avatar: 'fox', country: 'NG', level: 16, xp: 7920, wins: 38, points: 28110, trend: 1 },
];

export interface DemoRoom {
  code: string;
  name: string;
  host: string;
  hostAvatar: string;
  language: 'en' | 'fr' | 'ar' | 'ary';
  players: number;
  maxPlayers: number;
  pointsGoal: number;
  roundSeconds: number;
  tags: string[];
  private?: boolean;
  /** Live phase from the server directory (absent for demo rooms). */
  phase?: string;
}

export const DEMO_ROOMS: DemoRoom[] = [
  { code: 'K7M2QX', name: 'Crimson Canvas', host: 'inkqueen', hostAvatar: 'cat', language: 'en', players: 8, maxPlayers: 20, pointsGoal: 300, roundSeconds: 80, tags: ['animals', 'food'] },
  { code: 'DARJ4', name: 'Darija Nights', host: 'kito', hostAvatar: 'fox', language: 'ary', players: 6, maxPlayers: 16, pointsGoal: 300, roundSeconds: 75, tags: ['food', 'places'] },
  { code: 'PARIS9', name: 'Nuit à Paris', host: 'doodleshark', hostAvatar: 'ghost', language: 'fr', players: 5, maxPlayers: 20, pointsGoal: 500, roundSeconds: 60, tags: ['culture'] },
  { code: 'FAN6AR', name: 'دار الفن', host: 'qalam', hostAvatar: 'owl', language: 'ar', players: 12, maxPlayers: 20, pointsGoal: 300, roundSeconds: 90, tags: ['places', 'nature'] },
  { code: 'RUSH45', name: 'Quickdraw Rush', host: 'pixelmomo', hostAvatar: 'robot', language: 'en', players: 3, maxPlayers: 10, pointsGoal: 200, roundSeconds: 45, tags: ['sports'] },
  { code: 'SIP77', name: 'Sketch & Sip', host: 'sardine', hostAvatar: 'blob', language: 'fr', players: 14, maxPlayers: 20, pointsGoal: 500, roundSeconds: 70, tags: ['objects'] },
];

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  email: string;
  role: 'player' | 'moderator' | 'admin';
  status: 'active' | 'suspended' | 'banned' | 'deleted';
  level: number;
  matches: number;
  reports: number;
  openReports?: number;
  isVip?: boolean;
  vipUntil?: string | null;
  joined: string;
  lastActive: string;
  authProvider?: string;
  lastSignInAt?: string | null;
}

export const ADMIN_USERS: AdminUser[] = [
  { id: 'u1', username: 'inkqueen', displayName: 'Ines Belkacem', avatar: 'cat', email: 'ines@example.com', role: 'player', status: 'active', level: 42, matches: 812, reports: 0, joined: '2025-01-12', lastActive: '2m ago' },
  { id: 'u2', username: 'spamking', displayName: 'Spam King', avatar: 'robot', email: 'spam@example.com', role: 'player', status: 'banned', level: 3, matches: 14, reports: 9, joined: '2026-11-02', lastActive: '3d ago' },
  { id: 'u3', username: 'doodleshark', displayName: 'Théo Marchand', avatar: 'ghost', email: 'theo@example.com', role: 'moderator', status: 'active', level: 39, matches: 640, reports: 0, joined: '2025-02-08', lastActive: '18m ago' },
  { id: 'u4', username: 'trollface', displayName: 'Troll Face', avatar: 'frog', email: 'troll@example.com', role: 'player', status: 'suspended', level: 6, matches: 51, reports: 4, joined: '2026-06-19', lastActive: '1d ago' },
  { id: 'u5', username: 'qalam', displayName: 'Yara Mansour', avatar: 'owl', email: 'yara@example.com', role: 'admin', status: 'active', level: 37, matches: 566, reports: 0, joined: '2025-01-02', lastActive: '5m ago' },
  { id: 'u6', username: 'newbie42', displayName: 'Sam Petit', avatar: 'blob', email: 'sam@example.com', role: 'player', status: 'active', level: 2, matches: 7, reports: 0, joined: '2026-12-18', lastActive: '1h ago' },
];

export interface AdminReport {
  id: string;
  reporter: string;
  target: string;
  reason: string;
  room: string;
  status: 'open' | 'resolved' | 'dismissed';
  created: string;
}

export const ADMIN_REPORTS: AdminReport[] = [
  { id: 'rep_101', reporter: 'nova', target: 'spamking', reason: 'Harassment in chat', room: 'Crimson Canvas', status: 'open', created: '12m ago' },
  { id: 'rep_102', reporter: 'lumi', target: 'trollface', reason: 'Drawing inappropriate content', room: 'Nuit à Paris', status: 'open', created: '48m ago' },
  { id: 'rep_103', reporter: 'zaid', target: 'spamking', reason: 'Spamming the guess box', room: 'Darija Nights', status: 'open', created: '2h ago' },
  { id: 'rep_104', reporter: 'mina', target: 'newbie42', reason: 'Offensive username', room: 'Sketch & Sip', status: 'resolved', created: '1d ago' },
  { id: 'rep_105', reporter: 'kito', target: 'trollface', reason: 'Leaking answers', room: 'Quickdraw Rush', status: 'dismissed', created: '2d ago' },
];

export const ADMIN_AUDIT = [
  { id: 'a1', actor: 'qalam', action: 'Banned user spamking', at: '10:42', tone: 'danger' as const },
  { id: 'a2', actor: 'qalam', action: 'Approved word pack “Moroccan Street Food”', at: '10:18', tone: 'success' as const },
  { id: 'a3', actor: 'doodleshark', action: 'Suspended user trollface for 3 days', at: '09:51', tone: 'warn' as const },
  { id: 'a4', actor: 'system', action: 'Daily room cleanup completed (0 stale rooms)', at: '06:00', tone: 'neutral' as const },
  { id: 'a5', actor: 'qalam', action: 'Updated round timer limit to 180s', at: 'Yesterday', tone: 'neutral' as const },
];

export const GAME_STATS = [
  { label: 'Drawings today', value: '48,210' },
  { label: 'Rooms open now', value: '1,284' },
  { label: 'Players online', value: '9,431' },
  { label: 'Languages', value: '4' },
];
