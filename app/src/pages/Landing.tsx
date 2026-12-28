import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { Avatar, Badge, Button, Chip, Icon, LevelBadge, SectionTitle } from '../components/ui';
import { HeroArt, RoomDoodle } from '../components/Art';
import { DEMO_ROOMS, LADDER, type LadderPlayer } from '../data/demo';
import { isSupabaseConfigured } from '../config';
import { fetchLeaderboard } from '../lib/supabase';

export function Landing() {
  const { tr, go, systemSettings } = useApp();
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

  return (
    <div className="overflow-x-clip">
      {/* ------------------------------------------------------------ hero */}
      <section className="relative overflow-hidden">
        <div className="container-page grid items-center gap-10 pb-12 pt-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-8 lg:pb-16 lg:pt-16">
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
              {systemSettings.welcomeText?.trim() || tr(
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

          <div className="relative z-0 flex min-w-0 justify-center lg:justify-end">
            <HeroArt />
          </div>
        </div>
      </section>


      {/* ------------------------------------------------------------ featured rooms */}
      <section className="container-page py-12 lg:py-20">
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

      {/* ------------------------------------------------------------ how to play */}
      <section className="container-page py-12 lg:py-20">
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

      {/* ------------------------------------------------------------ rankings */}
      <section className="container-page py-12 lg:py-20">
        <div className="mx-auto max-w-3xl">
          <div className="card-surface overflow-hidden">
            <div className="flex items-center justify-between border-b border-line/70 px-5 py-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">{tr('Season 4', 'Saison 4', 'الموسم 4')}</p>
                <h3 className="mt-1 font-display text-lg font-bold">{tr('Global leaderboard', 'Classement mondial', 'الترتيب العالمي')}</h3>
              </div>
              <Button variant="ghost" size="sm" iconRight="arrowRight" onClick={() => go('/rankings')}>{tr('All ranks', 'Tout voir', 'كل الرتب')}</Button>
            </div>
            <div className="divide-y divide-line/50">
              {ladder.slice(0, 3).map((player, index) => (
                <div key={player.id} className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.025]">
                  <span className={`w-5 text-center font-display text-sm font-bold ${index === 0 ? 'text-gold' : index === 1 ? 'text-[#c7c9d1]' : index === 2 ? 'text-[#b87b52]' : 'text-muted'}`}>{index + 1}</span>
                  <Avatar seed={player.avatar} config={(player as any).avatarConfig} name={player.displayName} size={34} frame={index === 0 ? 'gold' : 'none'} />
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
        </div>
      </section>

    </div>
  );
}
