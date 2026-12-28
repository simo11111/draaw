import { useState } from 'react';
import { levelProgress, rankForLevel, useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, Icon, Input, LevelBadge, Modal, Progress, Segmented, Toggle, VipBadge } from '../components/ui';
import { UI_LANGUAGES } from '../i18n';
import { isSupabaseConfigured } from '../config';
import { signInWithEmail, signUpWithEmail, supabase, uploadAvatar, updatePassword, requestPasswordReset } from '../lib/supabase';
import { SOUND_GROUPS, playSound } from '../lib/audio';
import { flagEmoji } from '../lib/format';

const SECTIONS = [
  { id: 'account', label: 'Account', icon: 'user' as const },
  { id: 'appearance', label: 'Appearance', icon: 'palette' as const },
  { id: 'language', label: 'Language', icon: 'globe' as const },
  { id: 'audio', label: 'Sound & music', icon: 'volume' as const },
  { id: 'notifications', label: 'Notifications', icon: 'bell' as const },
  { id: 'privacy', label: 'Privacy', icon: 'lock' as const },
  { id: 'accessibility', label: 'Accessibility', icon: 'eye' as const },
];

type AppThemeId = 'crimson' | 'ember' | 'rose' | 'inferno' | 'frost' | 'aurora' | 'sakura';
const THEMES: { id: AppThemeId; name: string; from: string; to: string; vip?: boolean }[] = [
  { id: 'crimson', name: 'Crimson', from: '#E54858', to: '#7A1020' },
  { id: 'ember', name: 'Ember', from: '#F59E5B', to: '#8A3A12' },
  { id: 'rose', name: 'Rose', from: '#F0A6FF', to: '#6F2C86' },
  { id: 'inferno', name: 'Inferno', from: '#F97316', to: '#7F1D1D', vip: true },
  { id: 'frost', name: 'Frost', from: '#22D3EE', to: '#155E75', vip: true },
  { id: 'aurora', name: 'Aurora', from: '#2DD4BF', to: '#6D28D9', vip: true },
  { id: 'sakura', name: 'Sakura', from: '#F472B6', to: '#9D174D', vip: true },
];

function SectionCard({ id, title, subtitle, icon, children }: { id: string; title: string; subtitle?: string; icon: Parameters<typeof Icon>[0]['name']; children: React.ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-24 overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line/60 px-5 py-4">
        <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-ink-2 text-accent"><Icon name={icon} size={17} /></span>
        <div>
          <h2 className="font-display text-sm font-bold">{title}</h2>
          {subtitle && <p className="text-[11px] text-muted">{subtitle}</p>}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </Card>
  );
}

