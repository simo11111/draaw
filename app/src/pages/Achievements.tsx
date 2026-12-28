import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { AchievementMedallion, Badge, Button, Card, Icon, Progress } from '../components/ui';
import { ACHIEVEMENTS, achievementText } from '../data/demo';

type Filter = 'all' | 'unlocked' | 'locked';

const RARITY: Record<string, { label: string; color: string; tone: 'neutral' | 'accent' | 'gold' | 'success' }> = {
  common: { label: 'Common', color: '#C7C9D1', tone: 'neutral' },
  rare: { label: 'Rare', color: '#8FC9FF', tone: 'accent' },
  epic: { label: 'Epic', color: '#F0A6FF', tone: 'accent' },
  legendary: { label: 'Legendary', color: '#F5C66B', tone: 'gold' },
};

export function Achievements() {
  const { profile, friends, history, tr, go, lang } = useApp();
  const [filter, setFilter] = useState<Filter>('all');

  const unlockedCount = ACHIEVEMENTS.filter((a) => profile.achievements.includes(a.id)).length;
  const percent = Math.round((unlockedCount / ACHIEVEMENTS.length) * 100);
  const xpEarned = ACHIEVEMENTS.filter((a) => profile.achievements.includes(a.id)).reduce((sum, a) => sum + a.xp, 0);

  const progressFor = (id: string): number => {
    switch (id) {
      case 'first-game': return Math.min(profile.matches, 1);
      case 'first-win': return Math.min(profile.wins, 1);
      case 'winning-streak': return Math.min(profile.streak, 3);
      case 'social-player': return Math.min(friends.length, 5);
      case 'tournament-champion': return Math.min(profile.wins, 25);
      case 'daily-player': return Math.min(new Set(history.map((match) => match.date)).size, 3);
      case 'host-most': return Math.min(new Set(history.map((match) => match.room)).size, 10);
      case 'regular-player': return Math.min(profile.matches, 10);
      case 'champion-10': return Math.min(profile.wins, 10);
      case 'high-scorer': return Math.min(profile.bestScore, 500);
      case 'point-collector': return Math.min(profile.points, 5000);
      case 'streak-master': return Math.min(profile.bestStreak, 5);
      case 'hot-streak': return Math.min(profile.streak, 5);
      case 'marathon': return Math.min(profile.matches, 25);
      case 'big-score': return Math.min(profile.bestScore, 1000);
      case 'perfect-round': return profile.achievements.includes(id) ? 1 : 0;
      case 'fast-guesser': return profile.achievements.includes(id) ? 1 : 0;
      case 'master-artist': return profile.achievements.includes(id) ? 1 : 0;
      default: return profile.achievements.includes(id) ? 1 : 0;
    }
  };

  const visible = useMemo(
    () => ACHIEVEMENTS.filter((achievement) => {
      const unlocked = profile.achievements.includes(achievement.id);
      if (filter === 'unlocked') return unlocked;
      if (filter === 'locked') return !unlocked;
      return true;
    }),
    [filter, profile.achievements],
  );

  const featured = ACHIEVEMENTS.find((a) => a.id === 'tournament-champion');

  return (
    <PageShell className="max-w-6xl">
      <PageHeader
        kicker={tr('Trophy cabinet', 'Vitrine des trophées', 'خزانة الجوائز')}
        title={tr('Achievements', 'Succès', 'الإنجازات')}
        subtitle={tr('Every great artist starts with a first scribble. Collect medallions as you play, draw and make friends.', 'Chaque grand artiste commence par un gribouillis. Collectionnez des médailles en jouant, dessinant et rencontrant des amis.', 'كل فنان عظيم يبدأ بخربشة أولى. اجمع الأوسمة أثناء اللعب والرسم وتكوين الصداقات.')}
        action={<Button variant="secondary" size="sm" iconRight="arrowRight" onClick={() => go('/rankings')}>{tr('See rankings', 'Voir le classement', 'شاهد الترتيب')}</Button>}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div>
          <Card className="mb-4 overflow-hidden">
            <div className="relative flex flex-wrap items-center gap-5 p-5">
              <div className="relative grid h-24 w-24 shrink-0 place-items-center">
                <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
                  <circle cx="50" cy="50" r="42" fill="none" stroke="#40202B" strokeWidth="7" />
                  <circle cx="50" cy="50" r="42" fill="none" stroke="url(#ring-grad)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(percent / 100) * 264} 264`} />
                  <defs>
                    <linearGradient id="ring-grad" x1="0" y1="0" x2="100" y2="100">
                      <stop stopColor="#E54858" /><stop offset="1" stopColor="#F5C66B" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="text-center">
                  <div className="font-display text-2xl font-extrabold">{percent}%</div>
                  <div className="text-[9px] uppercase tracking-wider text-muted">{tr('complete', 'terminé', 'مكتمل')}</div>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-bold">{tr(`${unlockedCount} of ${ACHIEVEMENTS.length} medallions unlocked`, `${unlockedCount} médailles débloquées sur ${ACHIEVEMENTS.length}`, `تم فتح ${unlockedCount} من ${ACHIEVEMENTS.length} ميداليات`)}</h2>
                <p className="mt-1 text-xs text-muted">{tr('You have collected', 'Vous avez collecté', 'جمعت')} <span className="font-semibold text-cream">{xpEarned} XP</span> {tr('from achievements. Keep playing to fill the cabinet.', 'grâce aux succès. Continuez à jouer pour remplir la vitrine.', 'من الإنجازات. واصل اللعب لملء الخزانة.')}</p>
                <Progress className="mt-3" value={unlockedCount} max={ACHIEVEMENTS.length} />
              </div>
            </div>
          </Card>

          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {(['all', 'unlocked', 'locked'] as Filter[]).map((item) => (
              <button
                key={item}
                onClick={() => setFilter(item)}
                className={`rounded-pill border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${filter === item ? 'border-accent/60 bg-accent/15 text-cream' : 'border-line bg-card/50 text-muted hover:text-cream'}`}
              >
                {item === 'all' ? tr('All', 'Tous', 'الكل') : item === 'unlocked' ? tr('Unlocked', 'Débloqués', 'تم فتحها') : tr('Locked', 'Verrouillés', 'مقفلة')} {item === 'all' ? ACHIEVEMENTS.length : item === 'unlocked' ? unlockedCount : ACHIEVEMENTS.length - unlockedCount}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {visible.map((achievement) => {
              const unlocked = profile.achievements.includes(achievement.id);
              const progress = Math.min(1, progressFor(achievement.id));
              const rarity = RARITY[achievement.rarity];
              return (
                <Card key={achievement.id} className={`relative overflow-hidden p-4 transition ${unlocked ? 'border-line hover:border-accent/40' : 'opacity-70 hover:opacity-100'}`}>
                  <div className="flex items-start gap-3">
                    <AchievementMedallion icon={achievement.icon} unlocked={unlocked} color={achievement.color} size={54} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-display text-sm font-bold text-cream">{achievementText(achievement, lang).title}</h3>
                        <Badge tone={rarity.tone}>{rarity.label}</Badge>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{achievementText(achievement, lang).desc}</p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <Progress value={progress} max={1} tone={unlocked ? 'gold' : 'crimson'} className="h-1.5" />
                        <span className="shrink-0 text-[9px] font-semibold text-muted">{unlocked ? tr('Unlocked', 'Débloqué', 'تم الفتح') : progress >= 1 ? tr('Ready', 'Prêt', 'جاهز') : `${Math.round(progress * 100)}%`}</span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[9px] text-muted">
                        <span className="inline-flex items-center gap-1"><Icon name="sparkles" size={9} className="text-gold" /> {achievement.xp} XP</span>
                        {unlocked && <span className="inline-flex items-center gap-1 text-success"><Icon name="check" size={9} /> {tr('Collected', 'Obtenu', 'تم جمعه')}</span>}
                      </div>
                    </div>
                  </div>
                  {unlocked && <div className="pointer-events-none absolute -end-6 -top-6 h-16 w-16 rounded-full blur-2xl" style={{ background: achievement.color, opacity: 0.18 }} />}
                </Card>
              );
            })}
          </div>
        </div>

        <aside className="space-y-4">
          {featured && (
            <Card className="relative overflow-hidden border-gold/25 p-5" glow>
              <div className="absolute -end-8 -top-8 h-28 w-28 rounded-full bg-gold/15 blur-2xl" />
              <Badge tone="gold"><Icon name="crown" size={10} /> {tr('Rarest', 'Le plus rare', 'الأندر')}</Badge>
              <div className="mt-3 flex justify-center"><AchievementMedallion icon={featured.icon} unlocked={profile.achievements.includes(featured.id)} color="#F5C66B" size={96} /></div>
              <h3 className="mt-3 text-center font-display text-base font-bold">{achievementText(featured, lang).title}</h3>
              <p className="mt-1 text-center text-[11px] leading-relaxed text-muted">{achievementText(featured, lang).desc}</p>
              <div className="mt-3 flex items-center justify-center gap-2 text-[10px] text-muted">
                <Badge tone="gold">{tr('Legendary', 'Légendaire', 'أسطوري')}</Badge>
                <span className="inline-flex items-center gap-1"><Icon name="sparkles" size={10} /> 500 XP</span>
              </div>
            </Card>
          )}

          <Card className="p-5">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold"><Icon name="lightbulb" size={15} className="text-gold" /> {tr('How to earn them', 'Comment les gagner', 'كيف تكسبها')}</h3>
            <ul className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-muted">
              {[
                tr('Finish matches and place on the podium.', 'Terminez des parties et montez sur le podium.', 'أكمل المباريات واصعد إلى المنصة.'),
                tr('Guess quickly - speed earns bonus points.', 'Devinez vite - la rapidité rapporte des bonus.', 'خمّن بسرعة - السرعة تمنح نقاطًا إضافية.'),
                tr('Draw well: every correct guess feeds your drawer score.', 'Dessinez bien : chaque bonne réponse nourrit votre score.', 'ارسم جيدًا: كل تخمين صحيح يزيد نقاط الرسام.'),
                tr('Add friends and play in different languages.', 'Ajoutez des amis et jouez dans plusieurs langues.', 'أضف أصدقاء والعب بلغات مختلفة.'),
              ].map((line) => (
                <li key={line} className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-accent" />{line}</li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-sm font-bold">{tr('Recent unlocks', 'Débloqués récemment', 'فتحت مؤخرًا')}</h3>
            <div className="mt-3 space-y-2">
              {ACHIEVEMENTS.filter((a) => profile.achievements.includes(a.id)).slice(-3).reverse().map((achievement) => (
                <div key={achievement.id} className="flex items-center gap-2.5">
                  <AchievementMedallion icon={achievement.icon} color={achievement.color} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-cream">{achievementText(achievement, lang).title}</div>
                    <div className="text-[9px] text-muted">+{achievement.xp} XP</div>
                  </div>
                  <Icon name="check" size={12} className="text-success" />
                </div>
              ))}
              {profile.achievements.length === 0 && <p className="text-xs text-muted">{tr('Nothing yet. Play a match to unlock your first medallion.', 'Rien pour le moment. Jouez une partie pour débloquer votre première médaille.', 'لا شيء بعد. العب مباراة لفتح أول ميدالية.')}</p>}
            </div>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}
