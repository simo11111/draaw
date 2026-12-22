import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { Avatar, Badge, Button, Chip, Icon, LevelBadge, Progress, RankEmblem, SectionTitle } from '../components/ui';
import { HeroArt, RoomDoodle } from '../components/Art';
import { ACHIEVEMENTS, DEMO_ROOMS, LADDER, type LadderPlayer } from '../data/demo';
import { rankForLevel } from '../store';
import { isSupabaseConfigured } from '../config';
import { fetchLeaderboard } from '../lib/supabase';

const HERO_STATS = [
  { label: 'Word languages', value: '4' },
  { label: 'Players per room', value: '20' },
  { label: 'Downloads', value: '0' },
  { label: 'Price', value: 'Free' },
];

export function Landing() {
  const { tr, go, profile } = useApp();
  const [liveLadder, setLiveLadder] = useState<LadderPlayer[] | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    void fetchLeaderboard('global', 8).then((rows) => {
      if (cancelled || !rows) return;
      setLiveLadder(
        rows.map((row) => ({
          id: row.user_id,
          username: row.profiles?.username ?? 'player',
          displayName: row.profiles?.display_name ?? 'Player',
          avatar: row.profiles?.avatar_seed ?? 'fox',
          country: row.profiles?.country ?? row.country ?? '',
          level: row.profiles?.level ?? 1,
          xp: row.profiles?.xp ?? 0,
          wins: row.wins,
          points: row.points,
          trend: (row.previous_rank ?? row.rank ?? 0) - (row.rank ?? 0),
        })),
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Never present sample names as real competitors once Supabase is connected.
  const ladder = liveLadder ?? (isSupabaseConfigured ? [] : LADDER);
  const featuredPlayers = ladder.length >= 6 ? ladder.slice(3, 6) : ladder.slice(0, 3);

  return (
    <div className="overflow-x-clip">
      {/* ------------------------------------------------------------ hero */}
      <section className="relative">
        <div className="container-page grid items-center gap-12 pb-14 pt-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:pb-20 lg:pt-20">
          <div className="relative z-10">
            <span className="inline-flex items-center gap-2 rounded-pill border border-accent/30 bg-accent/8 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-accent" />
              </span>
              {tr('Multiplayer drawing party', 'La fête du dessin multijoueur', 'حفلة الرسم الجماعية')}
            </span>

            <h1 className="mt-5 font-display text-[2.6rem] font-extrabold leading-[1.02] tracking-tight sm:text-6xl lg:text-[3.9rem]">
              {tr('Draw wild.', 'Dessinez fou.', 'ارسم بجنون.')}
              <br />
              {tr('Guess fast.', 'Devinez vite.', 'خمّن بسرعة.')}
              <br />
              <span className="text-gradient">{tr('Laugh together.', 'Riez ensemble.', 'اضحكوا معًا.')}</span>
            </h1>

            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-muted sm:text-base">
              {tr(
                'One canvas, up to 20 friends and a ticking clock. Sketch a secret word, watch the guesses fly in, and climb the crimson ranks - in English, French, Arabic or Darija.',
                'Une toile, jusqu’à 20 amis et un chrono. Dessinez un mot secret, regardez les réponses fuser et grimpez dans les rangs écarlates - en anglais, français, arabe ou darija.',
                'لوحة واحدة، حتى 20 صديقًا ومؤقت يعدّ. ارسم كلمة سرّية، شاهد التخمينات تتوالى، واصعد في الرتب القرمزية - بالإنجليزية أو الفرنسية أو العربية أو الدارجة.',
              )}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button size="lg" icon="play" onClick={() => go('/lobby')}>
                {tr('Play now', 'Jouer maintenant', 'العب الآن')}
              </Button>
              <Button size="lg" variant="secondary" icon="plus" onClick={() => go('/create')}>
                {tr('Create room', 'Créer un salon', 'إنشاء غرفة')}
              </Button>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <div className="flex -space-x-2.5">
                {['cat', 'ghost', 'owl', 'robot', 'blob'].map((seed) => (
                  <Avatar key={seed} seed={seed} size={30} className="ring-2 ring-ink" />
                ))}
              </div>
              <div className="text-xs text-muted">
                <span className="inline-flex items-center gap-1.5 font-semibold text-cream">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" /> {tr('Up to 20', 'Jusqu’à 20', 'حتى 20')}
                </span>{' '}
                {tr('players in one room', 'joueurs dans un salon', 'لاعبًا في الغرفة الواحدة')}
              </div>
            </div>
          </div>

          <div className="relative z-0">
            <HeroArt />
          </div>
        </div>

        <div className="container-page">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line/70 sm:grid-cols-4">
            {HERO_STATS.map((stat) => (
              <div key={stat.label} className="bg-ink-2/80 px-4 py-4">
                <div className="font-display text-xl font-bold text-cream sm:text-2xl">{stat.value}</div>
                <div className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-muted">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ how to play */}
      <section className="container-page py-16 lg:py-24">
        <SectionTitle
          kicker={tr('How it works', 'Comment ça marche', 'كيف تعمل')}
          title={tr('Three steps to a full canvas', 'Trois étapes vers la toile complète', 'ثلاث خطوات إلى لوحة مليئة')}
          subtitle={tr('No downloads, no tutorials. Pick a room, grab a brush and let the chaos paint itself.', 'Aucun téléchargement. Choisissez un salon, prenez un pinceau et laissez le chaos se dessiner.', 'دون تنزيل أو دروس. اختر غرفة، خذ فرشاة، ودع الفوضى ترسم نفسها.')}
          action={<Button variant="ghost" size="sm" iconRight="arrowRight" onClick={() => go('/how-to-play')}>{tr('Full guide', 'Guide complet', 'الدليل الكامل')}</Button>}
        />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            {
              n: '01', icon: 'door' as const,
              title: tr('Join or host a room', 'Rejoignez ou créez un salon', 'انضم أو أنشئ غرفة'),
              text: tr('Quick play drops you into a game. Or set your own points target, timer, language and word packs.', 'Le jeu rapide vous lance une partie. Ou choisissez votre objectif de points, chrono, langue et thèmes.', 'اللعب السريع ينقلك مباشرة إلى لعبة. أو اختر هدف النقاط والمؤقت واللغة وحزم الكلمات.'),
            },
            {
              n: '02', icon: 'pencil' as const,
              title: tr('Draw it, guess it', 'Dessinez, devinez', 'ارسم، خمّن'),
              text: tr('The server hands the drawer a secret word. Everyone else sees hints and races to guess.', 'Le serveur confie un mot secret au dessinateur. Les autres voient des indices et devinent.', 'يعطي الخادم الرسام كلمة سرية. يرى الآخرون تلميحات ويتسابقون للتخمين.'),
            },
            {
              n: '03', icon: 'trophy' as const,
              title: tr('Collect points & rank up', 'Gagnez des points et montez', 'اجمع النقاط وارتقِ'),
              text: tr('Faster guesses score more. Earn XP, unlock medallions and chase the weekly podium.', 'Les réponses rapides rapportent plus. Gagnez de l’XP, débloquez des médailles et visez le podium.', 'التخمين الأسرع يمنح نقاطًا أكثر. اكسب خبرة، افتح الأوسمة، وطارد منصة الأسبوع.'),
            },
          ].map((step) => (
            <div key={step.n} className="card-surface group relative overflow-hidden p-5 transition hover:border-accent/40">
              <div className="pointer-events-none absolute -end-4 -top-6 font-display text-8xl font-extrabold text-white/[0.035]">{step.n}</div>
              <div className="flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
                  <Icon name={step.icon} size={21} />
                </span>
                <span className="font-mono text-[11px] tracking-[0.2em] text-muted/60">{step.n}</span>
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-cream">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ featured rooms */}
      <section className="container-page py-4 lg:py-8">
        <SectionTitle
          kicker={tr('Live lobbies', 'Salons en direct', 'غرف مباشرة')}
          title={tr('Find a room, make it yours', 'Trouvez un salon, faites-le vôtre', 'اعثر على غرفة، واجعلها لك')}
          subtitle={tr('Sample rooms showing the themes you can play. On a connected server these are replaced by real live rooms.', 'Salons d’exemple pour découvrir les thèmes. Sur un serveur connecté, de vrais salons les remplacent.', 'غرف تجريبية تعرض الثيمات. عند ربط الخادم تظهر الغرف الحية الحقيقية بدلاً منها.')}
          action={<Button variant="secondary" size="sm" icon="search" onClick={() => go('/lobby')}>{tr('Browse all', 'Voir tout', 'عرض الكل')}</Button>}
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {DEMO_ROOMS.slice(0, 3).map((room, index) => (
            <article key={room.code} className="card-surface group overflow-hidden transition hover:-translate-y-0.5 hover:border-accent/40">
              <div className="relative flex h-24 items-center justify-between overflow-hidden border-b border-line bg-[radial-gradient(120%_120%_at_10%_0%,rgba(163,22,45,0.35),rgba(25,13,18,0.2))] px-4">
                <RoomDoodle variant={index} className="h-16 w-20 opacity-90" />
                <div className="text-end">
                  <Badge tone="accent">{room.language.toUpperCase()}</Badge>
                  <div className="mt-1.5 font-mono text-[10px] tracking-widest text-muted">{room.code}</div>
                </div>
                <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-accent/40 to-transparent" />
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-cream">{room.name}</h3>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted"><Icon name="users" size={12} /> {room.players}/{room.maxPlayers}</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
                  <Avatar seed={room.hostAvatar} size={16} /> hosted by {room.host}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Chip>{room.pointsGoal} {tr('pts to win', 'pts pour gagner', 'نقطة للفوز')}</Chip>
                  <Chip>{room.roundSeconds}s</Chip>
                  {room.tags.slice(0, 2).map((tag) => <Chip key={tag} className="capitalize">{tag}</Chip>)}
                </div>
                <Button className="mt-4 w-full" variant="secondary" size="sm" icon="arrowRight" onClick={() => go('/lobby')}>
                  {tr('Open in lobby', 'Ouvrir dans le hall', 'افتح في الردهة')}
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ rankings + players */}
      <section className="container-page py-16 lg:py-24">
        <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
          <div className="card-surface overflow-hidden">
            <div className="flex items-center justify-between border-b border-line/70 px-5 py-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">{tr('Season 4', 'Saison 4', 'الموسم 4')}</p>
                <h3 className="mt-1 font-display text-lg font-bold">{tr('Global leaderboard', 'Classement mondial', 'الترتيب العالمي')}</h3>
              </div>
              <Button variant="ghost" size="sm" iconRight="arrowRight" onClick={() => go('/rankings')}>{tr('All ranks', 'Tout voir', 'كل الرتب')}</Button>
            </div>
            <div className="divide-y divide-line/50">
              {ladder.slice(0, 5).map((player, index) => (
                <div key={player.id} className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.025]">
                  <span className={`w-5 text-center font-display text-sm font-bold ${index === 0 ? 'text-gold' : index === 1 ? 'text-[#c7c9d1]' : index === 2 ? 'text-[#b87b52]' : 'text-muted'}`}>{index + 1}</span>
                  <Avatar seed={player.avatar} name={player.displayName} size={34} frame={index === 0 ? 'gold' : 'none'} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-cream">{player.displayName}</span>
                      <LevelBadge level={player.level} size="sm" />
                    </div>
                    <div className="text-[10px] text-muted">@{player.username} · {player.country}</div>
                  </div>
                  <div className="text-end">
                    <div className="font-display text-xs font-bold text-cream">{player.points.toLocaleString()}</div>
                    <div className={`text-[10px] font-semibold ${player.trend > 0 ? 'text-success' : player.trend < 0 ? 'text-danger' : 'text-muted'}`}>
                      {player.trend > 0 ? `▲ ${player.trend}` : player.trend < 0 ? `▼ ${Math.abs(player.trend)}` : '–'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {!isSupabaseConfigured ? (
              <div className="border-t border-line/50 px-4 py-2.5 text-[10px] text-muted">
                {tr('Preview names. Connect your Supabase project to show real players.', 'Noms d’aperçu. Connectez Supabase pour afficher de vrais joueurs.', 'أسماء معاينة. اربط Supabase لعرض لاعبين حقيقيين.')}
              </div>
            ) : ladder.length === 0 ? (
              <div className="border-t border-line/50 px-4 py-2.5 text-[10px] text-muted">
                {tr('No ranked players yet. Finish a match to appear here.', 'Aucun joueur classé. Terminez une partie pour apparaître.', 'لا لاعبين مصنفين بعد. أكمل مباراة لتظهر هنا.')}
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-5">
            <div className="card-surface relative overflow-hidden p-5">
              <div className="absolute -end-10 -top-10 h-36 w-36 rounded-full bg-accent/10 blur-2xl" />
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">{tr('Featured players', 'Joueurs en vedette', 'لاعبون مميزون')}</h3>
                <Icon name="sparkles" size={16} className="text-gold" />
              </div>
              <div className="mt-4 space-y-3">
                {featuredPlayers.map((player) => (
                  <button key={player.id} onClick={() => go(`/profile/${player.username}`)} className="flex w-full items-center gap-3 rounded-xl border border-line/60 bg-ink-2/50 p-2.5 text-start transition hover:border-accent/40">
                    <Avatar seed={player.avatar} name={player.displayName} size={38} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-cream">{player.displayName}</div>
                      <div className="text-[10px] text-muted">{player.wins} {tr('wins', 'victoires', 'فوز')} · {player.country}</div>
                    </div>
                    <RankEmblem tier={rankForLevel(player.level)} size={30} />
                  </button>
                ))}
                {featuredPlayers.length === 0 && (
                  <p className="text-xs text-muted">{tr('No featured players yet.', 'Aucun joueur en vedette.', 'لا لاعبون مميزون بعد.')}</p>
                )}
              </div>
            </div>

            <div className="card-surface relative overflow-hidden p-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.2em] text-muted">{tr('Your progress', 'Votre progression', 'تقدمك')}</div>
                  <div className="mt-1 font-display text-lg font-bold">Level {profile.level}</div>
                </div>
                <LevelBadge level={profile.level} />
              </div>
              <Progress className="mt-3" value={profile.xp % 500} max={500} />
              <div className="mt-1.5 flex justify-between text-[10px] text-muted">
                <span>{profile.xp % 500} / 500 XP</span>
                <span>{rankForLevel(profile.level + 1).name} {tr('next', 'suivant', 'التالي')}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ achievements marquee */}
      <section className="container-page">
        <div className="card-surface relative overflow-hidden px-5 py-6 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">{tr('Trophy cabinet', 'Vitrine des trophées', 'خزانة الجوائز')}</p>
              <h3 className="mt-1 font-display text-xl font-bold">{tr('Little wins, big medals', 'Petites victoires, grandes médailles', 'انتصارات صغيرة، أوسمة كبيرة')}</h3>
            </div>
            <Button variant="secondary" size="sm" iconRight="arrowRight" onClick={() => go('/achievements')}>{tr('See achievements', 'Voir les succès', 'شاهد الإنجازات')}</Button>
          </div>
          <div className="no-scrollbar mt-5 flex gap-4 overflow-x-auto pb-1">
            {ACHIEVEMENTS.slice(0, 6).map((achievement) => {
              const unlocked = profile.achievements.includes(achievement.id);
              return (
                <div key={achievement.id} className="flex w-28 shrink-0 flex-col items-center gap-2 text-center">
                  <span
                    className="grid h-16 w-16 place-items-center rounded-full border"
                    style={{
                      borderColor: unlocked ? achievement.color : '#40202B',
                      background: unlocked ? `radial-gradient(circle at 30% 25%, ${achievement.color}44, #211219 72%)` : '#170c11',
                      boxShadow: unlocked ? `0 0 26px -10px ${achievement.color}` : 'none',
                    }}
                  >
                    <Icon name={unlocked ? achievement.icon : 'lock'} size={24} className={unlocked ? 'text-cream' : 'text-muted'} />
                  </span>
                  <span className="text-[11px] font-medium leading-tight text-muted">{achievement.title}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ languages */}
      <section className="container-page py-16 lg:py-24">
        <SectionTitle
          kicker={tr('One game, many voices', 'Un jeu, plusieurs voix', 'لعبة واحدة، أصوات كثيرة')}
          title={tr('Play in the language you dream in', 'Jouez dans la langue de vos rêves', 'العب باللغة التي تحلم بها')}
          align="center"
        />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { code: 'EN', name: 'English', phrase: 'Draw it. Guess it. Win it.', dir: 'ltr', accent: '#8FC9FF' },
            { code: 'FR', name: 'Français', phrase: 'Dessinez. Devinez. Gagnez.', dir: 'ltr', accent: '#F5C66B' },
            { code: 'AR', name: 'العربية', phrase: 'ارسم. خمّن. اربح.', dir: 'rtl', accent: '#4FD1A1' },
          ].map((language) => (
            <div key={language.code} className="card-surface group relative overflow-hidden p-5">
              <div className="flex items-center justify-between">
                <span className="font-display text-2xl font-extrabold" style={{ color: language.accent }}>{language.code}</span>
                <span className="rounded-md border border-line px-2 py-1 text-[9px] uppercase tracking-wider text-muted">{language.dir}</span>
              </div>
              <div className="mt-6 text-lg font-semibold text-cream" dir={language.dir}>{language.phrase}</div>
              <div className="mt-1 text-xs text-muted">{language.name}</div>
              <div className="absolute -bottom-8 -end-4 h-24 w-24 rounded-full opacity-10 blur-xl transition group-hover:opacity-25" style={{ background: language.accent }} />
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ CTA */}
      <section className="container-page pb-8">
        <div className="relative overflow-hidden rounded-[28px] border border-accent/30 bg-[linear-gradient(120deg,#3a0a14_0%,#1d0b12_45%,#2c0d17_100%)] px-6 py-12 text-center sm:px-12">
          <div className="pointer-events-none absolute inset-0 dotted-grid opacity-30" />
          <div className="pointer-events-none absolute -start-10 top-1/2 h-48 w-48 -translate-y-1/2 rounded-full bg-accent/20 blur-3xl" />
          <div className="pointer-events-none absolute -end-8 top-0 h-52 w-52 rounded-full bg-gold/10 blur-3xl" />
          <div className="relative">
            <div className="mx-auto mb-4 flex -space-x-3">
              {['fox', 'owl', 'ghost', 'robot'].map((seed) => <Avatar key={seed} seed={seed} size={38} className="ring-2 ring-[#1d0b12]" />)}
            </div>
            <h2 className="mx-auto max-w-xl font-display text-3xl font-extrabold sm:text-4xl">{tr('Your canvas is waiting.', 'Votre toile vous attend.', 'لوحتك تنتظرك.')}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">{tr('Grab a room code, invite a friend, and find out who really knows how to draw a camel.', 'Prenez un code, invitez un ami, et découvrez qui sait vraiment dessiner un chameau.', 'خذ رمز غرفة، ادعُ صديقًا، واكتشف من يعرف حقًا رسم جمل.')}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button size="lg" icon="play" onClick={() => go('/lobby')}>{tr('Play now', 'Jouer', 'العب الآن')}</Button>
              <Button size="lg" variant="secondary" icon="plus" onClick={() => go('/create')}>{tr('Create a room', 'Créer un salon', 'أنشئ غرفة')}</Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
