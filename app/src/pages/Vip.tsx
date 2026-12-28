import { useState } from 'react';
import { useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Button, Card, Icon, Modal, VipBadge } from '../components/ui';
import { VIP_BANNER_STYLES, VIP_ENTRY_SOUNDS, VIP_FRAME_STYLES, VIP_ROOM_THEMES } from '../lib/social';
import { playVipJoinSound } from '../lib/audio';
import { findPlayerByUsername } from '../lib/supabase';

const STYLE_NAMES: Record<string, [string, string, string]> = {
  royal: ['Royal', 'Royal', 'ملكي'],
  neon: ['Neon', 'Néon', 'نيون'],
  fire: ['Fire', 'Feu', 'ناري'],
  ocean: ['Ocean', 'Océan', 'محيطي'],
  galaxy: ['Galaxy', 'Galaxie', 'مجري'],
  candy: ['Candy', 'Bonbon', 'حلوى'],
  forest: ['Forest', 'Forêt', 'غابة'],
  ice: ['Ice', 'Glace', 'ثلج'],
  aurora: ['Aurora', 'Aurore', 'شفق'],
  midnight: ['Midnight', 'Minuit', 'منتصف الليل'],
  sakura: ['Sakura', 'Sakura', 'ساكورا'],
};

const THEME_BG: Record<string, string> = {
  royal: 'linear-gradient(135deg,#2a1a05,#7c4a12 60%,#5c0a17)',
  neon: 'linear-gradient(135deg,#062a30,#0e7490 60%,#a21caf)',
  fire: 'linear-gradient(135deg,#431407,#9a3412 55%,#7f1d1d)',
  ocean: 'linear-gradient(135deg,#082f49,#0369a1 55%,#134e4a)',
  galaxy: 'linear-gradient(135deg,#2e1065,#6d28d9 55%,#831843)',
  candy: 'linear-gradient(135deg,#831843,#db2777 55%,#d97706)',
  forest: 'linear-gradient(135deg,#052e16,#166534 55%,#134e4a)',
  ice: 'linear-gradient(135deg,#164e63,#67e8f9 55%,#e0f2fe)',
  aurora: 'linear-gradient(135deg,#052e2b,#0f766e 45%,#6d28d9 80%,#db2777)',
  midnight: 'linear-gradient(135deg,#020617,#1e3a8a 55%,#312e81)',
  sakura: 'linear-gradient(135deg,#831843,#ec4899 45%,#f9a8d4 80%,#fbcfe8)',
};

