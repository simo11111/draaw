import { useState } from 'react';
import { rankForLevel, useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, Icon, Input, LevelBadge, Modal, Progress, Segmented, Select, Toggle } from '../components/ui';
import { UI_LANGUAGES } from '../i18n';
import { config, configReport, isRealtimeConfigured, isSupabaseConfigured, missingConfig } from '../config';
import { signInWithEmail, signUpWithEmail, supabase, uploadAvatar, updatePassword, requestPasswordReset, signOutCloud } from '../lib/supabase';
import { flagEmoji } from '../lib/format';

const SECTIONS = [
  { id: 'account', label: 'Account', icon: 'user' as const },
  { id: 'appearance', label: 'Appearance', icon: 'palette' as const },
  { id: 'language', label: 'Language', icon: 'globe' as const },
  { id: 'audio', label: 'Sound & music', icon: 'volume' as const },
  { id: 'notifications', label: 'Notifications', icon: 'bell' as const },
  { id: 'privacy', label: 'Privacy', icon: 'lock' as const },
  { id: 'accessibility', label: 'Accessibility', icon: 'eye' as const },
  { id: 'connections', label: 'Connections', icon: 'database' as const },
  { id: 'danger', label: 'Danger zone', icon: 'alert' as const },
];

const THEMES = [
  { id: 'crimson' as const, name: 'Crimson', from: '#E54858', to: '#7A1020' },
  { id: 'ember' as const, name: 'Ember', from: '#F59E5B', to: '#8A3A12' },
  { id: 'rose' as const, name: 'Rose', from: '#F0A6FF', to: '#6F2C86' },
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
  const { profile, tr, cloudUser, updateProfile, toast } = useApp();
  const [username, setUsername] = useState(profile.username);

  if (!supabase) {
    return (
      <div className="rounded-xl border border-line/70 bg-ink-2/50 p-3.5 text-[11px] leading-relaxed text-muted">
        <div className="flex items-center gap-1.5 font-semibold text-cream"><Icon name="database" size={13} className="text-accent" /> {tr('Local demo account', 'Compte démo local', 'حساب تجريبي محلي')}</div>
        <p className="mt-1">You are playing as <span className="text-cream">{profile.displayName}</span>. Profiles, XP and matches are saved in this browser until Supabase is connected. Add your Supabase URL and publishable key to app/.env to enable real accounts.</p>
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
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/5 p-3.5">
          <div className="flex items-center gap-2 text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            <span className="text-success">Signed in</span>
            <span className="text-muted">{cloudUser.email ?? cloudUser.id}</span>
          </div>
          <Button type="button" size="sm" variant="ghost" icon="logout" onClick={() => { void signOutCloud(); }}>Sign out</Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold text-muted">Avatar image</label>
            <div className="flex items-center gap-3">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="Your avatar" className="h-12 w-12 rounded-xl border border-line object-cover" />
              ) : (
                <Avatar seed={profile.avatar} name={profile.displayName} size={48} frame={profile.avatarFrame} />
              )}
              <label className="cursor-pointer rounded-lg border border-line bg-ink-2 px-3 py-2 text-[11px] text-cream transition hover:border-accent/50">
                {busy ? 'Uploading…' : 'Choose image'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={upload} disabled={busy} />
              </label>
            </div>
            <p className="mt-1.5 text-[10px] text-muted">PNG, JPEG or WebP · up to 2 MB</p>
          </div>
          <form onSubmit={savePassword} className="space-y-2">
            <Input label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" minLength={6} required />
            <Button type="submit" size="sm" variant="secondary" icon="lock" disabled={busy}>Update password</Button>
          </form>
        </div>
        {message && <p className="text-[11px] text-muted">{message}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex items-center gap-1.5 text-[11px] text-success"><span className="h-1.5 w-1.5 rounded-full bg-success" /> Supabase connected · playing as a guest</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
        {mode === 'signup' && (
          <Input label="Username" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} placeholder="your_name" minLength={3} maxLength={20} required />
        )}
        {mode !== 'reset' && (
          <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" minLength={6} required />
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
    </form>
  );
}

export function Settings() {
  const { profile, settings, updateSettings, updateProfile, resetDemo, tr, toast } = useApp();
  const [resetOpen, setResetOpen] = useState(false);
  const rank = rankForLevel(profile.level);
  const missing = missingConfig();

  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <PageShell className="max-w-5xl">
      <PageHeader
        kicker={tr('Make it yours', 'À votre façon', 'اجعله لك')}
        title={tr('Settings', 'Réglages', 'الإعدادات')}
        subtitle={tr('Sound, language, privacy and everything in between.', 'Son, langue, confidentialité et tout le reste.', 'الصوت واللغة والخصوصية وكل شيء بينها.')}
        action={<Badge tone="gold"><Icon name="star" size={10} /> Level {profile.level} · {rank.name}</Badge>}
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
            Changes save automatically in this browser.
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          <SectionCard id="account" title={tr('Account', 'Compte', 'الحساب')} subtitle="Your identity on MIMO DRAW" icon="user">
            <div className="flex flex-wrap items-center gap-4">
              <Avatar seed={profile.avatar} name={profile.displayName} size={64} frame={profile.avatarFrame} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-lg font-bold">{profile.displayName}</span>
                  <LevelBadge level={profile.level} />
                  <Badge tone={isSupabaseConfigured ? 'success' : 'neutral'}>{isSupabaseConfigured ? 'cloud' : 'local demo'}</Badge>
                </div>
                <div className="text-xs text-muted">@{profile.username} · {flagEmoji(profile.country)} {profile.country} · joined {profile.joinedAt}</div>
                <div className="mt-2 flex items-center gap-2">
                  <Progress value={profile.xp % 500} max={500} className="max-w-xs" />
                  <span className="text-[10px] text-muted">{profile.xp % 500}/500 XP</span>
                </div>
              </div>
              <Button size="sm" variant="secondary" icon="edit" onClick={() => { window.location.hash = '/profile'; }}>{tr('Edit profile', 'Modifier', 'تعديل')}</Button>
            </div>
            <div className="mt-5 border-t border-line/60 pt-4">
              <AccountConnection />
            </div>
          </SectionCard>

          <SectionCard id="appearance" title={tr('Appearance', 'Apparence', 'المظهر')} subtitle="Theme accent and profile colour" icon="palette">
            <div className="grid gap-2 sm:grid-cols-3">
              {THEMES.map((theme) => (
                <button
                  key={theme.id}
                  onClick={() => updateSettings({ theme: theme.id })}
                  className={`rounded-xl border p-3 text-start transition ${settings.theme === theme.id ? 'border-accent/70 bg-accent/8' : 'border-line bg-ink-2/40 hover:border-accent/30'}`}
                >
                  <span className="mb-2 block h-9 w-full rounded-lg" style={{ background: `linear-gradient(120deg, ${theme.from}, ${theme.to})` }} />
                  <span className="flex items-center justify-between text-xs font-semibold text-cream">
                    {theme.name}
                    {settings.theme === theme.id && <Icon name="check" size={13} className="text-accent" />}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4">
              <Select label="Avatar frame" value={profile.avatarFrame} onChange={(e) => updateProfile({ avatarFrame: e.target.value as typeof profile.avatarFrame })}>
                {['none', 'bronze', 'silver', 'gold', 'crimson'].map((frame) => <option key={frame} value={frame}>{frame}</option>)}
              </Select>
            </div>
          </SectionCard>

          <SectionCard id="language" title={tr('Language', 'Langue', 'اللغة')} subtitle="Interface language and text direction" icon="globe">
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

          <SectionCard id="audio" title={tr('Sound & music', 'Son et musique', 'الصوت والموسيقى')} subtitle="Game effects and ambient music" icon="volume">
            <Toggle checked={settings.sound} onChange={(sound) => updateSettings({ sound })} label="Sound effects" description="Guesses, countdown ticks, reactions and medal unlocks" />
            <div className="my-2 border-t border-line/50" />
            <Toggle checked={settings.music} onChange={(music) => updateSettings({ music })} label="Background music" description="A soft crimson lounge loop while you browse the lobby" />
          </SectionCard>

          <SectionCard id="notifications" title={tr('Notifications', 'Notifications', 'الإشعارات')} subtitle="What MIMO DRAW tells you about" icon="bell">
            <Toggle checked={settings.notifications} onChange={(notifications) => updateSettings({ notifications })} label="Game and friend notifications" description="Friend requests, invites and when it is your turn to draw" />
          </SectionCard>

          <SectionCard id="privacy" title={tr('Privacy', 'Confidentialité', 'الخصوصية')} subtitle="Who sees your profile and stats" icon="lock">
            <div className="mb-3">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Profile visibility</span>
              <Segmented value={profile.privacy} onChange={(privacy) => updateProfile({ privacy })} options={[{ value: 'public', label: 'Public' }, { value: 'friends', label: 'Friends' }, { value: 'private', label: 'Private' }]} />
            </div>
            <div className="rounded-xl border border-line/60 bg-ink-2/40 p-3 text-[11px] leading-relaxed text-muted">
              <Icon name="shield" size={12} className="me-1 inline text-success" />
              Scores, XP and rankings can only be changed by the authoritative game server - never from the browser. Real authorization is enforced by Supabase row-level security once connected.
            </div>
          </SectionCard>

          <SectionCard id="accessibility" title={tr('Accessibility', 'Accessibilité', 'إمكانية الوصول')} subtitle="Comfort while drawing and reading" icon="eye">
            <Toggle checked={settings.reducedMotion} onChange={(reducedMotion) => updateSettings({ reducedMotion })} label="Reduce motion" description="Disable floating, bouncing and long transitions" />
            <div className="my-2 border-t border-line/50" />
            <Toggle checked={settings.highContrast} onChange={(highContrast) => updateSettings({ highContrast })} label="High contrast" description="Stronger borders and brighter secondary text" />
            <p className="mt-3 text-[10px] text-muted">Tip: the canvas works with mouse, touch and stylus pressure-free input. Keyboard shortcuts: Ctrl+Z undo on the canvas.</p>
          </SectionCard>

          <SectionCard id="connections" title={tr('Connections', 'Connexions', 'الاتصالات')} subtitle="Your own Supabase and Cloudflare services" icon="database">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-line/70 bg-ink-2/40 p-3">
                <div className="flex items-center justify-between"><span className="text-xs font-semibold text-cream">Supabase</span><Badge tone={isSupabaseConfigured ? 'success' : 'neutral'}>{isSupabaseConfigured ? 'configured' : 'not connected'}</Badge></div>
                <p className="mt-1.5 text-[10px] leading-relaxed text-muted">Auth, profiles, friends, match history and rankings.</p>
              </div>
              <div className="rounded-xl border border-line/70 bg-ink-2/40 p-3">
                <div className="flex items-center justify-between"><span className="text-xs font-semibold text-cream">Cloudflare rooms</span><Badge tone={isRealtimeConfigured ? 'success' : 'neutral'}>{isRealtimeConfigured ? 'configured' : 'not connected'}</Badge></div>
                <p className="mt-1.5 text-[10px] leading-relaxed text-muted">Workers + Durable Objects for live multiplayer.</p>
              </div>
            </div>
            {missing.length > 0 && (
              <div className="mt-3 rounded-xl border border-gold/25 bg-gold/5 p-3">
                <div className="text-[11px] font-semibold text-gold"><Icon name="key" size={11} className="me-1 inline" /> Missing configuration</div>
                <ul className="mt-1.5 space-y-1 font-mono text-[10px] text-muted">
                  {missing.map((item) => <li key={item.key}>- {item.key} <span className="font-body">({item.neededFor})</span></li>)}
                </ul>
                <p className="mt-2 text-[10px] text-muted">Add these to <code className="rounded bg-white/5 px-1">app/.env</code> and rebuild. See the deployment guide in the project docs.</p>
              </div>
            )}
            <pre className="mt-3 max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-ink/80 p-3 font-mono text-[10px] leading-relaxed text-muted">{configReport()}</pre>
            <div className="mt-2 text-[10px] text-muted">WebSocket endpoint: <span className="font-mono text-cream/70">{config.websocketUrl ?? 'not set'}</span></div>
          </SectionCard>

          <SectionCard id="danger" title={tr('Danger zone', 'Zone sensible', 'منطقة الخطر')} subtitle="Irreversible local actions" icon="alert">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger/5 p-3.5">
              <div>
                <div className="text-xs font-semibold text-cream">Reset demo data</div>
                <div className="text-[10px] text-muted">Clears this browser’s profile, friends, history and settings, then restores the sample MIMO profile.</div>
              </div>
              <Button variant="danger" size="sm" icon="refresh" onClick={() => setResetOpen(true)}>Reset</Button>
            </div>
          </SectionCard>
        </div>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset local demo data?"
        footer={<><Button variant="ghost" onClick={() => setResetOpen(false)}>Cancel</Button><Button variant="danger" icon="refresh" onClick={() => { resetDemo(); setResetOpen(false); toast('Demo data restored', 'success'); }}>Reset everything</Button></>}
      >
        <p className="text-sm text-muted">This removes the profile, friends, match history and preferences stored in this browser. It does not touch Supabase or any server data.</p>
      </Modal>
    </PageShell>
  );
}