function AccountConnection() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { profile, cloudUser, isGuest, updateProfile, changeUsername, toast, signOut, deleteGuestAccount, tr } = useApp();
  const [username, setUsername] = useState(profile.username);
  const [newUsername, setNewUsername] = useState(profile.username);
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [usernameMessage, setUsernameMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const deleteBox = isGuest ? (
    <div className="mt-3 rounded-xl border border-danger/40 bg-danger/10 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold text-cream">{tr('Delete guest account', 'Supprimer le compte invité', 'حذف حساب الضيف')}</div>
          <p className="mt-0.5 text-[10px] text-muted">{tr('Erase this guest forever. Logging out keeps your saved guest; deleting removes it.', 'Effacer cet invité pour toujours. Se déconnecter conserve l’invité enregistré ; supprimer le retire.', 'امسح هذا الضيف نهائياً. تسجيل الخروج يُبقي الضيف محفوظاً على هذا الجهاز؛ الحذف يزيله.')}</p>
        </div>
        <Button type="button" size="sm" variant="danger" icon="trash" onClick={() => setConfirmDelete(true)}>{tr('Delete account', 'Supprimer', 'حذف الحساب')}</Button>
      </div>
    </div>
  ) : null;

  const deleteModal = (
    <Modal
      open={confirmDelete}
      onClose={() => setConfirmDelete(false)}
      title={tr('Delete guest account', 'Supprimer le compte invité', 'حذف حساب الضيف')}
      footer={<><Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>{tr('Cancel', 'Annuler', 'إلغاء')}</Button><Button type="button" variant="danger" icon="trash" onClick={() => { setConfirmDelete(false); void deleteGuestAccount(); }}>{tr('Delete account', 'Supprimer le compte', 'حذف الحساب')}</Button></>}
    >
      <p className="text-sm leading-relaxed text-muted">{tr('This permanently deletes your guest profile, friends and history. This cannot be undone. Next time you play as guest on this device, a brand-new account will be created.', 'Ceci supprime définitivement votre profil invité, vos amis et votre historique. Irréversible. La prochaine fois en invité sur cet appareil, un nouveau compte sera créé.', 'هذا يحذف نهائياً ملف الضيف والأصدقاء والسجل. لا يمكن التراجع. في المرة القادمة كضيف على هذا الجهاز سيتم إنشاء حساب جديد.')}</p>
    </Modal>
  );

  if (!supabase) {
    return (
      <div className="space-y-3">
        <div className="rounded-xl border border-line/70 bg-ink-2/50 p-3.5 text-[11px] leading-relaxed text-muted">
          <div className="flex items-center gap-1.5 font-semibold text-cream"><Icon name="user" size={13} className="text-accent" /> {tr('Guest profile', 'Profil invité', 'ملف ضيف')}</div>
          <p className="mt-1">{tr('You are playing as', 'Vous jouez en tant que', 'أنت تلعب باسم')} <span className="text-cream">{profile.displayName}</span>.</p>
        </div>
        {isGuest && (
          <div className="rounded-xl border border-danger/30 bg-danger/5 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-cream">{tr('Log out', 'Se déconnecter', 'تسجيل الخروج')}</div>
                <p className="mt-0.5 text-[10px] text-muted">{tr('Leave this guest session and return to the welcome screen. Your saved guest stays on this device.', 'Quitter cette session invité et revenir à l’accueil. Votre invité enregistré reste sur cet appareil.', 'اترك جلسة الضيف وارجع إلى شاشة الترحيب. ضيفك المحفوظ يبقى على هذا الجهاز.')}</p>
              </div>
              <Button type="button" size="sm" variant="danger" icon="logout" onClick={signOut}>{tr('Log out', 'Se déconnecter', 'تسجيل الخروج')}</Button>
            </div>
          </div>
        )}
        {deleteBox}
        {deleteModal}
      </div>
    );
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result =
      mode === 'reset'
        ? await requestPasswordReset(email)
        : mode === 'signin'
          ? await signInWithEmail(email, password)
          : await signUpWithEmail(email, password, username);
    setBusy(false);
    setMessage(
      result.error ??
        (mode === 'reset'
          ? 'Check your email for the password reset link.'
          : mode === 'signin'
            ? 'Signed in.'
            : 'Check your email to confirm the account.'),
    );
  };

  if (cloudUser) {
    const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      setBusy(true);
      const result = await uploadAvatar(file);
      setBusy(false);
      if (result.error || !result.url) {
        setMessage(result.error ?? 'The upload failed.');
        return;
      }
      updateProfile({ avatarUrl: result.url });
      setMessage('Avatar uploaded and saved.');
      toast('Avatar updated', 'success');
    };
    const savePassword = async (event: React.FormEvent) => {
      event.preventDefault();
      setBusy(true);
      const result = await updatePassword(password);
      setBusy(false);
      setMessage(result.error ?? 'Password updated.');
      if (!result.error) setPassword('');
    };
    const saveUsername = async (event: React.FormEvent) => {
      event.preventDefault();
      if (usernameBusy) return;
      setUsernameBusy(true);
      setUsernameMessage(null);
      const error = await changeUsername(newUsername);
      setUsernameBusy(false);
      setUsernameMessage(error ?? 'Username updated everywhere.');
      if (!error) toast('Username updated', 'success');
    };
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/5 p-3.5">
          <div className="flex items-center gap-2 text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            <span className="text-success">{tr('Signed in', 'Connecté', 'تم تسجيل الدخول')}</span>
            <span className="text-muted">{cloudUser.email ?? cloudUser.id}</span>
          </div>
          <Button type="button" size="sm" variant="ghost" icon="logout" onClick={signOut}>{tr('Log out', 'Se déconnecter', 'تسجيل الخروج')}</Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold text-muted">Avatar image</label>
            <div className="flex items-center gap-3">
              <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} name={profile.displayName} size={48} frame={profile.avatarFrame} />
              <label className="cursor-pointer rounded-lg border border-line bg-ink-2 px-3 py-2 text-[11px] text-cream transition hover:border-accent/50">
                {busy ? 'Uploading…' : 'Choose image'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={upload} disabled={busy} />
              </label>
            </div>
            <p className="mt-1.5 text-[10px] text-muted">PNG, JPEG or WebP · up to 2 MB</p>
          </div>
          <form onSubmit={savePassword} className="space-y-2">
            <Input label={tr('New password', 'Nouveau mot de passe', 'كلمة سر جديدة')} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" minLength={6} required />
            <Button type="submit" size="sm" variant="secondary" icon="lock" disabled={busy}>Update password</Button>
          </form>
        </div>
        <form onSubmit={saveUsername} className="mt-4 rounded-xl border border-line/60 bg-ink-2/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-cream">Username</div>
              <div className="text-[10px] text-muted">Your public handle. Rooms, friends and your profile use it.</div>
            </div>
            <Badge tone="neutral">@{profile.username}</Badge>
          </div>
          <div className="mt-2 flex flex-wrap items-start gap-2">
            <div className="min-w-[180px] flex-1">
              <Input
                label={tr('New username', 'Nouveau pseudo', 'اسم مستخدم جديد')}
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16))}
                minLength={3}
                maxLength={16}
                hint="3-16 characters: a-z, 0-9 and _"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary" icon="edit" disabled={usernameBusy || newUsername === profile.username}>
              {usernameBusy ? 'Saving…' : 'Save username'}
            </Button>
          </div>
          {usernameMessage && <p className="mt-1.5 text-[10px] text-muted">{usernameMessage}</p>}
        </form>
        {message && <p className="text-[11px] text-muted">{message}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex items-center gap-1.5 text-[11px] text-success"><span className="h-1.5 w-1.5 rounded-full bg-success" /> Account service ready · sign in to sync your progress</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={tr('Email', 'E-mail', 'البريد الإلكتروني')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
        {mode === 'signup' && (
          <Input label={tr('Username', 'Pseudo', 'اسم المستخدم')} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} placeholder="your_name" minLength={3} maxLength={16} required />
        )}
        {mode !== 'reset' && (
          <Input label={tr('Password', 'Mot de passe', 'كلمة السر')} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" minLength={6} required />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" icon={mode === 'signin' ? 'logout' : 'plus'} disabled={busy}>
          {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMessage(null); }}>
          {mode === 'signin' ? 'Create an account instead' : 'I already have an account'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { setMode('reset'); setMessage(null); }}>
          Forgot password?
        </Button>
      </div>
      {message && <p className="text-[11px] text-muted">{message}</p>}
      {isGuest && (
        <div className="mt-4 rounded-xl border border-danger/30 bg-danger/5 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold text-cream">{tr('Log out', 'Se déconnecter', 'تسجيل الخروج')}</div>
              <p className="mt-0.5 text-[10px] text-muted">{tr('Leave this guest session and return to the welcome screen. Your saved guest stays on this device.', 'Quitter cette session invité et revenir à l’accueil. Votre invité enregistré reste sur cet appareil.', 'اترك جلسة الضيف وارجع إلى شاشة الترحيب. ضيفك المحفوظ يبقى على هذا الجهاز.')}</p>
            </div>
            <Button type="button" size="sm" variant="danger" icon="logout" onClick={signOut}>{tr('Log out', 'Se déconnecter', 'تسجيل الخروج')}</Button>
          </div>
        </div>
      )}
      {deleteBox}
      {deleteModal}
    </form>
  );
}