export function Vip() {
  const { profile, isGuest, cloudUser, systemSettings, tr, go, updateProfile, toast, friends, setDmFriend } = useApp();
  const [plan, setPlan] = useState<'monthly' | 'yearly' | 'lifetime' | null>(null);

  const plans = [
    {
      id: 'monthly' as const,
      name: tr('Monthly', 'Mensuel', 'شهري'),
      period: tr('30 days', '30 jours', '30 يوم'),
      price: systemSettings.vipMonthlyPrice,
      popular: false,
    },
    {
      id: 'yearly' as const,
      name: tr('Yearly', 'Annuel', 'سنوي'),
      period: tr('365 days', '365 jours', '365 يوم'),
      price: systemSettings.vipYearlyPrice,
      popular: true,
    },
    {
      id: 'lifetime' as const,
      name: tr('Lifetime', 'À vie', 'مدى الحياة'),
      period: tr('Forever', 'Pour toujours', 'للأبد'),
      price: systemSettings.vipLifetimePrice,
      popular: false,
    },
  ];

  const features = [
    tr('Animated golden ring around your avatar everywhere', 'Anneau doré animé autour de votre avatar partout', 'إطار ذهبي متحرك حول صورتك في كل مكان'),
    tr('Crown VIP badge next to your name', 'Badge couronne VIP près de votre nom', 'شارة تاج VIP بجانب اسمك'),
    tr('Animated gradient VIP name', 'Nom VIP en dégradé animé', 'اسم VIP بتدرج متحرك'),
    tr('Big animated entrance banner when you join a room', 'Grande bannière animée quand vous entrez dans un salon', 'بانر دخول كبير ومتحرك عند دخولك غرفة'),
    tr('Special VIP entrance sound in rooms', 'Son d’entrée VIP spécial dans les salons', 'صوت دخول VIP خاص في الغرف'),
    tr('Premium room theme for rooms you host', 'Thème premium pour les salons que vous hébergez', 'ثيم غرف مميز للغرف التي تستضيفها'),
    tr('Special VIP room-invite card and sound', 'Carte et son d’invitation VIP spéciaux', 'بطاقة وصوت دعوة VIP مميزين'),
    tr('VIP highlight in friends list and chat', 'Mise en avant VIP dans les amis et le chat', 'تمييز VIP في قائمة الأصدقاء والشات'),
  ];

  const selected = plans.find((p) => p.id === plan);

  return (
    <PageShell className="max-w-6xl">
      <PageHeader
        kicker={tr('MIMO DRAW VIP', 'VIP MIMO DRAW', 'VIP في MIMO DRAW')}
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Icon name="crown" size={26} className="text-gold" />
            {tr('VIP', 'VIP', 'VIP')}
          </span>
        }
        subtitle={tr('Stand out in every room, lobby and ranking.', 'Distinguez-vous dans chaque salon, hall et classement.', 'تميّز في كل غرفة وردهة وترتيب.')}
      />

      {!systemSettings.vipEnabled ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-muted">{tr('VIP is currently turned off by the administrator.', 'Le VIP est actuellement désactivé par l’administrateur.', 'VIP متوقفة حالياً من المشرف.')}</p>
        </Card>
      ) : (
        <>
          {profile.isVip ? (
            <Card className="mb-6 flex flex-wrap items-center gap-4 border-gold/40 bg-gold/10 p-4">
              <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} name={profile.displayName} size={56} frame={profile.avatarFrame} vip vipFrame={(profile as any).vipFrame} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="vip-name font-display text-lg font-extrabold">{profile.displayName}</span>
                  <VipBadge />
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {profile.vipUntil
                    ? tr(`VIP active until ${profile.vipUntil.slice(0, 10)}`, `VIP actif jusqu’au ${profile.vipUntil.slice(0, 10)}`, `VIP مفعّل حتى ${profile.vipUntil.slice(0, 10)}`)
                    : tr('Lifetime VIP — active forever', 'VIP à vie — actif pour toujours', 'VIP مدى الحياة — مفعّل للأبد')}
                </p>
              </div>
              <Icon name="check" size={20} className="text-gold" />
            </Card>
          ) : (
            <Card className="mb-6 p-5">
              <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-10">
                <div className="flex flex-col items-center gap-1.5">
                  <Avatar seed="fox" name="Demo" size={56} vip />
                  <span className="vip-name text-xs font-bold">VIP</span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Avatar seed="cat" name="Demo" size={72} vip />
                  <span className="inline-flex items-center gap-1.5"><span className="vip-name text-sm font-bold">VIP</span><VipBadge /></span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Avatar seed="owl" name="Demo" size={56} vip />
                  <span className="vip-name text-xs font-bold">VIP</span>
                </div>
              </div>
              <p className="mt-4 text-center text-xs text-muted">{tr('This is how VIP players look across MIMO DRAW — animated golden ring, crown badge and shining name.', 'Voici l’allure des joueurs VIP dans MIMO DRAW — anneau doré animé, badge couronne et nom brillant.', 'هكذا يبدو لاعبو VIP في MIMO DRAW — إطار ذهبي متحرك وشارة تاج واسم لامع.')}</p>
            </Card>
          )}

          {profile.isVip && systemSettings.vipFrameEnabled && (
            <Card className="mb-6 p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('Your VIP frame', 'Votre cadre VIP', 'إطار VIP الخاص بك')}</h2>
              <p className="mt-1 text-[11px] text-muted">{tr('Choose your animated avatar frame. It shows everywhere when VIP is active.', 'Choisissez votre cadre animé. Il s’affiche partout quand le VIP est actif.', 'اختر إطار صورتك المتحرك. يظهر في كل مكان عندما يكون VIP مفعّلاً.')}</p>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {VIP_FRAME_STYLES.map((style) => {
                  const allowed = ((systemSettings as any).vipFrameStyles || VIP_FRAME_STYLES).includes(style);
                  const selected = ((profile as any).vipFrame ?? 'ring') === style;
                  const names: Record<string, [string,string,string]> = {
                    ring: ['Ring', 'Anneau', 'حلقة'],
                    orbit: ['Orbit', 'Orbite', 'مدار'],
                    glow: ['Glow', 'Lueur', 'توهج'],
                    sparkles: ['Sparkles', 'Étincelles', 'بريق'],
                    rainbow: ['Rainbow', 'Arc-en-ciel', 'قوس قزح'],
                    aurora: ['Aurora', 'Aurore', 'شفق'],
                    inferno: ['Inferno', 'Enfer', 'جحيم'],
                    prism: ['Prism', 'Prisme', 'منشور'],
                    sakura: ['Sakura', 'Sakura', 'ساكورا'],
                    nebula: ['Nebula', 'Nébuleuse', 'سديم'],
                    phoenix: ['Phoenix', 'Phénix', 'عنقاء'],
                    crystal: ['Crystal', 'Cristal', 'كريستال'],
                    dragon: ['Dragon', 'Dragon', 'تنين'],
                    flamecore: ['Flame Core', 'Cœur de flamme', 'نواة النار'],
                    storm: ['Storm', 'Tempête électrique', 'عاصفة'],
                  };
                  return (
                    <button
                      key={style}
                      type="button"
                      disabled={!allowed}
                      onClick={() => { updateProfile({ ...( { vipFrame: style } as any) }); toast(tr('Frame saved', 'Cadre enregistré', 'تم حفظ الإطار'), 'success'); }}
                      className={`rounded-2xl border p-3 text-center transition ${selected ? 'border-gold bg-gold/10 ring-1 ring-gold/50' : 'border-line bg-white/[0.03] hover:border-accent/40'} ${allowed ? '' : 'cursor-not-allowed opacity-40'}`}
                    >
                      <div className="mx-auto mb-2 grid h-14 w-14 place-items-center">
                        <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} name={profile.displayName} size={48} vip vipFrame={style} />
                      </div>
                      <div className="text-[11px] font-semibold text-cream">{tr(...(names[style] || [style,style,style]))}</div>
                      <div className="mt-1 text-[10px] text-muted">{selected ? tr('Selected', 'Choisi', 'مختار') : !allowed ? tr('Locked', 'Verrouillé', 'مقفل') : tr('Select', 'Choisir', 'اختر')}</div>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {profile.isVip && systemSettings.vipBannerEnabled && (
            <Card className="mb-6 p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('Your entrance banner', 'Votre bannière d’entrée', 'بانر دخولك')}</h2>
              <p className="mt-1 text-[11px] text-muted">{tr('Shown big and animated when you join a room. Pick your style — applied as soon as VIP is active on your account.', 'Affichée en grand et animée quand vous entrez dans un salon. Choisissez votre style — appliqué dès que le VIP est actif.', 'يظهر كبيراً ومتحركاً عند دخولك غرفة. اختر أسلوبك — سيُطبق فور تفعيل VIP على حسابك.')}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {VIP_BANNER_STYLES.map((style) => {
                  const allowed = systemSettings.vipBannersAllowed.includes(style);
                  const selected = (profile.vipBanner ?? 'royal') === style;
                  return (
                    <button
                      key={style}
                      type="button"
                      disabled={!allowed}
                      onClick={() => { updateProfile({ vipBanner: style }); toast(tr('Banner saved', 'Bannière enregistrée', 'تم حفظ البانر'), 'success'); }}
                      className={`overflow-hidden rounded-2xl text-start transition ${selected ? 'ring-2 ring-gold' : 'ring-1 ring-line hover:ring-accent/50'} ${allowed ? '' : 'cursor-not-allowed opacity-40'}`}
                    >
                      <span className="vip-banner flex h-14 items-center justify-center gap-1.5 text-sm font-bold" data-style={style}>
                        <Icon name="crown" size={14} /> VIP
                      </span>
                      <span className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-cream">
                        {tr(...STYLE_NAMES[style])}
                        {selected ? <Icon name="check" size={12} className="text-gold" /> : !allowed ? <Icon name="lock" size={11} className="text-muted" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {profile.isVip && systemSettings.vipRoomThemeEnabled && (
            <Card className="mb-6 p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('Your room theme', 'Votre thème de salon', 'ثيم غرفتك')}</h2>
              <p className="mt-1 text-[11px] text-muted">{tr('Rooms you host get this look. Pick your style — applied as soon as VIP is active on your account.', 'Les salons que vous créez auront ce look. Choisissez votre style — appliqué dès que le VIP est actif.', 'الغرف التي تستضيفها ستحصل على هذا الشكل. اختر أسلوبك — سيُطبق فور تفعيل VIP على حسابك.')}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {VIP_ROOM_THEMES.map((style) => {
                  const allowed = systemSettings.vipRoomThemesAllowed.includes(style);
                  const selected = (profile.vipRoomTheme ?? 'royal') === style;
                  return (
                    <button
                      key={style}
                      type="button"
                      disabled={!allowed}
                      onClick={() => { updateProfile({ vipRoomTheme: style }); toast(tr('Room theme saved', 'Thème enregistré', 'تم حفظ الثيم'), 'success'); }}
                      className={`overflow-hidden rounded-2xl text-start transition ${selected ? 'ring-2 ring-gold' : 'ring-1 ring-line hover:ring-accent/50'} ${allowed ? '' : 'cursor-not-allowed opacity-40'}`}
                    >
                      <span className="flex h-14 items-center justify-center" style={{ background: THEME_BG[style] }}>
                        <Icon name="crown" size={16} className="text-white/90" />
                      </span>
                      <span className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-cream">
                        {tr(...STYLE_NAMES[style])}
                        {selected ? <Icon name="check" size={12} className="text-gold" /> : !allowed ? <Icon name="lock" size={11} className="text-muted" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {profile.isVip && systemSettings.vipJoinSoundEnabled && (
            <Card className="mb-6 p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('Your room-entry sound', 'Votre son d’entrée au salon', 'صوت دخولك للغرفة')}</h2>
              <p className="mt-1 text-[11px] text-muted">{tr('The sound friends hear when you join a room. Tap a style to save it, tap ▶ to preview.', 'Le son que vos amis entendent quand vous rejoignez un salon. Touchez un style pour l’enregistrer, ▶ pour écouter.', 'الصوت الذي يسمعه الأصدقاء عند دخولك للغرفة. اضغط على أسلوب لحفظه، واضغط ▶ للاستماع.')}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {VIP_ENTRY_SOUNDS.map((style) => {
                  const allowed = systemSettings.vipEntrySoundsAllowed.includes(style);
                  const selected = ((profile as any).vipEntrySound ?? 'chime') === style;
                  const names: Record<string, [string, string, string]> = {
                    chime: ['Royal Bell', 'Cloche royale', 'جرس ملكي'],
                    fanfare: ['Epic Orchestra', 'Orchestre épique', 'أوركسترا ملحمية'],
                    sparkle: ['Crystal Storm', 'Tempête de cristal', 'عاصفة كريستالية'],
                    drums: ['Drums', 'Tambours', 'طبول'],
                    magic: ['Magic', 'Magie', 'سحر'],
                    anime: ['Anime OP', 'Anime OP', 'أنيمي'],
                    hero: ['Hero', 'Héros', 'بطل'],
                    taiko: ['Taiko Festival', 'Festival taiko', 'مهرجان الطبول'],
                    orchestra: ['Orchestra', 'Orchestre', 'أوركسترا'],
                    phoenix: ['Phoenix', 'Phénix', 'عنقاء'],
                  };
                  return (
                    <div key={style} className={`rounded-2xl border p-3 transition ${selected ? 'border-gold bg-gold/10 ring-1 ring-gold/50' : 'border-line bg-white/[0.03]'} ${allowed ? '' : 'opacity-40'}`}>
                      <button
                        type="button"
                        disabled={!allowed}
                        onClick={() => { updateProfile({ vipEntrySound: style }); toast(tr('Entry sound saved', 'Son enregistré', 'تم حفظ الصوت'), 'success'); }}
                        className="flex w-full items-center justify-between text-start"
                      >
                        <span className="text-[12px] font-semibold text-cream">{tr(...(names[style] || [style, style, style]))}</span>
                        {selected ? <Icon name="check" size={13} className="text-gold" /> : !allowed ? <Icon name="lock" size={12} className="text-muted" /> : null}
                      </button>
                      <button
                        type="button"
                        onClick={() => playVipJoinSound(style, true)}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-line bg-ink-2 px-2 py-1 text-[10px] font-semibold text-muted transition hover:border-accent/50 hover:text-cream"
                        aria-label={tr('Preview sound', 'Écouter', 'اسمع الصوت')}
                      >
                        <Icon name="play" size={11} /> {tr('Preview', 'Écouter', 'اسمع')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((p) => (
              <Card key={p.id} className={`relative p-5 ${p.popular ? 'border-gold/50 shadow-[0_0_40px_rgba(245,198,107,0.15)]' : ''}`}>
                {p.popular && (
                  <span className="absolute -top-3 start-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-gold px-3 py-1 text-[10px] font-black text-ink">
                    {tr('Most popular', 'Le plus populaire', 'الأكثر شعبية')}
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <Icon name="crown" size={18} className="text-gold" />
                  <h2 className="font-display text-lg font-extrabold text-cream">{p.name}</h2>
                </div>
                <div className="mt-3 flex items-end gap-1.5">
                  <span className="font-display text-3xl font-black text-gold">{p.price}</span>
                  <span className="pb-1 text-xs text-muted">/ {p.period}</span>
                </div>
                <ul className="mt-4 space-y-2">
                  {features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-xs leading-relaxed text-cream/85">
                      <Icon name="check" size={13} className="mt-0.5 shrink-0 text-gold" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <Button className="mt-5 w-full" variant={p.popular ? 'primary' : 'secondary'} icon="crown" disabled={profile.isVip} onClick={() => setPlan(p.id)}>
                  {profile.isVip ? tr('Active', 'Actif', 'مفعّل') : tr('Get VIP', 'Obtenir VIP', 'احصل على VIP')}
                </Button>
              </Card>
            ))}
          </div>

          <Card className="mt-6 p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('How activation works', 'Comment l’activation fonctionne', 'كيف يتم التفعيل')}</h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
              <li className="flex gap-2"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-gold" /><span>{tr('Online payments are not enabled yet. Pick a plan above and contact the MIMO DRAW administration to activate it on your account.', 'Les paiements en ligne ne sont pas encore activés. Choisissez un plan ci-dessus et contactez l’administration MIMO DRAW pour l’activer sur votre compte.', 'الدفع الإلكتروني غير مفعّل بعد. اختر خطة أعلاه وتواصل مع إدارة MIMO DRAW لتفعيلها على حسابك.')}</span></li>
              <li className="flex gap-2"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-gold" /><span>{tr('Activation is manual and usually same-day. VIP perks appear everywhere immediately after activation.', 'L’activation est manuelle et généralement le jour même. Les avantages VIP apparaissent partout immédiatement.', 'التفعيل يدوي وغالباً في نفس اليوم. مزايا VIP تظهر في كل مكان فور التفعيل.')}</span></li>
              <li className="flex gap-2"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-gold" /><span>{tr('Prices above are set by the administrator and can change; your active period never changes retroactively.', 'Les prix ci-dessus sont fixés par l’administrateur et peuvent changer ; votre période active ne change jamais rétroactivement.', 'الأسعار أعلاه يحددها المشرف ويمكن أن تتغير؛ فترتك المفعّلة لا تتغير بأثر رجعي أبداً.')}</span></li>
            </ul>
          </Card>
        </>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setPlan(null)}
        title={selected ? `${selected.name} — ${selected.price}` : ''}
        footer={<Button onClick={() => setPlan(null)}>{tr('Got it', 'Compris', 'فهمت')}</Button>}
      >
        <div className="space-y-3 text-sm leading-relaxed text-muted">
          <p>
            {tr(
              'Online payment is not enabled yet, so checkout is not available here. To activate this plan, contact the MIMO DRAW administration and mention your username — an admin will enable VIP on your account manually.',
              'Le paiement en ligne n’est pas encore activé, le paiement n’est donc pas disponible ici. Pour activer ce plan, contactez l’administration MIMO DRAW avec votre pseudo — un admin activera le VIP sur votre compte manuellement.',
              'الدفع الإلكتروني غير مفعّل بعد، فالدفع غير متاح هنا. لتفعيل هذه الخطة تواصل مع إدارة MIMO DRAW باسم مستخدمك — سيقوم مشرف بتفعيل VIP على حسابك يدوياً.',
            )}
          </p>
          {isGuest && !cloudUser && (
            <p className="rounded-lg border border-gold/30 bg-gold/10 px-3 py-2 text-xs text-gold">
              {tr('You are playing as a guest on this device. Sign in with an account first so your VIP stays linked to you.', 'Vous jouez en invité sur cet appareil. Connectez-vous d’abord pour lier le VIP à votre compte.', 'أنت تلعب كضيف على هذا الجهاز. سجّل الدخول أولاً بحساب ليرتبط VIP بك.')}
            </p>
          )}
          {systemSettings.adminContactUsername && (
            <div className="rounded-xl border border-gold/40 bg-gold/10 p-3 text-xs leading-relaxed text-cream">
              <div className="font-bold text-gold">{tr('Contact the admin to subscribe', 'Contactez l’admin pour vous abonner', 'تواصل مع الأدمن للاشتراك')}</div>
              <p className="mt-1 text-muted">
                {tr(
                  `Send a friend request to the admin account @${systemSettings.adminContactUsername}, then message them your plan (${selected?.name ?? ''}) and your username @${profile.username}. They will activate VIP on your account.`,
                  `Envoyez une demande d’ami au compte admin @${systemSettings.adminContactUsername}, puis écrivez-lui votre plan (${selected?.name ?? ''}) et votre pseudo @${profile.username}. Il activera le VIP sur votre compte.`,
                  `أرسل طلب صداقة إلى حساب الأدمن @${systemSettings.adminContactUsername}، ثم راسله بالخطة (${selected?.name ?? ''}) واسم مستخدمك @${profile.username}. سيقوم بتفعيل VIP على حسابك.`,
                )}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" icon="chat" onClick={() => void (async () => {
                  const target = await findPlayerByUsername(systemSettings.adminContactUsername);
                  if (!target) {
                    toast(tr('Admin account not found. Ask the support team.', 'Compte admin introuvable. Contactez le support.', 'حساب الأدمن غير موجود. تواصل مع الدعم.'), 'error');
                    return;
                  }
                  const existing = friends.find((f) => f.userId === target.id);
                  setPlan(null);
                  if (existing) {
                    setDmFriend(existing);
                  } else {
                    // Admins accept DMs without a friendship round-trip, so the
                    // subscription chat opens immediately.
                    setDmFriend({
                      id: target.id,
                      userId: target.id,
                      username: target.username,
                      displayName: target.display_name || target.username,
                      avatar: target.avatar_seed || 'fox',
                      level: target.level ?? 1,
                      online: false,
                      status: 'offline',
                      country: target.country ?? '',
                    });
                  }
                })()}>{tr('Chat with the admin', 'Discuter avec l’admin', 'تحدث مع الأدمن')}</Button>
                <Button size="sm" variant="secondary" icon="copy" onClick={async () => { try { await navigator.clipboard.writeText(systemSettings.adminContactUsername); toast(tr('Admin username copied', 'Pseudo admin copié', 'تم نسخ اسم الأدمن'), 'success'); } catch { /* clipboard unavailable */ } }}>{tr('Copy username', 'Copier le pseudo', 'انسخ الاسم')}</Button>
              </div>
            </div>
          )}
          {systemSettings.supportContact && (
            <a
              href={`mailto:${systemSettings.supportContact}?subject=${encodeURIComponent(`VIP ${selected?.name ?? ''} — @${profile.username}`)}`}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-ink-2 px-3 py-2.5 text-xs font-semibold text-cream transition hover:border-accent/50"
            >
              <Icon name="mail" size={14} /> {tr('Email the admin', 'Écrire à l’admin', 'راسل الأدمن بالبريد')}
            </a>
          )}
          <Button variant="secondary" className="w-full" icon="user" onClick={() => { setPlan(null); go('/settings'); }}>
            {tr('Open account settings', 'Ouvrir les réglages du compte', 'فتح إعدادات الحساب')}
          </Button>
        </div>
      </Modal>
    </PageShell>
  );
}
