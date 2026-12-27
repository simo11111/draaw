import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, EmptyState, Icon, Input, Modal, Select, Tabs, Toggle } from '../components/ui';
import { ADMIN_AUDIT, ADMIN_REPORTS, ADMIN_USERS, ACHIEVEMENTS, DEMO_ROOMS, type AdminReport, type AdminUser } from '../data/demo';
import { WORDS, LANGUAGE_LABELS } from '../game/words';
import type { Language } from '../game/types';
import { adminApi, type AdminAchievementRow, type AdminOverview, type AdminReportRow, type AdminUserRow, type AdminWordRow, type AuditRow } from '../lib/adminApi';
import { SYSTEM_DEFAULTS, type SystemSettings } from '../lib/social';
import { config } from '../config';

type AuditEntry = { id: string; actor: string; action: string; at: string; tone: 'neutral' | 'success' | 'warn' | 'danger' };
type TabId = 'overview' | 'users' | 'rooms' | 'reports' | 'words' | 'achievements' | 'config' | 'audit';

function toAdminUser(row: AdminUserRow): AdminUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatar: row.avatar_seed ?? 'fox',
    email: '',
    role: row.role,
    status: row.status,
    level: row.level,
    matches: 0,
    reports: row.reportCount ?? 0,
    openReports: row.openReports ?? 0,
    isVip: Boolean(row.is_vip && (!row.vip_until || Date.parse(row.vip_until) > Date.now())),
    vipUntil: row.vip_until ?? null,
    joined: row.created_at.slice(0, 10),
    lastActive: '—',
  };
}

function toAdminReport(row: AdminReportRow): AdminReport {
  return {
    id: row.id,
    reporter: row.reporter?.username ?? 'player',
    target: row.reported?.username ?? 'unknown',
    reason: row.reason,
    room: row.room_code ?? 'Room',
    status: row.status === 'reviewing' ? 'open' : row.status,
    created: new Date(row.created_at).toLocaleString(),
  };
}

function toAuditEntry(row: AuditRow): AuditEntry {
  const action = [row.action, row.target_type, row.target_id].filter(Boolean).join(' ');
  return {
    id: row.id,
    actor: row.actor_id ? row.actor_id.slice(0, 8) : 'server',
    action,
    at: new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    tone: action.includes('ban') ? 'danger' : action.includes('report') ? 'warn' : 'neutral',
  };
}

const TAB_LABELS: Record<TabId, [string, string, string]> = {
  overview: ['Overview', 'Aperçu', 'نظرة عامة'],
  users: ['Users', 'Utilisateurs', 'المستخدمون'],
  rooms: ['Rooms', 'Salons', 'الغرف'],
  reports: ['Reports', 'Signalements', 'البلاغات'],
  words: ['Word packs', 'Packs de mots', 'حزم الكلمات'],
  achievements: ['Achievements', 'Succès', 'الإنجازات'],
  config: ['System settings', 'Réglages système', 'إعدادات النظام'],
  audit: ['Audit log', 'Journal d’audit', 'سجل التدقيق'],
};

const TABS: { id: TabId; label: string; icon: 'home' | 'users' | 'door' | 'flag' | 'pencil' | 'medal' | 'settings' | 'list' }[] = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'users', label: 'Users', icon: 'users' },
  { id: 'rooms', label: 'Rooms', icon: 'door' },
  { id: 'reports', label: 'Reports', icon: 'flag' },
  { id: 'words', label: 'Word packs', icon: 'pencil' },
  { id: 'achievements', label: 'Achievements', icon: 'medal' },
  { id: 'config', label: 'Game config', icon: 'settings' },
  { id: 'audit', label: 'Audit log', icon: 'list' },
];

function AdminStat({ label, value, delta, icon, tone = 'accent' }: { label: string; value: string; delta?: string; icon: Parameters<typeof Icon>[0]['name']; tone?: 'accent' | 'success' | 'gold' | 'danger' }) {
  const tones = { accent: 'text-accent bg-accent/10 border-accent/25', success: 'text-success bg-success/10 border-success/25', gold: 'text-gold bg-gold/10 border-gold/25', danger: 'text-danger bg-danger/10 border-danger/25' };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <span className={`grid h-9 w-9 place-items-center rounded-xl border ${tones[tone]}`}><Icon name={icon} size={17} /></span>
        {delta && <span className="text-[10px] font-semibold text-success">{delta}</span>}
      </div>
      <div className="mt-3 font-display text-2xl font-extrabold leading-none">{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-wider text-muted">{label}</div>
    </Card>
  );
}

