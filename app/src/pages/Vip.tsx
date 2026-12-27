import { useState } from 'react';
import { useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Button, Card, Icon, Modal, VipBadge } from '../components/ui';

export function Vip() {
  const { profile, isGuest, cloudUser, systemSettings, tr, go } = useApp();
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
    tr('Special VIP entrance sound in rooms', 'Son d’entrée VIP spécial dans les salons', 'صوت دخول VIP خاص في الغرف'),
    tr('Sparkle on your avatar', 'Étincelle sur votre avatar', 'بريق على صورتك'),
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
              <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} name={profile.displayName} size={56} frame={profile.avatarFrame} vip />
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
          <Button variant="secondary" className="w-full" icon="user" onClick={() => { setPlan(null); go('/settings'); }}>
            {tr('Open account settings', 'Ouvrir les réglages du compte', 'فتح إعدادات الحساب')}
          </Button>
        </div>
      </Modal>
    </PageShell>
  );
}