export function Settings() {
  const { profile, settings, updateSettings, updateProfile, tr, systemSettings, go, toast } = useApp();
  const [browserNotif, setBrowserNotif] = useState<string>(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const enableBrowserNotifications = async () => {
    if (!('Notification' in window)) {
      toast(tr('Browser notifications are not supported here.', 'Les notifications du navigateur ne sont pas prises en charge ici.', 'إشعارات المتصفح غير مدعومة هنا.'), 'error');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserNotif(perm);
    if (perm === 'granted') {
      updateSettings({ notifications: true });
      try { new Notification('MIMO DRAW', { body: tr('Friend-request notifications are on.', 'Les notifications de demandes d’ami sont activées.', 'إشعارات طلبات الصداقة مفعّلة.'), tag: 'mimo-test' }); } catch { /* best effort */ }
      toast(tr('Browser notifications enabled.', 'Notifications du navigateur activées.', 'تم تفعيل إشعارات المتصفح.'), 'success');
    } else {
      toast(tr('Browser notifications were not granted.', 'Notifications du navigateur refusées.', 'لم يتم منح إشعارات المتصفح.'), 'error');
    }
  };
  const rank = rankForLevel(profile.level);
  const xpProgress = levelProgress(profile.xp, systemSettings.xpBase, systemSettings.xpExponent);

  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <PageShell className="max-w-5xl">
      <PageHeader
        kicker={tr('Make it yours', 'À votre façon', 'اجعله لك')}
        title={tr('Settings', 'Réglages', 'الإعدادات')}
        subtitle={tr('Sound, language, privacy and everything in between.', 'Son, langue, confidentialité et tout le reste.', 'الصوت واللغة والخصوصية وكل شيء بينها.')}
        action={<Badge tone="gold"><Icon name="star" size={10} /> {tr('Level', 'Niveau', 'المستوى')} {profile.level} · {rank.name}</Badge>}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[210px_1fr]">
        <aside className="hidden lg:block lg:sticky lg:top-24">
          <Card className="p-2">
            {SECTIONS.map((section) => (
              <button key={section.id} onClick={() => jump(section.id)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs text-muted transition hover:bg-white/5 hover:text-cream">
                <Icon name={section.icon} size={14} /> {section.label}
              </button>
            ))}
          </Card>
          <div className="mt-3 rounded-xl border border-line/60 bg-card/40 p-3 text-[10px] leading-relaxed text-muted">
            <Icon name="sparkles" size={11} className="me-1 inline text-accent" />
            {tr('Changes save automatically in this browser.', 'Les modifications sont enregistrées automatiquement dans ce navigateur.', 'تُحفظ التغييرات تلقائياً في هذا المتصفح.')}
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          <SectionCard id="account" title={tr('Account', 'Compte', 'الحساب')} subtitle={tr('Your identity on MIMO DRAW', 'Votre identité sur MIMO DRAW', 'هويتك في MIMO DRAW')} icon="user">
            <div className="flex flex-wrap items-center gap-4">
              <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} name={profile.displayName} size={64} frame={profile.avatarFrame} vip={Boolean(profile.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(profile as any).vipFrame} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-lg font-bold">{profile.displayName}</span>
                  <LevelBadge level={profile.level} />
                  <Badge tone={isSupabaseConfigured ? 'success' : 'neutral'}>{isSupabaseConfigured ? 'account synced' : 'guest profile'}</Badge>
                </div>
                <div className="text-xs text-muted">@{profile.username} · {flagEmoji(profile.country)} {profile.country} · joined {profile.joinedAt}</div>
                <div className="mt-2 flex items-center gap-2">
                  <Progress value={xpProgress.percent} max={100} className="max-w-xs" />
                  <span className="text-[10px] text-muted">{xpProgress.percent}% {tr('to next level', 'vers le niveau suivant', 'للمستوى التالي')}</span>
                </div>
              </div>
              {profile.isVip && systemSettings.vipEnabled ? <VipBadge /> : (
                <Button size="sm" variant="secondary" icon="crown" onClick={() => go('/vip')}>{tr('Get VIP', 'Obtenir VIP', 'احصل على VIP')}</Button>
              )}
              <Button size="sm" variant="secondary" icon="edit" onClick={() => { window.location.hash = '/profile'; }}>{tr('Edit profile', 'Modifier', 'تعديل')}</Button>
            </div>
            <div className="mt-5 border-t border-line/60 pt-4">
              <AccountConnection />
            </div>
          </SectionCard>

          <SectionCard id="appearance" title={tr('Appearance', 'Apparence', 'المظهر')} subtitle={tr('Theme accent for the whole app', 'Couleur du thème de l’application', 'سمة التطبيق بالكامل')} icon="palette">
            <div className="grid gap-2 sm:grid-cols-3">
              {THEMES.map((theme) => {
                const locked = Boolean(theme.vip && !(profile.isVip && systemSettings.vipEnabled));
                return (
                <button
                  key={theme.id}
                  onClick={() => {
                    if (locked) {
                      toast(tr('This theme is a VIP theme. Get VIP to unlock the full redesign.', 'Ce thème est un thème VIP. Obtenez le VIP pour débloquer le redesign complet.', 'هذا الثيم من ثيمات VIP. اشترك في VIP لفتح التصميم الكامل.'), 'error');
                      go('/vip');
                      return;
                    }
                    updateSettings({ theme: theme.id });
                  }}
                  className={`rounded-xl border p-3 text-start transition ${settings.theme === theme.id ? 'border-accent/70 bg-accent/8' : 'border-line bg-ink-2/40 hover:border-accent/30'} ${locked ? 'cursor-not-allowed opacity-55' : ''}`}
                >
                  <span className="mb-2 block h-9 w-full rounded-lg" style={{ background: `linear-gradient(120deg, ${theme.from}, ${theme.to})` }} />
                  <span className="flex items-center justify-between text-xs font-semibold text-cream">
                    <span className="inline-flex items-center gap-1.5">
                      {theme.name}
                      {theme.vip && <Icon name="crown" size={11} className="text-gold" />}
                      {locked && <Icon name="lock" size={11} className="text-muted" />}
                    </span>
                    {settings.theme === theme.id && <Icon name="check" size={13} className="text-accent" />}
                  </span>
                </button>
                );
              })}
            </div>
          </SectionCard>

          <SectionCard id="language" title={tr('Language', 'Langue', 'اللغة')} subtitle={tr('Interface language and text direction', 'Langue d’interface et sens du texte', 'لغة الواجهة واتجاه النص')} icon="globe">
            <div className="grid gap-2 sm:grid-cols-3">
              {UI_LANGUAGES.map((language) => (
                <button
                  key={language.id}
                  onClick={() => updateSettings({ language: language.id })}
                  className={`rounded-xl border p-3 text-start transition ${settings.language === language.id ? 'border-accent/70 bg-accent/8' : 'border-line bg-ink-2/40 hover:border-accent/30'}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-cream">{language.native}</span>
                    {settings.language === language.id && <Icon name="check" size={13} className="text-accent" />}
                  </div>
                  <div className="mt-0.5 text-[10px] text-muted">{language.label} · {language.dir.toUpperCase()}</div>
                </button>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-muted">Arabic automatically switches the whole interface to a right-to-left layout. Game words can be English, French, Arabic or Darija independently of the interface language.</p>
          </SectionCard>

          <SectionCard id="audio" title={tr('Sound & music', 'Son et musique', 'الصوت والموسيقى')} subtitle={tr('Game effects and ambient music', 'Effets sonores et musique d’ambiance', 'المؤثرات الصوتية وموسيقى الخلفية')} icon="volume">
            <Toggle checked={settings.sound} onChange={(sound) => updateSettings({ sound })} label={tr('Sound effects', 'Effets sonores', 'المؤثرات الصوتية')} description={tr('Guesses, countdown ticks, reactions and medal unlocks', 'Trouvailles, décomptes, réactions et médailles', 'التخمينات وعدّادات الوقت والتفاعلات والميداليات')} />
            <div className="my-2 border-t border-line/50" />
            <Toggle checked={settings.music} onChange={(music) => updateSettings({ music })} label={tr('Background music', 'Musique de fond', 'موسيقى الخلفية')} description={tr('A soft crimson lounge loop while you browse the lobby', 'Une boucle douce pendant que vous explorez le salon', 'موسيقى هادئة أثناء تصفح اللوبي')} />
            <div className="mt-4 rounded-xl border border-line/60 bg-ink-2/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-cream">{tr('Master volume', 'Volume général', 'الصوت الرئيسي')}</div>
                  <div className="text-[10px] text-muted">{tr('Scales every sound and the music', 'Applique à tous les sons et à la musique', 'يضبط كل الأصوات والموسيقى')}</div>
                </div>
                <span className="text-[10px] tabular-nums text-muted">{settings.volume ?? 80}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={settings.volume ?? 80}
                aria-label={tr('Master volume', 'Volume général', 'الصوت الرئيسي')}
                onChange={(event) => updateSettings({ volume: Number(event.target.value) })}
                onPointerUp={() => { if ((settings.volume ?? 80) > 0) playSound('correct', settings.sound, settings.soundVolumes); }}
                className="mt-2 h-1.5 w-full cursor-pointer accent-[#E54858]"
              />
            </div>
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{tr('Effect volume by group', 'Volume des effets par groupe', 'صوت المؤثرات حسب المجموعة')}</span>
                {!settings.sound && <Badge tone="danger">{tr('Muted', 'Coupé', 'مكتوم')}</Badge>}
              </div>
              {SOUND_GROUPS.map((group) => {
                const volume = settings.soundVolumes[group.id] ?? 0;
                const testSound = group.id === 'game' ? 'correct' : group.id === 'social' ? 'invite' : group.id === 'tools' ? 'fill' : null;
                return (
                  <div key={group.id} className={`rounded-xl border border-line/60 bg-ink-2/40 p-3 ${settings.sound ? '' : 'opacity-60'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-semibold text-cream">{group.label}</div>
                        <div className="text-[10px] text-muted">{group.description}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] tabular-nums text-muted">{Math.round(volume * 100)}%</span>
                        {testSound && <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => playSound(testSound, settings.sound, settings.soundVolumes)}>{tr('Test', 'Tester', 'تجربة')}</Button>}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(volume * 100)}
                      onChange={(event) => updateSettings({ soundVolumes: { ...settings.soundVolumes, [group.id]: Number(event.target.value) / 100 } })}
                      className="mt-2 h-1.5 w-full cursor-pointer accent-[#E54858]"
                      aria-label={`${group.label} volume`}
                    />
                  </div>
                );
              })}
              <p className="text-[10px] text-muted">{tr('The mute toggle above silences every group. Audio starts after your first tap, as browsers require.', 'Le bouton ci-dessus coupe tous les groupes. Le son démarre après votre premier toucher.', 'زر الكتم أعلاه يكتم كل المجموعات. الصوت يبدأ بعد أول لمسة كما تفرض المتصفحات.')}</p>
            </div>
          </SectionCard>

          <SectionCard id="notifications" title={tr('Notifications', 'Notifications', 'الإشعارات')} subtitle={tr('What MIMO DRAW tells you about', 'Ce que MIMO DRAW vous signale', 'ما يُعلمك به MIMO DRAW')} icon="bell">
            <Toggle checked={settings.notifications} onChange={(notifications) => updateSettings({ notifications })} label={tr('Game and friend notifications', 'Notifications de jeu et d’amis', 'إشعارات اللعبة والأصدقاء')} description={tr('Friend requests, invites and when it is your turn to draw', 'Demandes d’ami, invitations et votre tour de dessiner', 'طلبات الصداقة والدعوات ودورك في الرسم')} />
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-line/60 bg-ink-2/40 p-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-cream">{tr('Browser notifications', 'Notifications du navigateur', 'إشعارات المتصفح')}</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                  {browserNotif === 'granted'
                    ? tr('Enabled — new friend requests also pop up outside the tab.', 'Activées — les nouvelles demandes s’affichent aussi hors de l’onglet.', 'مفعّلة — طلبات الصداقة الجديدة تظهر حتى خارج التبويب.')
                    : browserNotif === 'denied'
                      ? tr('Blocked by the browser. Re-enable them in the site settings.', 'Bloquées par le navigateur. Réactivez-les dans les réglages du site.', 'محظورة من المتصفح. فعّلها من إعدادات الموقع.')
                      : tr('Also notify me about new friend requests even when this tab is in the background.', 'M’avertir aussi des nouvelles demandes même en arrière-plan.', 'نبّهني أيضاً بطلبات الصداقة الجديدة حتى عندما يكون التبويب في الخلفية.')}
                </p>
              </div>
              {browserNotif !== 'granted' && (
                <Button size="sm" variant="secondary" icon="bell" onClick={() => void enableBrowserNotifications()}>{tr('Enable', 'Activer', 'تفعيل')}</Button>
              )}
              {browserNotif === 'granted' && <Badge tone="gold"><Icon name="check" size={10} /> {tr('On', 'Activé', 'مفعّل')}</Badge>}
            </div>
          </SectionCard>

          <SectionCard id="privacy" title={tr('Privacy', 'Confidentialité', 'الخصوصية')} subtitle={tr('Who sees your profile and stats', 'Qui voit votre profil et vos stats', 'من يرى ملفك وإحصائياتك')} icon="lock">
            <div className="mb-3">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Profile visibility</span>
              <Segmented value={profile.privacy} onChange={(privacy) => updateProfile({ privacy })} options={[{ value: 'public', label: 'Public' }, { value: 'friends', label: 'Friends' }, { value: 'private', label: 'Private' }]} />
            </div>
            <div className="rounded-xl border border-line/60 bg-ink-2/40 p-3 text-[11px] leading-relaxed text-muted">
              <Icon name="shield" size={12} className="me-1 inline text-success" />
              Scores, XP and rankings can only be changed by the authoritative game server - never from the browser. Access controls protect player data and game results.
            </div>
          </SectionCard>

          <SectionCard id="accessibility" title={tr('Accessibility', 'Accessibilité', 'إمكانية الوصول')} subtitle={tr('Comfort while drawing and reading', 'Confort pour dessiner et lire', 'راحة أثناء الرسم والقراءة')} icon="eye">
            <Toggle checked={settings.reducedMotion} onChange={(reducedMotion) => updateSettings({ reducedMotion })} label={tr('Reduce motion', 'Réduire les animations', 'تقليل الحركة')} description={tr('Disable floating, bouncing and long transitions', 'Désactive les flottages et les longues transitions', 'يعطّل الحركات والانتقالات الطويلة')} />
            <div className="my-2 border-t border-line/50" />
            <Toggle checked={settings.highContrast} onChange={(highContrast) => updateSettings({ highContrast })} label={tr('High contrast', 'Contraste élevé', 'تباين عالٍ')} description={tr('Stronger borders and brighter secondary text', 'Bordures plus fortes et texte plus lumineux', 'حدود أقوى ونص أوضح')} />
            <p className="mt-3 text-[10px] text-muted">Tip: the canvas works with mouse, touch and stylus pressure-free input. Keyboard shortcuts: Ctrl+Z undo on the canvas.</p>
          </SectionCard>




        </div>
      </div>


    </PageShell>
  );
}