export function Admin() {
  const { profile, tr, toast, friends, refreshSystemSettings } = useApp();
  const [tab, setTab] = useState<TabId>('overview');
  const [users, setUsers] = useState<AdminUser[]>(ADMIN_USERS);
  const [reports, setReports] = useState<AdminReport[]>(ADMIN_REPORTS);
  const [audit, setAudit] = useState<AuditEntry[]>(ADMIN_AUDIT as AuditEntry[]);
  const [userQuery, setUserQuery] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | AdminUser['status']>('all');
  const [rooms, setRooms] = useState(DEMO_ROOMS.map((room) => ({ ...room, open: true })));
  const [wordLang, setWordLang] = useState<Language>('en');
  const [newWord, setNewWord] = useState('');
  const [customWords, setCustomWords] = useState<Record<string, string[]>>({ en: ['mint tea', 'casbah'], fr: ['croissant'], ar: ['شاي بالنعناع'], ary: ['أتاي بالنعناع'] });
  const [achievementState, setAchievementState] = useState<Record<string, boolean>>(Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, true])));
  const [liveAchievements, setLiveAchievements] = useState<AdminAchievementRow[] | null>(null);
  const [configValues, setConfigValues] = useState<SystemSettings>(SYSTEM_DEFAULTS);
  const [savingConfig, setSavingConfig] = useState(false);
  const [confirmUser, setConfirmUser] = useState<AdminUser | null>(null);
  const [action, setAction] = useState<'ban' | 'suspend' | 'delete' | 'purge'>('ban');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveWords, setLiveWords] = useState<AdminWordRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const summary = await adminApi.overview();
        if (cancelled || !summary) return;
        setOverview(summary);
        const [usersResult, reportsResult, auditResult] = await Promise.all([
          adminApi.users(),
          adminApi.reports(),
          adminApi.audit(),
        ]);
        if (cancelled) return;
        if (usersResult) setUsers(usersResult.users.map(toAdminUser));
        if (reportsResult) setReports(reportsResult.reports.map(toAdminReport));
        if (auditResult) setAudit(auditResult.logs.map(toAuditEntry));
      } catch (error) {
        if (!cancelled) setLiveError(error instanceof Error ? error.message : 'The admin API is unavailable.');
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  // System settings load for the config tab from the live admin API.
  useEffect(() => {
    if (tab !== 'config' || !overview) return;
    let cancelled = false;
    void adminApi
      .settings()
      .then((result) => {
        if (!cancelled && result?.settings) setConfigValues({ ...SYSTEM_DEFAULTS, ...result.settings });
      })
      .catch((error: unknown) => {
        if (!cancelled) toast(error instanceof Error ? error.message : 'Could not load settings.', 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [tab, overview, toast]);

  const saveConfig = async () => {
    if (!overview) {
      toast(tr('Live admin API unavailable — changes were not saved.', 'API admin indisponible — modifications non enregistrées.', 'واجهة الأدمن غير متاحة — لم تُحفظ التغييرات.'), 'error');
      return;
    }
    setSavingConfig(true);
    try {
      const result = await adminApi.updateSettings(configValues);
      if (result?.settings) setConfigValues(result.settings);
      log({ actor: profile.username, action: 'Updated system settings', tone: 'neutral' });
      toast(tr('Configuration saved', 'Configuration enregistrée', 'تم حفظ الإعدادات'), 'success');
      void refreshSystemSettings();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save settings.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const purgeUser = async (user: AdminUser) => {
    if (!overview) {
      toast(tr('Live admin API unavailable — changes were not saved.', 'API admin indisponible — modifications non enregistrées.', 'واجهة الأدمن غير متاحة — لم تُحفظ التغييرات.'), 'error');
      setConfirmUser(null);
      return;
    }
    try {
      await adminApi.purgeUser(user.id);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      log({ actor: profile.username, action: `Purged user ${user.username}`, tone: 'danger' });
      toast(tr(`${user.displayName} permanently deleted`, `${user.displayName} définitivement supprimé`, `تم حذف ${user.displayName} نهائياً`), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not purge the account.', 'error');
    }
    setConfirmUser(null);
  };

  // Achievement catalogue from the database when the live admin API is available.
  useEffect(() => {
    if (tab !== 'achievements' || !overview) return;
    let cancelled = false;
    void adminApi
      .achievements()
      .then((result) => {
        if (!cancelled && result?.achievements) setLiveAchievements(result.achievements);
      })
      .catch((error: unknown) => {
        if (!cancelled) toast(error instanceof Error ? error.message : 'Could not load achievements.', 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [tab, overview, toast]);

  const patchAchievement = (id: string, patch: { xp?: number; active?: boolean }) => {
    if (!overview) return;
    void adminApi
      .updateAchievement(id, patch)
      .then(() => adminApi.achievements())
      .then((result) => {
        if (result?.achievements) setLiveAchievements(result.achievements);
      })
      .catch((error: unknown) => toast(error instanceof Error ? error.message : 'Could not save achievement.', 'error'));
  };

  const setVip = (user: AdminUser, days: number | null) => {
    if (!overview) {
      toast(tr('Live admin API unavailable — changes were not saved.', 'API admin indisponible — modifications non enregistrées.', 'واجهة الأدمن غير متاحة — لم تُحفظ التغييرات.'), 'error');
      return;
    }
    const vipUntil = days === null ? null : new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    const isVip = days !== null;
    setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, isVip, vipUntil } : u)));
    void adminApi
      .updateUser(user.id, { is_vip: isVip, vip_until: vipUntil })
      .then(() => Promise.all([adminApi.users(), adminApi.audit()]))
      .then(([usersResult, auditResult]) => {
        if (usersResult) setUsers(usersResult.users.map(toAdminUser));
        if (auditResult) setAudit(auditResult.logs.map(toAuditEntry));
      })
      .catch((error: unknown) => {
        toast(error instanceof Error ? error.message : 'Could not update VIP.', 'error');
        setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, isVip: user.isVip, vipUntil: user.vipUntil } : u)));
      });
  };

  // The word inventory comes from the Worker when the live admin API is available.
  useEffect(() => {
    if (tab !== 'words' || !overview) {
      setLiveWords(null);
      return;
    }
    let cancelled = false;
    void adminApi
      .words(wordLang)
      .then((result) => {
        if (!cancelled) setLiveWords(result?.words ?? null);
      })
      .catch((error: unknown) => {
        if (!cancelled) toast(error instanceof Error ? error.message : 'Could not load words.', 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [tab, overview, wordLang, toast]);

  // Live room directory for the monitoring tab (same public endpoint as the lobby).
  useEffect(() => {
    const base = config.apiBaseUrl?.replace(/\/+$/, '');
    if (tab !== 'rooms' || !base) return;
    let cancelled = false;
    void fetch(`${base}/lobby/rooms`, { headers: { accept: 'application/json' } })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { rooms?: { code: string; name: string; host: string; hostAvatar: string; language: 'en' | 'fr' | 'ar' | 'ary'; players: number; maxPlayers: number; pointsGoal: number; roundSeconds: number; tags: string[]; hasPassword: boolean }[] } | null) => {
        if (cancelled || !Array.isArray(body?.rooms)) return;
        setRooms(
          body.rooms.map((room) => ({
            code: room.code,
            name: room.name,
            host: room.host,
            hostAvatar: room.hostAvatar,
            language: room.language,
            players: room.players,
            maxPlayers: room.maxPlayers,
            pointsGoal: room.pointsGoal,
            roundSeconds: room.roundSeconds,
            tags: room.tags,
            private: room.hasPassword,
            open: true,
          })),
        );
      })
      .catch(() => {
        /* keep whatever is shown when the directory is offline */
      });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  if (profile.role !== 'admin') {
    return (
      <PageShell className="max-w-2xl">
        <Card><EmptyState icon="shield" title={tr('Administrators only', 'Administrateurs uniquement', 'للمشرفين فقط')} text={tr('This dashboard is protected. Your account does not have the administrator role.', 'Ce tableau de bord est protégé. Votre compte n’a pas le rôle administrateur.', 'هذه اللوحة محمية. حسابك لا يملك دور المشرف.')} action={<Button variant="secondary" icon="home" onClick={() => { window.location.hash = '/lobby'; }}>Back to lobby</Button>} /></Card>
      </PageShell>
    );
  }

  const log = (entry: Omit<AuditEntry, 'id' | 'at'>) => {
    setAudit((prev) => [{ ...entry, id: `audit_${Date.now()}`, at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }, ...prev]);
  };

  const moderate = (user: AdminUser, nextStatus: AdminUser['status']) => {
    if (!overview) {
      toast(tr('Live admin API unavailable — changes were not saved.', 'API admin indisponible — modifications non enregistrées.', 'واجهة الأدمن غير متاحة — لم تُحفظ التغييرات.'), 'error');
      setConfirmUser(null);
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, status: nextStatus } : u)));
    log({ actor: profile.username, action: `${nextStatus === 'banned' ? 'Banned' : nextStatus === 'suspended' ? 'Suspended' : 'Reactivated'} user ${user.username}`, tone: nextStatus === 'active' ? 'success' : 'danger' });
    toast(`${user.displayName} is now ${nextStatus}`, nextStatus === 'active' ? 'success' : 'info');
    setConfirmUser(null);
    void adminApi
      .updateUser(user.id, { status: nextStatus, reason: `Set to ${nextStatus} from the admin studio.` })
      .then(() => Promise.all([adminApi.users(), adminApi.audit()]))
      .then(([usersResult, auditResult]) => {
        if (usersResult) setUsers(usersResult.users.map(toAdminUser));
        if (auditResult) setAudit(auditResult.logs.map(toAuditEntry));
      })
      .catch((error: unknown) => {
        toast(error instanceof Error ? error.message : 'The admin request failed.', 'error');
        setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, status: user.status } : u)));
      });
  };

  const reloadWords = async () => {
    const result = await adminApi.words(wordLang);
    if (result) setLiveWords(result.words);
  };

  const addWord = () => {
    const clean = newWord.trim();
    if (!clean) return;
    if (overview) {
      void adminApi
        .addWord({ word: clean, language: wordLang })
        .then(reloadWords)
        .then(() => {
          setNewWord('');
          toast('Word added to the server pack', 'success');
        })
        .catch((error: unknown) => toast(error instanceof Error ? error.message : 'Could not add the word.', 'error'));
      return;
    }
    setCustomWords((prev) => ({ ...prev, [wordLang]: [...(prev[wordLang] ?? []), clean] }));
    setNewWord('');
    log({ actor: profile.username, action: `Added custom word “${clean}” (${wordLang})`, tone: 'success' });
    toast('Word added to the pack', 'success');
  };

  const disableWord = (id: string) => {
    void adminApi
      .updateWord(id, { active: false })
      .then(reloadWords)
      .then(() => toast('Word disabled', 'success'))
      .catch((error: unknown) => toast(error instanceof Error ? error.message : 'Could not disable the word.', 'error'));
  };

  const filteredUsers = users.filter((user) => {
    if (userFilter !== 'all' && user.status !== userFilter) return false;
    if (!userQuery) return true;
    return `${user.username} ${user.displayName} ${user.email}`.toLowerCase().includes(userQuery.toLowerCase());
  });
  const openReports = reports.filter((report) => report.status === 'open').length;

  const resolveReport = (report: AdminReport, status: 'resolved' | 'dismissed') => {
    setReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, status } : r)));
    log({ actor: profile.username, action: `${status === 'resolved' ? 'Resolved' : 'Dismissed'} report ${report.id} against ${report.target}`, tone: status === 'resolved' ? 'success' : 'neutral' });
    toast(`Report ${status}`, 'success');
    if (!overview) return;
    void adminApi
      .updateReport(report.id, status)
      .then(() => Promise.all([adminApi.reports(), adminApi.audit()]))
      .then(([reportsResult, auditResult]) => {
        if (reportsResult) setReports(reportsResult.reports.map(toAdminReport));
        if (auditResult) setAudit(auditResult.logs.map(toAuditEntry));
      })
      .catch((error: unknown) => {
        toast(error instanceof Error ? error.message : 'The admin request failed.', 'error');
      });
  };

  return (
    <PageShell className="max-w-6xl">
      <PageHeader
        kicker={tr('Staff only', 'Réservé à l’équipe', 'للطاقم فقط')}
        title={<span className="flex items-center gap-2"><Icon name="shield" size={26} className="text-accent" /> {tr('Admin studio', 'Studio admin', 'استوديو الإدارة')}</span>}
        subtitle={tr('Moderation, rooms, word packs and the health of the whole platform.', 'Modération, salons, mots et santé de la plateforme.', 'الإشراف والغرف وحزم الكلمات وصحة المنصة.')}
        action={<div className="flex items-center gap-2"><Badge tone="gold"><Icon name="crown" size={10} /> {profile.username}</Badge><Badge tone="success"><span className="h-1.5 w-1.5 rounded-full bg-success" /> systems nominal</Badge></div>}
      />

      <div className={`mb-4 flex items-start gap-2 rounded-xl border px-4 py-2.5 text-[11px] leading-relaxed ${liveError ? 'border-danger/30 bg-danger/5 text-danger' : overview ? 'border-success/30 bg-success/5 text-success' : 'border-gold/25 bg-gold/5 text-gold/90'}`}>
        <Icon name="alert" size={13} className="mt-0.5 shrink-0" />
        {liveError
          ? `Admin API: ${liveError} Showing demo data instead.`
          : overview
            ? 'Connected to the live admin API. Every action is authorised by the Worker, written to Supabase and recorded in the audit log.'
            : tr(
                'Demo administrator view. In production, the Worker verifies the session and Supabase RLS protects every admin table - the browser alone is never trusted.',
                'Vue administrateur démo. En production, le Worker vérifie la session et Supabase RLS protège chaque table admin.',
                'عرض مشرف تجريبي. في الإنتاج، يتحقق الخادم من الجلسة وتحمي Supabase كل جدول إداري.',
              )}
      </div>

      <Card className="mb-5 overflow-hidden p-1.5">
        <Tabs tabs={TABS.map((item) => ({ ...item, label: tr(...TAB_LABELS[item.id]) }))} value={tab} onChange={(id) => setTab(id as TabId)} />
      </Card>

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <AdminStat label="Registered players" value={overview ? overview.users.toLocaleString() : '12,406'} delta={overview ? 'live' : '+4.2%'} icon="users" />
            <AdminStat label="Rooms open now" value={String(rooms.filter((r) => r.open).length)} delta="live" icon="door" tone="success" />
            <AdminStat label="Open reports" value={String(openReports)} delta={openReports > 2 ? 'needs review' : 'healthy'} icon="flag" tone={openReports > 2 ? 'danger' : 'gold'} />
            <AdminStat label="Finished matches" value={overview ? overview.matches.toLocaleString() : '3,182'} delta={overview ? 'stored' : '+11%'} icon="play" tone="gold" />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-sm font-bold">Matches this week</h2>
                  <p className="text-[10px] text-muted">Server-validated games, last 7 days</p>
                </div>
                <Badge tone="success">+18%</Badge>
              </div>
              <div className="mt-5 flex h-36 items-stretch gap-2">
                {[62, 78, 55, 90, 72, 84, 96].map((height, index) => (
                  <div key={index} className="group flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <span className="text-[9px] text-muted opacity-0 transition group-hover:opacity-100">{height * 32}</span>
                    <div className="w-full rounded-t-md bg-gradient-to-t from-crimson to-accent/70 transition group-hover:to-accent" style={{ height: `${height}%` }} />
                    <span className="text-[9px] text-muted">{['M', 'T', 'W', 'T', 'F', 'S', 'S'][index]}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="font-display text-sm font-bold">Language mix</h2>
              <div className="mt-4 space-y-3">
                {[
                  { label: 'English', value: 46, color: '#8FC9FF' },
                  { label: 'Français', value: 24, color: '#F5C66B' },
                  { label: 'العربية', value: 21, color: '#4FD1A1' },
                  { label: 'Darija', value: 9, color: '#E54858' },
                ].map((row) => (
                  <div key={row.label}>
                    <div className="mb-1 flex justify-between text-[10px]"><span className="text-cream">{row.label}</span><span className="text-muted">{row.value}%</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full" style={{ width: `${row.value}%`, background: row.color }} /></div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line/60 px-4 py-3"><h2 className="text-xs font-bold uppercase tracking-wider text-muted">Latest audit events</h2><Button size="sm" variant="ghost" onClick={() => setTab('audit')}>View all</Button></div>
              <div className="divide-y divide-line/40">
                {audit.slice(0, 4).map((entry) => (
                  <div key={entry.id} className="flex items-start gap-2.5 px-4 py-2.5">
                    <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${entry.tone === 'danger' ? 'bg-danger' : entry.tone === 'success' ? 'bg-success' : entry.tone === 'warn' ? 'bg-gold' : 'bg-muted'}`} />
                    <div className="min-w-0 flex-1"><div className="text-[11px] text-cream">{entry.action}</div><div className="text-[9px] text-muted">{entry.actor} · {entry.at}</div></div>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line/60 px-4 py-3"><h2 className="text-xs font-bold uppercase tracking-wider text-muted">Reports queue</h2><Button size="sm" variant="ghost" onClick={() => setTab('reports')}>Open queue</Button></div>
              {reports.filter((r) => r.status === 'open').slice(0, 3).map((report) => (
                <div key={report.id} className="flex items-center gap-2.5 border-b border-line/40 px-4 py-2.5 last:border-0">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-danger/10 text-danger"><Icon name="flag" size={13} /></span>
                  <div className="min-w-0 flex-1"><div className="truncate text-[11px] text-cream">{report.reason}</div><div className="text-[9px] text-muted">{report.target} · {report.room}</div></div>
                  <Button size="sm" variant="secondary" onClick={() => resolveReport(report, 'resolved')}>Resolve</Button>
                </div>
              ))}
              {openReports === 0 && <p className="p-5 text-center text-xs text-muted">Queue is empty. Nice work.</p>}
            </Card>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 p-4">
            <div className="relative">
              <Icon name="search" size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="Search users…" className="h-9 w-56 rounded-xl border border-line bg-ink-2 ps-8 pe-3 text-xs focus:border-accent/60 focus:outline-none" />
            </div>
            <div className="flex items-center gap-1.5">
              {(['all', 'active', 'suspended', 'banned', 'deleted'] as const).map((filter) => (
                <button key={filter} onClick={() => setUserFilter(filter)} className={`rounded-pill border px-2.5 py-1 text-[10px] capitalize transition ${userFilter === filter ? 'border-accent/60 bg-accent/15 text-cream' : 'border-line text-muted'}`}>{filter}</button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-start text-xs">
              <thead>
                <tr className="border-b border-line/60 text-[9px] uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5 text-start font-semibold">User</th>
                  <th className="px-3 py-2.5 text-start font-semibold">Role</th>
                  <th className="px-3 py-2.5 text-start font-semibold">Status</th>
                  <th className="px-3 py-2.5 text-start font-semibold">Level</th>
                  <th className="px-3 py-2.5 text-start font-semibold">VIP</th>
                  <th className="px-3 py-2.5 text-start font-semibold">Reports</th>
                  <th className="px-4 py-2.5 text-end font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/40">
                {filteredUsers.map((user) => (
                  <tr key={user.id} className="transition hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar seed={user.avatar} size={28} />
                        <div><div className="font-semibold text-cream">{user.displayName}</div><div className="text-[9px] text-muted">@{user.username} · {user.email}</div></div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5"><Badge tone={user.role === 'admin' ? 'gold' : user.role === 'moderator' ? 'accent' : 'neutral'}>{user.role}</Badge></td>
                    <td className="px-3 py-2.5"><span className={`inline-flex items-center gap-1 text-[10px] capitalize ${user.status === 'active' ? 'text-success' : user.status === 'suspended' ? 'text-gold' : 'text-danger'}`}><span className={`h-1.5 w-1.5 rounded-full ${user.status === 'active' ? 'bg-success' : user.status === 'suspended' ? 'bg-gold' : 'bg-danger'}`} />{user.status}</span></td>
                    <td className="px-3 py-2.5 text-muted">{user.level}</td>
                    <td className="px-3 py-2.5">
                      {user.isVip ? (
                        <span className="inline-flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 font-semibold text-gold"><Icon name="crown" size={12} /> VIP</span>
                          <span className="text-[9px] text-muted">{user.vipUntil ? `until ${user.vipUntil.slice(0, 10)}` : 'lifetime'}</span>
                          <Button size="sm" variant="ghost" className="!h-6 !px-1.5 !text-[9px]" onClick={() => setVip(user, null)}>Revoke</Button>
                        </span>
                      ) : (
                        <Button size="sm" variant="ghost" className="!h-6 !px-1.5 !text-[9px] text-gold" icon="crown" onClick={() => setVip(user, 30)}>Grant 30d</Button>
                      )}
                    </td>
                    <td className="px-3 py-2.5">{user.reports > 0 ? <span className="font-semibold text-danger">{user.reports}{user.openReports ? <span className="font-normal"> ({user.openReports} open)</span> : null}</span> : <span className="text-muted">0</span>}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        {user.status === 'deleted' ? (
                          <>
                            <Button size="sm" variant="secondary" icon="check" onClick={() => moderate(user, 'active')}>Restore</Button>
                            <Button size="sm" variant="ghost" className="text-danger" icon="trash" onClick={() => { setConfirmUser(user); setAction('purge'); }}>Purge</Button>
                          </>
                        ) : user.status === 'active' ? (
                          <>
                            <Button size="sm" variant="ghost" icon="alert" onClick={() => { setConfirmUser(user); setAction('suspend'); }}>Suspend</Button>
                            <Button size="sm" variant="ghost" className="text-danger" icon="ban" onClick={() => { setConfirmUser(user); setAction('ban'); }}>Ban</Button>
                            <Button size="sm" variant="ghost" className="text-danger" icon="trash" onClick={() => { setConfirmUser(user); setAction('delete'); }}>Delete</Button>
                          </>
                        ) : (
                          <>
                            <Button size="sm" variant="secondary" icon="check" onClick={() => moderate(user, 'active')}>Reactivate</Button>
                            <Button size="sm" variant="ghost" className="text-danger" icon="trash" onClick={() => { setConfirmUser(user); setAction('delete'); }}>Delete</Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredUsers.length === 0 && <div className="p-8 text-center text-xs text-muted">No users match that search.</div>}
        </Card>
      )}

      {tab === 'rooms' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {rooms.map((room) => (
            <Card key={room.code} className={`p-4 ${!room.open ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-1.5"><h3 className="text-sm font-semibold text-cream">{room.name}</h3><Badge tone={room.open ? 'success' : 'danger'}>{room.open ? 'live' : 'closed'}</Badge></div>
                  <div className="mt-0.5 text-[10px] text-muted">{room.host} · {room.language.toUpperCase()} · {room.players}/{room.maxPlayers} players · {room.pointsGoal ? `${room.pointsGoal} pts` : 'endless'}</div>
                </div>
                <span className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[9px] tracking-widest text-muted">{room.code}</span>
              </div>
              <div className="mt-3 flex items-center gap-1.5">
                <Button size="sm" variant="secondary" icon="eye" onClick={() => toast('Room previews are available from the lobby')}>Inspect</Button>
                <Button size="sm" variant="ghost" icon="door" disabled={!room.open} onClick={() => { setRooms((prev) => prev.map((r) => (r.code === room.code ? { ...r, open: false } : r))); log({ actor: profile.username, action: `Closed room ${room.code} (${room.name})`, tone: 'warn' }); toast(`Room ${room.code} closed`, 'success'); }}>Force close</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'reports' && (
        <Card className="overflow-hidden">
          {reports.map((report) => (
            <div key={report.id} className="flex flex-wrap items-center gap-3 border-b border-line/40 px-4 py-3 last:border-0">
              <span className={`grid h-8 w-8 place-items-center rounded-lg ${report.status === 'open' ? 'bg-danger/10 text-danger' : report.status === 'resolved' ? 'bg-success/10 text-success' : 'bg-white/5 text-muted'}`}><Icon name="flag" size={14} /></span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-cream">{report.reason}</div>
                <div className="text-[10px] text-muted">{report.reporter} reported {report.target} · {report.room} · {report.created}</div>
              </div>
              <Badge tone={report.status === 'open' ? 'danger' : report.status === 'resolved' ? 'success' : 'neutral'}>{report.status}</Badge>
              {report.status === 'open' && (
                <div className="flex gap-1.5">
                  <Button size="sm" variant="secondary" icon="check" onClick={() => resolveReport(report, 'resolved')}>Resolve</Button>
                  <Button size="sm" variant="ghost" icon="x" onClick={() => resolveReport(report, 'dismissed')}>Dismiss</Button>
                </div>
              )}
            </div>
          ))}
        </Card>
      )}

      {tab === 'words' && (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Word inventory</h2>
              <Select value={wordLang} onChange={(e) => setWordLang(e.target.value as Language)} className="h-8 w-40 text-xs">
                {(Object.keys(LANGUAGE_LABELS) as Language[]).map((lang) => <option key={lang} value={lang}>{LANGUAGE_LABELS[lang].native}</option>)}
              </Select>
            </div>
            <div className="grid gap-2 p-4 sm:grid-cols-2">
              {Object.entries(
                WORDS.filter((word) => word.language === wordLang).reduce<Record<string, number>>((acc, word) => {
                  acc[word.category] = (acc[word.category] ?? 0) + 1;
                  return acc;
                }, {}),
              ).map(([category, count]) => (
                <div key={category} className="flex items-center justify-between rounded-xl border border-line/60 bg-ink-2/40 px-3 py-2.5">
                  <div><div className="text-xs font-semibold capitalize text-cream">{category}</div><div className="text-[9px] text-muted">{count} server words</div></div>
                  <Badge tone="success">approved</Badge>
                </div>
              ))}
            </div>
            <div className="border-t border-line/60 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-muted">
                  {liveWords ? `Server words (${LANGUAGE_LABELS[wordLang].native})` : `Custom words (${LANGUAGE_LABELS[wordLang].native})`}
                </span>
                {liveWords && <Badge tone="success">{liveWords.filter((word) => word.active).length} active</Badge>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {liveWords
                  ? liveWords.filter((word) => word.active).map((word) => (
                      <span key={word.id} className="inline-flex items-center gap-1 rounded-pill border border-line bg-card px-2.5 py-1 text-[11px] text-cream">
                        {word.word}
                        <span className="text-[8px] uppercase text-muted">{word.difficulty}</span>
                        <button onClick={() => disableWord(word.id)} className="text-muted hover:text-danger" aria-label={`Disable ${word.word}`}><Icon name="x" size={10} /></button>
                      </span>
                    ))
                  : (customWords[wordLang] ?? []).map((word) => (
                      <span key={word} className="inline-flex items-center gap-1 rounded-pill border border-line bg-card px-2.5 py-1 text-[11px] text-cream">
                        {word}
                        <button onClick={() => setCustomWords((prev) => ({ ...prev, [wordLang]: (prev[wordLang] ?? []).filter((w) => w !== word) }))} className="text-muted hover:text-danger" aria-label={`Remove ${word}`}><Icon name="x" size={10} /></button>
                      </span>
                    ))}
                {(liveWords ? liveWords.filter((word) => word.active) : (customWords[wordLang] ?? [])).length === 0 && <span className="text-[11px] text-muted">None yet.</span>}
              </div>
            </div>
          </Card>
          <Card className="p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted">Add a word</h3>
            <div className="mt-3 space-y-2">
              <Input value={newWord} onChange={(e) => setNewWord(e.target.value)} placeholder="e.g. mint tea" maxLength={30} />
              <Button
                className="w-full"
                size="sm"
                icon="plus"
                onClick={addWord}
              >
                Add to {LANGUAGE_LABELS[wordLang].native}
              </Button>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-muted">
              {liveWords
                ? 'Words are stored in Supabase and served to rooms by the game server. Disabling one removes it from future turns.'
                : 'Custom words appear in room word choices for the matching language. Connect the admin API to store them in Supabase.'}
            </p>
          </Card>
        </div>
      )}

      {tab === 'achievements' && (
        <Card className="overflow-hidden">
          <div className="border-b border-line/60 p-4 text-xs font-bold uppercase tracking-wider text-muted">Achievement catalogue</div>
          <div className="divide-y divide-line/40">
            {((liveAchievements ?? ACHIEVEMENTS) as unknown as { id: string; title: string; desc?: string; description?: string; icon: string; color: string; xp: number; rarity: string; active?: boolean }[]).map((achievement) => {
              const descText = achievement.desc ?? achievement.description ?? '';
              const isActive = achievement.active ?? achievementState[achievement.id] ?? true;
              return (
              <div key={achievement.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-full border" style={{ borderColor: achievement.color, background: `${achievement.color}18` }}><Icon name={achievement.icon as Parameters<typeof Icon>[0]['name']} size={14} /></span>
                <div className="min-w-0 flex-1"><div className="text-xs font-semibold text-cream">{achievement.title}</div><div className="text-[10px] text-muted">{descText}</div></div>
                <Badge tone="neutral">{achievement.rarity}</Badge>
                <span className="inline-flex items-center gap-1 text-[10px] text-gold">+<input
                  type="number"
                  key={`${achievement.id}-${achievement.xp}`}
                  defaultValue={achievement.xp}
                  min={0}
                  max={10000}
                  aria-label={`${achievement.title} XP`}
                  onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== achievement.xp) patchAchievement(achievement.id, { xp: v }); }}
                  className="w-16 rounded-md border border-line bg-ink px-1.5 py-1 text-[11px] text-gold focus:border-accent/60 focus:outline-none"
                /> XP</span>
                <div className="w-24"><Toggle checked={isActive} onChange={(v) => { setAchievementState((prev) => ({ ...prev, [achievement.id]: v })); setLiveAchievements((prev) => (prev ? prev.map((a) => (a.id === achievement.id ? { ...a, active: v } : a)) : prev)); log({ actor: profile.username, action: `${v ? 'Enabled' : 'Disabled'} achievement ${achievement.title}`, tone: v ? 'success' : 'warn' }); patchAchievement(achievement.id, { active: v }); }} label="" /></div>
              </div>
              );
            })}
          </div>
        </Card>
      )}

      {tab === 'config' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Game defaults</h2>
              <p className="mt-1 text-[11px] text-muted">Applied to newly created rooms. Existing rooms keep their settings.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Input label="Default max players" type="number" min={2} max={50} value={configValues.defaultMaxPlayers} onChange={(e) => setConfigValues({ ...configValues, defaultMaxPlayers: Number(e.target.value) })} />
                <Input label="Default points target" type="number" min={0} max={7000} value={configValues.defaultPointsGoal} onChange={(e) => setConfigValues({ ...configValues, defaultPointsGoal: Number(e.target.value) })} />
                <Input label="Turn seconds" type="number" min={30} max={180} value={configValues.defaultRoundSeconds} onChange={(e) => setConfigValues({ ...configValues, defaultRoundSeconds: Number(e.target.value) })} />
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Scoring</h2>
              <p className="mt-1 text-[11px] text-muted">Points for the 1st to 5th correct guesser (later guessers get the 5th value).</p>
              <div className="mt-3 grid grid-cols-5 gap-2">
                {configValues.guessPoints.map((points, i) => (
                  <Input key={i} label={`${i + 1}${i === 0 ? 'st' : i === 1 ? 'nd' : i === 2 ? 'rd' : 'th'}`} type="number" min={0} max={5000} value={points} onChange={(e) => { const next = [...configValues.guessPoints]; next[i] = Number(e.target.value); setConfigValues({ ...configValues, guessPoints: next }); }} />
                ))}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Input label="Drawer points per guesser" type="number" min={0} max={500} value={configValues.drawerPerGuess} onChange={(e) => setConfigValues({ ...configValues, drawerPerGuess: Number(e.target.value) })} />
                <Input label="All-guessed bonus" type="number" min={0} max={1000} value={configValues.drawerAllBonus} onChange={(e) => setConfigValues({ ...configValues, drawerAllBonus: Number(e.target.value) })} />
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Timers</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Input label="Choosing seconds" type="number" min={3} max={60} value={configValues.choosingSeconds} onChange={(e) => setConfigValues({ ...configValues, choosingSeconds: Number(e.target.value) })} />
                <Input label="Round-end seconds" type="number" min={1} max={30} value={configValues.roundEndSeconds} onChange={(e) => setConfigValues({ ...configValues, roundEndSeconds: Number(e.target.value) })} />
                <Input label="Host grace seconds" type="number" min={0} max={300} value={configValues.hostGraceSeconds} onChange={(e) => setConfigValues({ ...configValues, hostGraceSeconds: Number(e.target.value) })} />
              </div>
              <Button className="mt-4" size="sm" icon="check" disabled={savingConfig} onClick={() => void saveConfig()}>{savingConfig ? 'Saving…' : 'Save configuration'}</Button>
            </Card>
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">XP curve & limits</h2>
              <p className="mt-1 text-[11px] text-muted">XP needed for level L = base × (L−1)^exponent. Higher exponent = harder late levels.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Input label="XP base" type="number" min={50} max={5000} value={configValues.xpBase} onChange={(e) => setConfigValues({ ...configValues, xpBase: Number(e.target.value) })} />
                <Input label="XP exponent" type="number" min={1} max={2.5} step={0.05} value={configValues.xpExponent} onChange={(e) => setConfigValues({ ...configValues, xpExponent: Number(e.target.value) })} />
                <Input label="Empty-room grace (s)" type="number" min={5} max={600} value={configValues.emptyRoomGraceSeconds} onChange={(e) => setConfigValues({ ...configValues, emptyRoomGraceSeconds: Number(e.target.value) })} />
                <Input label="Presence stale (s)" type="number" min={10} max={600} value={configValues.presenceStaleSeconds} onChange={(e) => setConfigValues({ ...configValues, presenceStaleSeconds: Number(e.target.value) })} />
                <Input label="Invite TTL (min)" type="number" min={1} max={120} value={configValues.inviteTtlMinutes} onChange={(e) => setConfigValues({ ...configValues, inviteTtlMinutes: Number(e.target.value) })} />
                <Input label="Report cooldown (s)" type="number" min={0} max={3600} value={configValues.reportCooldownSeconds} onChange={(e) => setConfigValues({ ...configValues, reportCooldownSeconds: Number(e.target.value) })} />
                <Input label="Join attempts / min" type="number" min={1} max={60} value={configValues.joinRatePerMin} onChange={(e) => setConfigValues({ ...configValues, joinRatePerMin: Number(e.target.value) })} />
                <Input label="Chat msgs / 10s" type="number" min={1} max={60} value={configValues.chatRatePer10s} onChange={(e) => setConfigValues({ ...configValues, chatRatePer10s: Number(e.target.value) })} />
                <Input label="Draw events / 10s" type="number" min={30} max={1000} value={configValues.strokeRatePer10s} onChange={(e) => setConfigValues({ ...configValues, strokeRatePer10s: Number(e.target.value) })} />
              </div>
            </Card>
          </div>
          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Features & access</h2>
              <div className="mt-3 space-y-2">
                {([
                  ['maintenanceMode', 'Maintenance mode', 'Blocks room joins for non-admins'],
                  ['registrationsOpen', 'New registrations open', 'Guest + email sign-up'],
                  ['chatEnabled', 'Room chat enabled', 'Free chat in rooms (guessing still works)'],
                  ['dmEnabled', 'Private messages enabled', 'Friend DMs'],
                  ['reportsEnabled', 'Reports enabled', 'Players can file reports'],
                  ['vipEnabled', 'VIP features enabled', 'Animated frames, badges and VIP join sound'],
                ] as const).map(([key, label, desc]) => (
                  <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line/60 bg-ink-2/40 px-3 py-2.5">
                    <span><span className="block text-xs font-semibold text-cream">{label}</span><span className="block text-[10px] text-muted">{desc}</span></span>
                    <input type="checkbox" checked={configValues[key]} onChange={(e) => setConfigValues({ ...configValues, [key]: e.target.checked })} className="h-4 w-4 shrink-0 accent-[#E54858]" />
                  </label>
                ))}
              </div>
              <div className="mt-3">
                <Input label="Maintenance message (optional)" value={configValues.maintenanceText} maxLength={300} onChange={(e) => setConfigValues({ ...configValues, maintenanceText: e.target.value })} placeholder="Shown instead of the default maintenance text" />
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Announcement banner</h2>
              <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line/60 bg-ink-2/40 px-3 py-2.5">
                <span className="text-xs font-semibold text-cream">Show announcement</span>
                <input type="checkbox" checked={configValues.announcementEnabled} onChange={(e) => setConfigValues({ ...configValues, announcementEnabled: e.target.checked })} className="h-4 w-4 shrink-0 accent-[#E54858]" />
              </label>
              <Input label="Announcement text" value={configValues.announcementText} maxLength={300} onChange={(e) => setConfigValues({ ...configValues, announcementText: e.target.value })} placeholder="e.g. Weekend tournament at 8pm!" />
            </Card>
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Server health</h2>
              <div className="mt-3 space-y-3 text-xs">
                {[
                  { label: 'Cloudflare Worker API', value: overview ? 'operational' : 'unavailable', ok: Boolean(overview) },
                  { label: 'Durable Object rooms', value: overview ? 'operational' : 'unavailable', ok: Boolean(overview) },
                  { label: 'Supabase database', value: overview ? 'operational' : 'unavailable', ok: Boolean(overview) },
                  { label: 'Admin API', value: overview ? 'operational' : 'unavailable', ok: Boolean(overview) },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between rounded-lg border border-line/50 bg-ink-2/40 px-3 py-2">
                    <span className="text-cream/85">{row.label}</span>
                    <span className={`inline-flex items-center gap-1 text-[10px] ${row.ok ? 'text-success' : 'text-gold'}`}><span className={`h-1.5 w-1.5 rounded-full ${row.ok ? 'bg-success' : 'bg-gold'}`} />{row.value}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-muted">Health reflects the live Admin API (overview). Settings save to the database and apply to new rooms immediately.</p>
            </Card>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line/60 px-4 py-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Administrative audit log</h2>
            <Button size="sm" variant="ghost" icon="download" onClick={() => toast('Audit export is available once Supabase is connected')}>Export</Button>
          </div>
          <div className="divide-y divide-line/40">
            {audit.map((entry) => (
              <div key={entry.id} className="flex items-start gap-3 px-4 py-2.5">
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${entry.tone === 'danger' ? 'bg-danger' : entry.tone === 'success' ? 'bg-success' : entry.tone === 'warn' ? 'bg-gold' : 'bg-muted'}`} />
                <div className="min-w-0 flex-1"><div className="text-[11px] text-cream">{entry.action}</div><div className="text-[9px] text-muted">{entry.actor} · {entry.at}</div></div>
                <Badge tone="neutral">{entry.tone}</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mt-4 text-[10px] text-muted">{friends.length} friends · {users.length} users loaded · {reports.length} reports · session {profile.id.slice(0, 10)}</div>

      <Modal
        open={Boolean(confirmUser)}
        onClose={() => setConfirmUser(null)}
        title={action === 'ban' ? 'Ban this user?' : action === 'suspend' ? 'Suspend this user?' : action === 'delete' ? 'Delete this account?' : 'Purge this account permanently?'}
        footer={<><Button variant="ghost" onClick={() => setConfirmUser(null)}>Cancel</Button><Button variant="danger" icon={action === 'ban' ? 'ban' : action === 'suspend' ? 'alert' : 'trash'} onClick={() => { if (!confirmUser) return; if (action === 'purge') void purgeUser(confirmUser); else moderate(confirmUser, action === 'ban' ? 'banned' : action === 'delete' ? 'deleted' : 'suspended'); }}>{action === 'ban' ? 'Ban user' : action === 'suspend' ? 'Suspend 3 days' : action === 'delete' ? 'Delete account' : 'Purge permanently'}</Button></>}
      >
        <p className="text-sm text-muted">{confirmUser?.displayName} (@{confirmUser?.username}) {tr(
          action === 'ban' ? 'will be permanently banned' : action === 'suspend' ? 'will be suspended' : action === 'delete' ? 'will be deleted (hidden and locked out — restorable)' : 'will be permanently purged — this cannot be undone',
          action === 'ban' ? 'sera banni définitivement' : action === 'suspend' ? 'sera suspendu' : action === 'delete' ? 'sera supprimé (masqué et verrouillé — restaurable)' : 'sera purgé définitivement — irréversible',
          action === 'ban' ? 'سيتم حظره نهائياً' : action === 'suspend' ? 'سيتم إيقافه' : action === 'delete' ? 'سيتم حذفه (مخفي ومقفل — قابل للاستعادة)' : 'سيتم حذفه نهائياً — لا يمكن التراجع',
        )} — {overview ? tr('This applies immediately and is written to the audit log.', 'Appliqué immédiatement et inscrit au journal d’audit.', 'يُطبق فوراً ويُسجل في سجل التدقيق.') : tr('demo session only (live API unavailable).', 'session démo uniquement (API indisponible).', 'جلسة تجريبية فقط (الواجهة غير متاحة).')}</p>
      </Modal>
    </PageShell>
  );
}
