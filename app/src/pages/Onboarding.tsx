import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../store';
import { Button, Card, Icon, Input, Logo, LogoMark } from '../components/ui';
import { DoodleScene } from '../components/Art';
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, normalizeUsername, usernameProblem } from '../lib/avatar';
import { checkUsernameFree } from '../lib/social';
import { AvatarBuilder, normalizeAvatarConfig } from '../components/AvatarBuilder';
import type { AvatarConfig } from '../store';

type Availability = 'idle' | 'checking' | 'free' | 'taken' | 'unknown';

export function Onboarding() {
  const { completeOnboarding, setAuthScreen, tr, lang, updateSettings, profile, systemSettings } = useApp();
  const [step, setStep] = useState<'welcome' | 'setup'>('welcome');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>(normalizeAvatarConfig(profile.avatarConfig ?? { color: '#7A1020', eyes: 'happy', mouth: 'smile', accessory: 'none' }));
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
    if (problem) { setAvailability('idle'); return; }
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
    if (problem === 'short') return tr(`At least ${USERNAME_MIN_LENGTH} characters.`, `Au moins ${USERNAME_MIN_LENGTH} caractères.`, `على الأقل ${USERNAME_MIN_LENGTH} أحرف.`);
    if (problem === 'long') return tr(`At most ${USERNAME_MAX_LENGTH} characters.`, `Au plus ${USERNAME_MAX_LENGTH} caractères.`, `على الأكثر ${USERNAME_MAX_LENGTH} حرفًا.`);
    if (problem === 'chars') return tr('Only lowercase letters, numbers and underscores.', 'Seulement des lettres minuscules, des chiffres et des tirets bas.', 'أحرف صغيرة وأرقام و _ فقط.');
    return null;
  }, [hasTyped, problem, tr]);

  const availabilityText = (() => {
    if (!hasTyped || problem) return null;
    if (availability === 'checking') return { tone: 'muted', text: tr('Checking availability…', 'Vérification de la disponibilité…', 'جارٍ التحقق من التوفر…') };
    if (availability === 'free') return { tone: 'success', text: tr('Username is available', 'Nom d’utilisateur disponible', 'اسم المستخدم متاح') };
    if (availability === 'taken') return { tone: 'danger', text: tr('That username is already taken. Try another one.', 'Ce nom d’utilisateur est déjà pris. Essayez-en un autre.', 'اسم المستخدم مأخوذ. جرّب اسمًا آخر.') };
    if (availability === 'unknown') return { tone: 'gold', text: tr('Availability check is offline. You can continue; it will be verified on entry.', 'La vérification est indisponible. Vous pouvez continuer ; elle sera confirmée à l’entrée.', 'التحقق غير متاح الآن. يمكنك المتابعة وسيتم التأكد عند الدخول.') };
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
      avatar: avatarConfig.eyes, // keep a seed value for legacy fields
      avatarColor: avatarConfig.color,
      avatarConfig,
    } as any);
    setBusy(false);
    if (result) {
      setError(/taken/i.test(result)
        ? tr('That username is already taken. Try another one.', 'Ce nom d’utilisateur est déjà pris. Essayez-en un autre.', 'اسم المستخدم مأخوذ. جرّب اسمًا آخر.')
        : tr('Could not save your profile. Please try again.', 'Impossible d’enregistrer votre profil. Réessayez.', 'تعذر حفظ ملفك. حاول مرة أخرى.'));
    }
  };

  const languages = [
    { id: 'en' as const, label: 'English' },
    { id: 'fr' as const, label: 'Français' },
    { id: 'ar' as const, label: 'العربية' },
  ];

  if (step === 'welcome') {
    return (
      <div className="relative min-h-screen overflow-hidden bg-ink">
        <DoodleScene className="pointer-events-none absolute inset-0 h-full w-full opacity-40" />
        <div className="pointer-events-none absolute -start-32 -top-40 h-[28rem] w-[28rem] rounded-full bg-crimson/25 blur-[110px]" />
        <div className="pointer-events-none absolute -bottom-48 end-0 h-[26rem] w-[26rem] rounded-full bg-accent/10 blur-[120px]" />
        <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-6 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <Logo compact size={30} />
            <button type="button" onClick={() => setAuthScreen(true)} className="focus-ring inline-flex items-center gap-2 rounded-xl border border-line/80 bg-ink-2/50 px-3 py-2 text-xs font-medium text-muted transition hover:border-accent/40 hover:text-cream">
              <Icon name="user" size={14} />
              {tr('I have an account', 'J’ai un compte', 'لدي حساب')}
            </button>
          </div>
          <div className="flex flex-1 items-center py-8">
            <div className="grid w-full items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
              <section className="max-w-2xl">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-accent sm:text-[11px]">
                  <LogoMark size={16} />
                  {tr('Draw. Guess. Laugh.', 'Dessine. Devine. Rigole.', 'ارسم. خمّن. اضحك.')}
                </div>
                <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.02] tracking-tight text-cream sm:text-5xl lg:text-6xl">
                  {tr('Welcome to', 'Bienvenue sur', 'مرحبًا بك في')} <span className="text-gradient">MIMO DRAW</span>
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                  {tr(
                    'Play with friends online. Draw, guess the word and climb the rankings. Start as a guest in seconds or sign in to keep your progress everywhere.',
                    'Joue avec tes amis en ligne. Dessine, devine le mot et grimpe au classement. Commence en invité en quelques secondes ou connecte-toi pour garder ta progression partout.',
                    'العب مع أصدقائك عبر الإنترنت. ارسم وخمّن الكلمة وتقدّم في الترتيب. ابدأ كضيف خلال ثوانٍ أو سجّل الدخول لتحفظ تقدمك في كل مكان.',
                  )}
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  {systemSettings.guestPlayEnabled && (
                    <Button size="lg" icon="play" iconRight="arrowRight" onClick={() => setStep('setup')}>
                      {tr('Play as Guest', 'Jouer en invité', 'العب كضيف')}
                    </Button>
                  )}
                  <Button size="lg" variant="secondary" icon="user" onClick={() => setAuthScreen(true)}>
                    {tr('Sign in / Create account', 'Se connecter / Créer un compte', 'تسجيل الدخول / إنشاء حساب')}
                  </Button>
                </div>
              </section>
              <Card glow className="overflow-hidden border-accent/20 p-5 sm:p-6">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
                  <Icon name="sparkles" size={12} className="text-accent" /> {tr('Quick start', 'Démarrage rapide', 'بداية سريعة')}
                </div>
                <div className="mt-4 space-y-3">
                  {[
                    { icon: 'pencil' as const, title: tr('Draw your word', 'Dessine ton mot', 'ارسم كلمتك'), body: tr('A clear canvas and simple tools.', 'Une toile claire et des outils simples.', 'لوحة واضحة وأدوات بسيطة.') },
                    { icon: 'chat' as const, title: tr('Guess fast', 'Devine vite', 'خمّن بسرعة'), body: tr('Type the word before others.', 'Tape le mot avant les autres.', 'اكتب الكلمة قبل الآخرين.') },
                    { icon: 'trophy' as const, title: tr('Win together', 'Gagnez ensemble', 'اربحوا معًا'), body: tr('Points, levels and rankings.', 'Points, niveaux et classement.', 'نقاط ومستويات وترتيب.') },
                  ].map((item) => (
                    <div key={item.title} className="flex items-start gap-3 rounded-xl border border-line/60 bg-ink-2/50 px-3.5 py-3">
                      <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent"><Icon name={item.icon} size={17} /></span>
                      <div><div className="text-sm font-semibold text-cream">{item.title}</div><p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.body}</p></div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
          <div className="mt-5 flex items-center justify-center gap-1.5">
            {languages.map((language) => (
              <button key={language.id} type="button" onClick={() => updateSettings({ language: language.id })} className={`focus-ring rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${lang === language.id ? 'bg-accent/15 text-cream' : 'text-muted hover:text-cream'}`}>{language.label}</button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-ink">
      <div className="pointer-events-none absolute -start-32 -top-40 h-[28rem] w-[28rem] rounded-full bg-crimson/25 blur-[110px]" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => setStep('welcome')} className="focus-ring inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted transition hover:text-cream">
            <Icon name="arrowLeft" size={14} className="rtl:rotate-180" /> {tr('Back', 'Retour', 'رجوع')}
          </button>
          <Logo compact size={28} />
        </div>
        <div className="flex flex-1 items-center justify-center py-6">
          <div className="grid w-full gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
            <Card glow className="p-5 lg:sticky lg:top-6">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-accent"><Icon name="users" size={12} /> {tr('Step 2 of 2', 'Étape 2 sur 2', 'الخطوة 2 من 2')}</div>
              <h1 className="mt-2 font-display text-2xl font-extrabold text-cream">{tr('Create your guest profile', 'Créez votre profil invité', 'أنشئ ملف الضيف')}</h1>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">{tr('Pick a name and build your character. You can change them later.', 'Choisissez un nom et créez votre personnage. Vous pourrez les modifier plus tard.', 'اختر اسمًا واصنع شخصيتك. يمكنك تغييرهما لاحقًا.')}</p>
              <div className="mt-5 rounded-2xl border border-line/70 bg-ink-2/50 p-4">
                <AvatarBuilder
                  value={avatarConfig}
                  onChange={setAvatarConfig}
                  labels={{ color: tr('Color', 'Couleur', 'اللون'), eyes: tr('Eyes', 'Yeux', 'العيون'), mouth: tr('Mouth', 'Bouche', 'الفم'), accessory: tr('Accessory', 'Accessoire', 'إكسسوار'), random: tr('Randomize', 'Aléatoire', 'عشوائي') }}
                />
              </div>
            </Card>

            <Card className="p-5">
              <form onSubmit={submit} className="space-y-5">
                {error && <p className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[11px] text-danger" role="alert"><Icon name="alert" size={12} className="mt-0.5 shrink-0" /> {error}</p>}
                <div>
                  <Input label={tr('Username', 'Nom d’utilisateur', 'اسم المستخدم')} value={username} onChange={(event) => { setTouched(true); setError(null); setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, USERNAME_MAX_LENGTH)); }} onBlur={() => setTouched(true)} placeholder="your_name" autoComplete="username" autoFocus minLength={USERNAME_MIN_LENGTH} maxLength={USERNAME_MAX_LENGTH} aria-invalid={Boolean(problemText) || availability === 'taken'} aria-describedby="onboarding-username-status" hint={tr('3-16 characters: lowercase letters, numbers and _', '3 à 16 caractères : lettres minuscules, chiffres et _', 'من 3 إلى 16 حرفًا: أحرف صغيرة وأرقام و _')} required />
                  <div id="onboarding-username-status" aria-live="polite" className="mt-1.5 min-h-[18px] text-[11px]">
                    {problemText ? <span className="flex items-center gap-1.5 text-danger"><Icon name="alert" size={12} /> {problemText}</span> : availabilityText ? <span className={`flex items-center gap-1.5 ${availabilityText.tone === 'success' ? 'text-success' : availabilityText.tone === 'danger' ? 'text-danger' : availabilityText.tone === 'gold' ? 'text-gold' : 'text-muted'}`}><Icon name={availabilityText.tone === 'success' ? 'check' : availabilityText.tone === 'muted' ? 'refresh' : 'alert'} size={12} />{availabilityText.text}</span> : null}
                  </div>
                </div>
                <div>
                  <Input label={tr('Display name (optional)', 'Nom affiché (facultatif)', 'الاسم الظاهر (اختياري)')} value={displayName} onChange={(event) => setDisplayName(event.target.value.slice(0, 28))} placeholder={clean || tr('Same as username', 'Comme le nom d’utilisateur', 'نفس اسم المستخدم')} maxLength={28} hint={tr('Shown to friends. Max 28 characters.', 'Visible par vos amis. 28 caractères max.', 'يظهر لأصدقائك. 28 حرفًا كحد أقصى.')} />
                </div>
                <div className="border-t border-line/60 pt-4">
                  <Button type="submit" size="lg" className="w-full" icon="play" iconRight="arrowRight" disabled={!canSubmit}>
                    {busy ? tr('Creating your profile…', 'Création de votre profil…', 'جارٍ إنشاء ملفك…') : tr('Enter MIMO DRAW →', 'Entrer dans MIMO DRAW →', 'ادخل إلى MIMO DRAW →')}
                  </Button>
                  <p className="mt-2 text-center text-[10px] text-muted">{tr('You can edit your character and photo later from your profile.', 'Vous pourrez modifier votre personnage et votre photo plus tard depuis votre profil.', 'يمكنك تعديل شخصيتك وصورتك لاحقًا من ملفك.')}</p>
                </div>
              </form>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
