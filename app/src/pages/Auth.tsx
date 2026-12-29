import { useState } from 'react';
import { useApp } from '../store';
import { Button, Card, Icon, Input, Logo, LogoMark } from '../components/ui';
import { DoodleScene } from '../components/Art';
import { MIN_PASSWORD_LENGTH, requestPasswordReset, resendConfirmationEmail, signInWithEmail, signInWithOAuth, signUpWithEmail } from '../lib/supabase';
import { UI_LANGUAGES, type UiLanguage } from '../i18n';

type Mode = 'signin' | 'signup' | 'reset';

/** Raw browser network errors are not useful to a player. */
function friendlyAuthError(message: string): string {
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return 'Could not reach the account service. Check your connection and try again.';
  }
  return message;
}

/**
 * First screen of the app: a real Supabase email/password sign-in.
 * A visitor can still choose a guest seat; nothing pretends to be cloud data.
 */
export function Auth() {
  const { authReady, continueAsGuest, lang, updateSettings, tr, sessionNotice, clearSessionNotice, onboarded, setAuthScreen, systemSettings } = useApp();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!authReady) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink px-6">
        <div className="text-center">
          <LogoMark size={54} className="mx-auto animate-pulse-soft" />
          <p className="mt-4 text-xs uppercase tracking-[0.28em] text-muted">MIMO DRAW</p>
        </div>
      </div>
    );
  }

  const switchMode = (next: Mode) => {
    setMode(next);
    setMessage(null);
    setError(null);
    clearSessionNotice();
  };

  const oauth = async (provider: 'google' | 'facebook') => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await signInWithOAuth(provider);
    setBusy(false);
    if (result.error) setError(friendlyAuthError(result.error));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (mode === 'signup' && !systemSettings.registrationsOpen) {
      setError(tr('New accounts are temporarily closed by the administrator. You can still play as a guest.', 'Les inscriptions sont temporairement fermées par l’administrateur. Vous pouvez jouer en invité.', 'التسجيلات مغلقة مؤقتاً من المشرف. يمكنك اللعب كضيف.'));
      return;
    }
    if (mode === 'signup' && password.length < MIN_PASSWORD_LENGTH) {
      setError(tr(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`, `Utilisez au moins ${MIN_PASSWORD_LENGTH} caractères pour votre mot de passe.`, `استخدم ${MIN_PASSWORD_LENGTH} أحرف على الأقل لكلمة المرور.`));
      return;
    }
    if (mode === 'signup' && !/^[a-z0-9_]{3,16}$/.test(username)) {
      setError(
        tr(
          'Usernames are 3-16 characters: lowercase letters, numbers and underscores.',
          'Le nom d’utilisateur fait 3 à 16 caractères : lettres minuscules, chiffres et tirets bas.',
          'اسم المستخدم من 3 إلى 16 حرفًا: أحرف صغيرة وأرقام وشرطات سفلية.',
        ),
      );
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    const result =
      mode === 'reset'
        ? await requestPasswordReset(email)
        : mode === 'signin'
          ? await signInWithEmail(email, password)
          : await signUpWithEmail(email, password, username);
    setBusy(false);
    if (result.error) {
      setError(friendlyAuthError(result.error));
      return;
    }
    if (mode === 'reset') setMessage(tr('Check your email for the reset link.', 'Consultez votre e-mail pour le lien de réinitialisation.', 'تحقق من بريدك لرابط إعادة التعيين.'));
    else if (mode === 'signup') setMessage(tr('Check your email to confirm your account, then sign in.', 'Confirmez votre compte par e-mail, puis connectez-vous.', 'أكّد حسابك من بريدك ثم سجّل الدخول.'));
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-ink">
      <div className="pointer-events-none absolute -start-32 -top-40 h-[28rem] w-[28rem] rounded-full bg-crimson/30 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-48 end-0 h-[26rem] w-[26rem] rounded-full bg-accent/15 blur-[120px]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-6 sm:px-8 lg:grid lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-16 lg:py-10">
        <section className="hidden min-w-0 lg:block">
          <Logo />
          <h1 className="mt-10 max-w-lg font-display text-5xl font-extrabold leading-[1.05] tracking-tight text-cream">
            {tr('Draw together.', 'Dessinez ensemble.', 'ارسم مع الجميع.')}
            <br />
            <span className="bg-gradient-to-r from-accent via-soft to-crimson-2 bg-clip-text text-transparent">
              {tr('Guess faster.', 'Devinez plus vite.', 'خمّن أسرع.')}
            </span>
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-muted">
            {tr(
              'A multilingual multiplayer drawing party. One canvas, up to 20 players, and a race to the points target.',
              'Une fête du dessin multijoueur. Une toile, jusqu’à 20 joueurs, et une course vers l’objectif de points.',
              'حفلة رسم متعددة اللاعبين. لوحة واحدة، حتى 20 لاعبًا، وسباق نحو هدف النقاط.',
            )}
          </p>
          <div className="mt-8 max-w-md rotate-[-1.5deg] rounded-2xl border border-line bg-card/80 p-3 shadow-card">
            <DoodleScene className="h-auto w-full rounded-xl" />
          </div>
          <ul className="mt-8 grid max-w-md gap-2.5 text-xs text-muted">
            {[
              tr('Real-time rooms on any device', 'Salons en temps réel sur tout appareil', 'غرف فورية على كل جهاز'),
              tr('English, French, Arabic and Darija', 'Anglais, français, arabe et darija', 'الإنجليزية والفرنسية والعربية والدارجة'),
              tr('Profiles, ranks, friends and achievements', 'Profils, rangs, amis et succès', 'ملفات ورتب وأصدقاء وإنجازات'),
            ].map((line) => (
              <li key={line} className="flex items-center gap-2.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent/12 text-accent">
                  <Icon name="check" size={11} />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto flex w-full max-w-md flex-col justify-center">
          {!onboarded && (
            <button
              type="button"
              onClick={() => setAuthScreen(false)}
              className="focus-ring mb-4 inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted transition hover:text-cream"
            >
              <Icon name="arrowLeft" size={14} className="rtl:rotate-180" />
              {tr('Back to welcome', 'Retour à l’accueil', 'العودة إلى الترحيب')}
            </button>
          )}
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <Logo />
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted">
              {tr('Draw together. Guess faster.', 'Dessinez ensemble. Devinez plus vite.', 'ارسم مع الجميع. خمّن أسرع.')}
            </p>
          </div>

          <Card glow className="overflow-hidden">
            <div className="border-b border-line/60 bg-[radial-gradient(120%_150%_at_0%_0%,rgba(163,22,45,0.32),rgba(33,18,25,0.2))] px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-cream">
                    {mode === 'signin'
                      ? tr('Welcome back', 'Bon retour', 'مرحبًا بعودتك')
                      : mode === 'signup'
                        ? tr('Create your player', 'Créez votre joueur', 'أنشئ لاعبك')
                        : tr('Reset your password', 'Réinitialiser le mot de passe', 'إعادة تعيين كلمة المرور')}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {mode === 'signin'
                      ? tr('Sign in to sync your profile and progress.', 'Connectez-vous pour retrouver votre profil.', 'سجّل الدخول لمزامنة ملفك وتقدمك.')
                      : mode === 'signup'
                        ? tr('One account, every device.', 'Un compte, tous vos appareils.', 'حساب واحد لكل الأجهزة.')
                        : tr('We will email you a secure link.', 'Nous vous enverrons un lien sécurisé.', 'سنرسل لك رابطًا آمنًا.')}
                  </p>
                </div>
                <LogoMark size={36} className="shrink-0" />
              </div>
            </div>

            <form onSubmit={submit} className="space-y-3 p-5">
              <Input
                label={tr('Email', 'E-mail', 'البريد الإلكتروني')}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
              {mode === 'signup' && (
                <Input
                  label={tr('Username', 'Nom d’utilisateur', 'اسم المستخدم')}
                  value={username}
                  onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="your_name"
                  minLength={3}
                  maxLength={16}
                  required
                  hint={tr('3-16 characters: a-z, 0-9 and _', '3-16 caractères : a-z, 0-9 et _', 'من 3 إلى 16 حرفًا: a-z و0-9 و_')}
                />
              )}
              {mode !== 'reset' && (
                <Input
                  label={tr('Password', 'Mot de passe', 'كلمة المرور')}
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
                  required
                  hint={mode === 'signup' ? tr(`At least ${MIN_PASSWORD_LENGTH} characters`, `Au moins ${MIN_PASSWORD_LENGTH} caractères`, `${MIN_PASSWORD_LENGTH} أحرف على الأقل`) : undefined}
                />
              )}

              {sessionNotice && (
                <p className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[11px] text-danger" role="alert">
                  <Icon name="alert" size={12} className="mt-0.5 shrink-0" /> {sessionNotice}
                </p>
              )}
              {error && (
                <p className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[11px] text-danger">
                  <Icon name="alert" size={12} className="mt-0.5 shrink-0" /> {error}
                </p>
              )}
              {message && (
                <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-[11px] text-success">
                  <p className="flex items-start gap-1.5">
                    <Icon name="check" size={12} className="mt-0.5 shrink-0" /> {message}
                  </p>
                  {mode === 'signup' && (
                    <button
                      type="button"
                      className="mt-1.5 font-semibold underline"
                      onClick={async () => {
                        const result = await resendConfirmationEmail(email);
                        if (result.error) setError(friendlyAuthError(result.error));
                        else setMessage(tr('Confirmation email resent. Open the newest link in your inbox.', 'E-mail de confirmation renvoyé. Ouvrez le lien le plus récent.', 'أُعيد إرسال بريد التأكيد. افتح أحدث رابط في بريدك.'));
                      }}
                    >
                      {tr('Resend confirmation email', 'Renvoyer l’e-mail de confirmation', 'إعادة إرسال بريد التأكيد')}
                    </button>
                  )}
                </div>
              )}

              {mode === 'signup' && !systemSettings.registrationsOpen && (
                <p className="flex items-start gap-1.5 rounded-lg border border-gold/30 bg-gold/10 px-3 py-2 text-[11px] text-gold">
                  <Icon name="alert" size={12} className="mt-0.5 shrink-0" /> {tr('New accounts are temporarily closed by the administrator. You can still play as a guest.', 'Les inscriptions sont temporairement fermées par l’administrateur. Vous pouvez jouer en invité.', 'التسجيلات مغلقة مؤقتاً من المشرف. يمكنك اللعب كضيف.')}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full" icon={mode === 'signin' ? 'logout' : mode === 'signup' ? 'plus' : 'mail'} disabled={busy || (mode === 'signup' && !systemSettings.registrationsOpen)}>
                {busy
                  ? tr('Please wait…', 'Un instant…', 'لحظة…')
                  : mode === 'signin'
                    ? tr('Sign in', 'Se connecter', 'تسجيل الدخول')
                    : mode === 'signup'
                      ? tr('Create account', 'Créer un compte', 'إنشاء حساب')
                      : tr('Send reset link', 'Envoyer le lien', 'إرسال الرابط')}
              </Button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                {mode === 'signin' ? (
                  <>
                    <button type="button" onClick={() => switchMode('signup')} className="text-accent hover:underline">
                      {tr('Create an account', 'Créer un compte', 'إنشاء حساب')}
                    </button>
                    <button type="button" onClick={() => switchMode('reset')} className="text-muted hover:text-cream">
                      {tr('Forgot password?', 'Mot de passe oublié ?', 'نسيت كلمة المرور؟')}
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => switchMode('signin')} className="text-muted hover:text-cream">
                    {tr('Back to sign in', 'Retour à la connexion', 'العودة لتسجيل الدخول')}
                  </button>
                )}
              </div>
            </form>

            <div className="border-t border-line/60 px-5 py-4">
              <div className="mb-3 flex items-center gap-2 text-[9px] uppercase tracking-[0.16em] text-muted">
                <span className="h-px flex-1 bg-line" />
                {tr('or continue with', 'ou continuer avec', 'أو تابع باستخدام')}
                <span className="h-px flex-1 bg-line" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void oauth('google')}
                  disabled={busy}
                  className="flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-ink-2/50 text-xs font-semibold text-cream transition hover:border-accent/40 hover:bg-ink-2 disabled:opacity-50"
                >
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-white text-[11px] font-black text-[#4285F4]">G</span>
                  Google
                </button>
                <button
                  type="button"
                  onClick={() => void oauth('facebook')}
                  disabled={busy}
                  className="flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-ink-2/50 text-xs font-semibold text-cream transition hover:border-accent/40 hover:bg-ink-2 disabled:opacity-50"
                >
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-[#1877F2] text-[12px] font-black text-white">f</span>
                  Facebook
                </button>
              </div>
            </div>

            {systemSettings.guestPlayEnabled && (
            <div className="border-t border-line/60 px-5 py-4">
              <button
                type="button"
                onClick={continueAsGuest}
                className="group flex w-full items-center justify-between rounded-xl border border-line bg-ink-2/50 px-3.5 py-2.5 text-start transition hover:border-accent/40 hover:bg-ink-2"
              >
                <span>
                  <span className="block text-xs font-semibold text-cream">{tr('Play as a guest', 'Jouer en invité', 'العب كضيف')}</span>
                  <span className="mt-0.5 block text-[10px] text-muted">
                    {tr('Practice and join rooms; progress stays in this browser.', 'Entraînement et salons ; la progression reste dans ce navigateur.', 'تدريب وانضمام للغرف؛ يبقى تقدمك في هذا المتصفح.')}
                  </span>
                </span>
                <Icon name="arrowRight" size={15} className="shrink-0 text-muted transition group-hover:text-accent rtl:rotate-180" />
              </button>
            </div>
            )}
          </Card>

          <div className="mt-5 flex items-center justify-center gap-1.5">
            {UI_LANGUAGES.map((language) => (
              <button
                key={language.id}
                type="button"
                onClick={() => updateSettings({ language: language.id as UiLanguage })}
                className={`rounded-md border px-2 py-1 text-[10px] uppercase tracking-wider transition ${lang === language.id ? 'border-accent/50 bg-accent/10 text-cream' : 'border-line text-muted hover:text-cream'}`}
              >
                {language.id}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
