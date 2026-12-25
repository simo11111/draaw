import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../store';
import { Avatar, Button, Card, Icon, Input, Logo, LogoMark } from '../components/ui';
import { DoodleScene } from '../components/Art';
import {
  AVATAR_BACKGROUNDS,
  AVATAR_SEEDS,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  normalizeUsername,
  usernameProblem,
} from '../lib/avatar';
import { checkUsernameFree } from '../lib/social';

type Availability = 'idle' | 'checking' | 'free' | 'taken' | 'unknown';

/**
 * First-visit flow: a welcome screen, then the guest setup where the player
 * picks a validated username, a mascot and a background colour before entering
 * MIMO DRAW. Returning visitors skip it because the store remembers `onboarded`.
 */
export function Onboarding() {
  const { completeOnboarding, setAuthScreen, tr, lang, updateSettings, profile } = useApp();
  const [step, setStep] = useState<'welcome' | 'setup'>('welcome');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState<string>(AVATAR_SEEDS[0]);
  const [avatarColor, setAvatarColor] = useState<string>('auto');
  const [availability, setAvailability] = useState<Availability>('idle');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checkSeq = useRef(0);

  const clean = normalizeUsername(username);
  const problem = usernameProblem(clean);
  const hasTyped = touched || username.length > 0;

  useEffect(() => {
    if (step !== 'setup') return;
    const seq = ++checkSeq.current;
    if (problem) {
      setAvailability('idle');
      return;
    }
    setAvailability('checking');
    const timer = window.setTimeout(() => {
      void checkUsernameFree(clean).then((result) => {
        if (seq !== checkSeq.current) return;
        setAvailability(result === 'free' ? 'free' : result === 'taken' ? 'taken' : 'unknown');
      });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [clean, problem, step]);

  const problemText = useMemo(() => {
    if (!hasTyped) return null;
    if (problem === 'empty') return tr('Pick a username to continue.', 'Choisissez un nom d’utilisateur pour continuer.', 'اختر اسم مستخدم للمتابعة.');
    if (problem === 'short')
      return tr(
        `At least ${USERNAME_MIN_LENGTH} characters.`,
        `Au moins ${USERNAME_MIN_LENGTH} caractères.`,
        `${USERNAME_MIN_LENGTH} أحرف على الأقل.`,
      );
    if (problem === 'long')
      return tr(
        `At most ${USERNAME_MAX_LENGTH} characters.`,
        `Au plus ${USERNAME_MAX_LENGTH} caractères.`,
        `${USERNAME_MAX_LENGTH} حرفًا كحد أقصى.`,
      );
    if (problem === 'chars')
      return tr(
        'Only lowercase letters, numbers and underscores.',
        'Seulement des lettres minuscules, des chiffres et des tirets bas.',
        'أحرف صغيرة وأرقام وشرطات سفلية فقط.',
      );
    return null;
  }, [hasTyped, problem, tr]);

  const availabilityText = (() => {
    if (!hasTyped || problem) return null;
    if (availability === 'checking')
      return { tone: 'muted', text: tr('Checking availability…', 'Vérification de la disponibilité…', 'جارٍ التحقق من التوفر…') };
    if (availability === 'free')
      return { tone: 'success', text: tr('Username is available', 'Nom d’utilisateur disponible', 'اسم المستخدم متاح') };
    if (availability === 'taken')
      return { tone: 'danger', text: tr('That username is already taken. Try another one.', 'Ce nom d’utilisateur est déjà pris. Essayez-en un autre.', 'اسم المستخدم هذا مستخدم بالفعل. جرّب اسمًا آخر.') };
    if (availability === 'unknown')
      return {
        tone: 'gold',
        text: tr(
          'Availability check is offline. You can continue; it will be verified on entry.',
          'La vérification est indisponible. Vous pouvez continuer ; elle sera confirmée à l’entrée.',
          'التحقق غير متاح حاليًا. يمكنك المتابعة وسيتم التأكد عند الدخول.',
        ),
      };
    return null;
  })();

  const canSubmit = !problem && availability !== 'checking' && availability !== 'taken' && !busy;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setError(null);
    if (!canSubmit) return;
    setBusy(true);
    const result = await completeOnboarding({
      username: clean,
      displayName: displayName.trim() || clean,
      avatar,
      avatarColor: avatarColor === 'auto' ? null : avatarColor,
    });
    setBusy(false);
    if (result) {
      setError(
        /taken/i.test(result)
          ? tr('That username is already taken. Try another one.', 'Ce nom d’utilisateur est déjà pris. Essayez-en un autre.', 'اسم المستخدم هذا مستخدم بالفعل. جرّب اسمًا آخر.')
          : tr(
              'Usernames are 3-16 characters: lowercase letters, numbers and underscores.',
              'Le nom d’utilisateur fait 3 à 16 caractères : lettres minuscules, chiffres et tirets bas.',
              'اسم المستخدم من 3 إلى 16 حرفًا: أحرف صغيرة وأرقام وشرطات سفلية.',
            ),
      );
    }
  };

  const languages: { id: typeof lang; label: string }[] = [
    { id: 'en', label: 'English' },
    { id: 'fr', label: 'Français' },
    { id: 'ar', label: 'العربية' },
  ];

  if (step === 'welcome') {
    return (
      <div className="relative min-h-screen overflow-hidden bg-ink">
        <div className="pointer-events-none absolute -start-32 -top-40 h-[28rem] w-[28rem] rounded-full bg-crimson/30 blur-[110px]" />
        <div className="pointer-events-none absolute -bottom-48 end-0 h-[26rem] w-[26rem] rounded-full bg-accent/15 blur-[120px]" />
        <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-6 sm:px-8 lg:grid lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-16 lg:py-10">
          <section className="hidden min-w-0 lg:block">
            <Logo />
            <h1 className="mt-10 max-w-lg font-display text-5xl font-extrabold leading-[1.05] tracking-tight text-cream">
              {tr('Draw together.', 'Dessinez ensemble.', 'ارسم معًا.')}
              <br />
              <span className="bg-gradient-to-r from-accent via-soft to-crimson-2 bg-clip-text text-transparent">
                {tr('Guess faster.', 'Devinez plus vite.', 'خمّن أسرع.')}
              </span>
            </h1>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-muted">
              {tr(
                'A multilingual multiplayer drawing party. One canvas, up to 20 players, and a race to the points target.',
                'Une fête du dessin multijoueur. Une toile, jusqu’à 20 joueurs, et une course vers l’objectif de points.',
                'حفلة رسم جماعية متعددة اللغات. لوحة واحدة، حتى 20 لاعبًا، وسباق نحو هدف النقاط.',
              )}
            </p>
            <div className="mt-8 max-w-md rotate-[-1.5deg] rounded-2xl border border-line bg-card/80 p-3 shadow-card">
              <DoodleScene className="h-auto w-full rounded-xl" />
            </div>
          </section>

          <section className="mx-auto flex w-full max-w-md flex-col justify-center">
            <div className="mb-8 flex flex-col items-center text-center lg:hidden">
              <Logo />
              <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted">
                {tr('Draw together. Guess faster.', 'Dessinez ensemble. Devinez plus vite.', 'ارسم معًا. خمّن أسرع.')}
              </p>
            </div>
            <Card glow className="overflow-hidden">
              <div className="border-b border-line/60 bg-[radial-gradient(120%_150%_at_0%_0%,rgba(163,22,45,0.32),rgba(33,18,25,0.2))] px-5 py-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-accent">
                      <Icon name="sparkles" size={12} /> {tr('Welcome to MIMO DRAW', 'Bienvenue sur MIMO DRAW', 'مرحبًا بك في MIMO DRAW')}
                    </div>
                    <h2 className="font-display text-2xl font-extrabold text-cream">
                      {tr('Ready to doodle?', 'Prêt à gribouiller ?', 'هل أنت مستعد للرسم؟')}
                    </h2>
                    <p className="mt-1 text-[11px] text-muted">
                      {tr(
                        'Play instantly as a guest or sign in to sync your progress.',
                        'Jouez tout de suite en invité ou connectez-vous pour synchroniser votre progression.',
                        'العب فورًا كضيف أو سجّل الدخول لمزامنة تقدمك.',
                      )}
                    </p>
                  </div>
                  <LogoMark size={40} className="shrink-0" />
                </div>
              </div>
              <div className="space-y-2.5 p-5">
                <Button size="lg" className="w-full" icon="play" iconRight="arrowRight" onClick={() => setStep('setup')}>
                  {tr('Play as Guest', 'Jouer en invité', 'العب كضيف')}
                </Button>
                <Button size="lg" variant="secondary" className="w-full" icon="user" onClick={() => setAuthScreen(true)}>
                  {tr('Sign in or create an account', 'Se connecter ou créer un compte', 'تسجيل الدخول أو إنشاء حساب')}
                </Button>
                <p className="pt-1 text-center text-[10px] leading-relaxed text-muted">
                  {tr(
                    'Guests get a real profile, live friends and presence, saved in this browser.',
                    'Les invités ont un vrai profil, des amis en direct et une présence en ligne, enregistrés dans ce navigateur.',
                    'يحصل الضيوف على ملف حقيقي وأصدقاء مباشرين وحالة اتصال، محفوظة في هذا المتصفح.',
                  )}
                </p>
              </div>
            </Card>
            <div className="mt-5 flex items-center justify-center gap-1.5">
              {languages.map((language) => (
                <button
                  key={language.id}
                  type="button"
                  onClick={() => updateSettings({ language: language.id })}
                  className={`focus-ring rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${lang === language.id ? 'bg-accent/15 text-cream' : 'text-muted hover:text-cream'}`}
                >
                  {language.label}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-ink">
      <div className="pointer-events-none absolute -start-32 -top-40 h-[28rem] w-[28rem] rounded-full bg-crimson/25 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-48 end-0 h-[26rem] w-[26rem] rounded-full bg-accent/10 blur-[120px]" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => setStep('welcome')} className="focus-ring inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted transition hover:text-cream">
            <Icon name="arrowLeft" size={14} className="rtl:rotate-180" /> {tr('Back', 'Retour', 'رجوع')}
          </button>
          <Logo compact size={28} />
        </div>

        <div className="flex flex-1 items-center justify-center py-6">
          <div className="grid w-full gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
            <Card glow className="p-5 lg:sticky lg:top-6">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-accent">
                <Icon name="users" size={12} /> {tr('Step 2 of 2', 'Étape 2 sur 2', 'الخطوة 2 من 2')}
              </div>
              <h1 className="mt-2 font-display text-2xl font-extrabold text-cream">
                {tr('Create your guest profile', 'Créez votre profil invité', 'أنشئ ملفك كضيف')}
              </h1>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                {tr(
                  'This is how other players will see you in rooms and friends lists.',
                  'Voici comment les autres joueurs vous verront dans les salons et listes d’amis.',
                  'هكذا سيراك اللاعبون الآخرون في الغرف وقوائم الأصدقاء.',
                )}
              </p>

              <div className="mt-5 flex flex-col items-center gap-3 rounded-2xl border border-line/70 bg-ink-2/50 p-4">
                <Avatar seed={avatar} bg={avatarColor} name={displayName || clean || profile.displayName} size={96} frame="crimson" />
                <div className="text-center">
                  <div className="truncate text-sm font-semibold text-cream">{displayName.trim() || clean || tr('Your name', 'Votre nom', 'اسمك')}</div>
                  <div className="truncate text-[11px] text-muted">@{clean || 'username'}</div>
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <form onSubmit={submit} className="space-y-5">
                {error && (
                  <p className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[11px] text-danger" role="alert">
                    <Icon name="alert" size={12} className="mt-0.5 shrink-0" /> {error}
                  </p>
                )}

                <div>
                  <Input
                    label={tr('Username', 'Nom d’utilisateur', 'اسم المستخدم')}
                    value={username}
                    onChange={(event) => {
                      setTouched(true);
                      setError(null);
                      setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, USERNAME_MAX_LENGTH));
                    }}
                    onBlur={() => setTouched(true)}
                    placeholder="your_name"
                    autoComplete="username"
                    autoFocus
                    minLength={USERNAME_MIN_LENGTH}
                    maxLength={USERNAME_MAX_LENGTH}
                    aria-invalid={Boolean(problemText) || availability === 'taken'}
                    aria-describedby="onboarding-username-status"
                    hint={tr('3-16 characters: lowercase letters, numbers and _', '3 à 16 caractères : lettres minuscules, chiffres et _', 'من 3 إلى 16 حرفًا: أحرف صغيرة وأرقام و_')}
                    required
                  />
                  <div id="onboarding-username-status" aria-live="polite" className="mt-1.5 min-h-[18px] text-[11px]">
                    {problemText ? (
                      <span className="flex items-center gap-1.5 text-danger">
                        <Icon name="alert" size={12} /> {problemText}
                      </span>
                    ) : availabilityText ? (
                      <span
                        className={`flex items-center gap-1.5 ${
                          availabilityText.tone === 'success'
                            ? 'text-success'
                            : availabilityText.tone === 'danger'
                              ? 'text-danger'
                              : availabilityText.tone === 'gold'
                                ? 'text-gold'
                                : 'text-muted'
                        }`}
                      >
                        <Icon name={availabilityText.tone === 'success' ? 'check' : availabilityText.tone === 'muted' ? 'refresh' : 'alert'} size={12} />
                        {availabilityText.text}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div>
                  <Input
                    label={tr('Display name (optional)', 'Nom affiché (facultatif)', 'الاسم المعروض (اختياري)')}
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value.slice(0, 28))}
                    placeholder={clean || tr('Same as username', 'Comme le nom d’utilisateur', 'مثل اسم المستخدم')}
                    maxLength={28}
                    hint={tr('Shown to friends. Max 28 characters.', 'Visible par vos amis. 28 caractères max.', 'يظهر للأصدقاء. 28 حرفًا كحد أقصى.')}
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-cream">{tr('Pick your mascot', 'Choisissez votre mascotte', 'اختر شخصيتك')}</span>
                    <span className="text-[10px] text-muted">{tr('20 mascots', '20 mascottes', '20 شخصية')}</span>
                  </div>
                  <div className="grid grid-cols-5 gap-2 sm:grid-cols-6" role="radiogroup" aria-label={tr('Mascot', 'Mascotte', 'الشخصية')}>
                    {AVATAR_SEEDS.map((seed) => {
                      const active = avatar === seed;
                      return (
                        <button
                          key={seed}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={seed}
                          title={seed}
                          onClick={() => setAvatar(seed)}
                          className={`focus-ring grid place-items-center rounded-xl border p-1.5 transition ${
                            active ? 'border-accent bg-accent/15 ring-2 ring-accent/40' : 'border-line/70 bg-ink-2/40 hover:border-accent/40'
                          }`}
                        >
                          <Avatar seed={seed} bg={avatarColor} size={38} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-cream">{tr('Background colour', 'Couleur de fond', 'لون الخلفية')}</span>
                    <span className="text-[10px] text-muted">{AVATAR_BACKGROUNDS.find((bg) => bg.id === avatarColor)?.label ?? 'Auto'}</span>
                  </div>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr('Background colour', 'Couleur de fond', 'لون الخلفية')}>
                    {AVATAR_BACKGROUNDS.map((bg) => {
                      const active = avatarColor === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={bg.id === 'auto' ? tr('Auto', 'Auto', 'تلقائي') : bg.label}
                          title={bg.id === 'auto' ? tr('Auto', 'Auto', 'تلقائي') : bg.label}
                          onClick={() => setAvatarColor(bg.id)}
                          className={`focus-ring h-8 w-8 rounded-full border-2 transition ${active ? 'scale-110 border-cream ring-2 ring-accent/60' : 'border-line hover:scale-105 hover:border-cream/60'}`}
                          style={{ background: `linear-gradient(135deg, ${bg.from}, ${bg.to})` }}
                        >
                          {bg.id === 'auto' && <span className="block text-[8px] font-bold uppercase leading-7 text-white/90">A</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-line/60 pt-4">
                  <Button type="submit" size="lg" className="w-full" icon="play" iconRight="arrowRight" disabled={!canSubmit}>
                    {busy ? tr('Creating your profile…', 'Création de votre profil…', 'جارٍ إنشاء ملفك…') : tr('Enter MIMO DRAW →', 'Entrer dans MIMO DRAW →', 'ادخل إلى MIMO DRAW →')}
                  </Button>
                  <p className="mt-2 text-center text-[10px] text-muted">
                    {tr(
                      'You can edit your name, mascot and colour any time from Edit profile.',
                      'Vous pourrez modifier votre nom, mascotte et couleur à tout moment via Modifier le profil.',
                      'يمكنك تعديل اسمك وشخصيتك ولونك في أي وقت من تعديل الملف.',
                    )}
                  </p>
                </div>
              </form>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
