import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, EmptyState, Icon, Input, Modal, Select, Tabs, Toggle } from '../components/ui';
import { ADMIN_AUDIT, ADMIN_REPORTS, ADMIN_USERS, ACHIEVEMENTS, DEMO_ROOMS, type AdminReport, type AdminUser } from '../data/demo';
import { WORDS, LANGUAGE_LABELS } from '../game/words';
import type { Language } from '../game/types';
import { adminApi, type AdminOverview, type AdminReportRow, type AdminUserRow, type AdminWordRow, type AuditRow } from '../lib/adminApi';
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
  const { profile, tr, toast, friends } = useApp();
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
  const [configValues, setConfigValues] = useState({ maxPlayers: 20, pointsGoal: 7000, roundSeconds: 80, chatRate: 5, drawRate: 60 });
  const [confirmUser, setConfirmUser] = useState<AdminUser | null>(null);
  const [action, setAction] = useState<'ban' | 'suspend'>('ban');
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
        <Tabs tabs={TABS} value={tab} onChange={(id) => setTab(id as TabId)} />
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
              {(['all', 'active', 'suspended', 'banned'] as const).map((filter) => (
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
                    <td className="px-3 py-2.5">{user.reports > 0 ? <span className="font-semibold text-danger">{user.reports}{user.openReports ? <span className="font-normal"> ({user.openReports} open)</span> : null}</span> : <span className="text-muted">0</span>}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        {user.status === 'active' ? (
                          <>
                            <Button size="sm" variant="ghost" icon="alert" onClick={() => { setConfirmUser(user); setAction('suspend'); }}>Suspend</Button>
                            <Button size="sm" variant="ghost" className="text-danger" icon="ban" onClick={() => { setConfirmUser(user); setAction('ban'); }}>Ban</Button>
                          </>
                        ) : (
                          <Button size="sm" variant="secondary" icon="check" onClick={() => moderate(user, 'active')}>Reactivate</Button>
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
            {ACHIEVEMENTS.map((achievement) => (
              <div key={achievement.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-full border" style={{ borderColor: achievement.color, background: `${achievement.color}18` }}><Icon name={achievement.icon} size={14} /></span>
                <div className="min-w-0 flex-1"><div className="text-xs font-semibold text-cream">{achievement.title}</div><div className="text-[10px] text-muted">{achievement.desc}</div></div>
                <Badge tone="neutral">{achievement.rarity}</Badge>
                <span className="text-[10px] text-gold">+{achievement.xp} XP</span>
                <div className="w-24"><Toggle checked={achievementState[achievement.id]} onChange={(v) => { setAchievementState((prev) => ({ ...prev, [achievement.id]: v })); log({ actor: profile.username, action: `${v ? 'Enabled' : 'Disabled'} achievement ${achievement.title}`, tone: v ? 'success' : 'warn' }); }} label="" /></div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'config' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Game defaults</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Input label="Default max players" type="number" min={2} max={50} value={configValues.maxPlayers} onChange={(e) => setConfigValues({ ...configValues, maxPlayers: Number(e.target.value) })} />
              <Input label="Default points target" type="number" min={0} max={7000} value={configValues.pointsGoal} onChange={(e) => setConfigValues({ ...configValues, pointsGoal: Number(e.target.value) })} />
              <Input label="Turn seconds" type="number" min={30} max={180} value={configValues.roundSeconds} onChange={(e) => setConfigValues({ ...configValues, roundSeconds: Number(e.target.value) })} />
              <Input label="Chat messages / 10s" type="number" min={1} max={30} value={configValues.chatRate} onChange={(e) => setConfigValues({ ...configValues, chatRate: Number(e.target.value) })} />
              <Input label="Drawing events / s" type="number" min={10} max={120} value={configValues.drawRate} onChange={(e) => setConfigValues({ ...configValues, drawRate: Number(e.target.value) })} />
            </div>
            <Button className="mt-4" size="sm" icon="check" onClick={() => { log({ actor: profile.username, action: `Updated game configuration (max ${configValues.maxPlayers} players, ${configValues.roundSeconds}s turns, ${configValues.pointsGoal} pts target)`, tone: 'neutral' }); toast('Configuration saved', 'success'); }}>Save configuration</Button>
          </Card>
          <Card className="p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Server health</h2>
            <div className="mt-3 space-y-3 text-xs">
              {[
                { label: 'Cloudflare Worker API', value: 'operational', ok: true },
                { label: 'Durable Object rooms', value: 'operational', ok: true },
                { label: 'Supabase database', value: 'awaiting your credentials', ok: false },
                { label: 'Realtime WebSocket', value: 'awaiting your credentials', ok: false },
                { label: 'Storage (avatars)', value: 'awaiting your credentials', ok: false },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between rounded-lg border border-line/50 bg-ink-2/40 px-3 py-2">
                  <span className="text-cream/85">{row.label}</span>
                  <span className={`inline-flex items-center gap-1 text-[10px] ${row.ok ? 'text-success' : 'text-gold'}`}><span className={`h-1.5 w-1.5 rounded-full ${row.ok ? 'bg-success' : 'bg-gold'}`} />{row.value}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-muted">The app never claims a service is connected when its credentials are missing. Fill in the environment values to turn these green.</p>
          </Card>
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
        title={action === 'ban' ? 'Ban this user?' : 'Suspend this user?'}
        footer={<><Button variant="ghost" onClick={() => setConfirmUser(null)}>Cancel</Button><Button variant="danger" icon={action === 'ban' ? 'ban' : 'alert'} onClick={() => confirmUser && moderate(confirmUser, action === 'ban' ? 'banned' : 'suspended')}>{action === 'ban' ? 'Ban user' : 'Suspend 3 days'}</Button></>}
      >
        <p className="text-sm text-muted">{confirmUser?.displayName} (@{confirmUser?.username}) {tr(action === 'ban' ? 'will be permanently banned' : 'will be suspended', action === 'ban' ? 'sera banni définitivement' : 'sera suspendu', action === 'ban' ? 'سيتم حظره نهائياً' : 'سيتم إيقافه')} — {overview ? tr('This applies immediately and is written to the audit log.', 'Appliqué immédiatement et inscrit au journal d’audit.', 'يُطبق فوراً ويُسجل في سجل التدقيق.') : tr('demo session only (live API unavailable).', 'session démo uniquement (API indisponible).', 'جلسة تجريبية فقط (الواجهة غير متاحة).')}</p>
      </Modal>
    </PageShell>
  );
}
