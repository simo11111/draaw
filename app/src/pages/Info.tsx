import { useApp } from '../store';
import { PageShell } from '../components/Layout';
import { Button, Card, Icon, SectionTitle } from '../components/ui';
import { DoodleScene } from '../components/Art';
import { config } from '../config';

function Accordion({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="divide-y divide-line/60 overflow-hidden rounded-2xl border border-line bg-card/60">
      {items.map((item) => (
        <details key={item.q} className="group px-5 py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-cream">
            {item.q}
            <Icon name="chevronDown" size={15} className="shrink-0 text-muted transition group-open:rotate-180" />
          </summary>
          <p className="mt-2 text-xs leading-relaxed text-muted">{item.a}</p>
        </details>
      ))}
    </div>
  );
}

export function HowToPlay() {
  const { tr, go } = useApp();
  return (
    <PageShell className="max-w-4xl">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 w-48 overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
          <DoodleScene className="h-auto w-full" />
        </div>
        <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">{tr('The friendly guide', 'Le guide amical', 'الدليل الودود')}</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">{tr('How to play MIMO DRAW', 'Comment jouer à MIMO DRAW', 'كيف تلعب MIMO DRAW')}</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted">
          {tr('One player draws a secret word. Everyone else guesses. Points fly. Egos bruise. Repeat.', 'Un joueur dessine un mot secret. Les autres devinent. Les points volent. Les ego trinquent. Répétez.', 'لاعب يرسم كلمة سرية. البقية يخمّنون. النقاط تتطاير. الكبرياء يُجرح. كرروا.')}
        </p>
        <Button className="mt-5" icon="play" onClick={() => go('/lobby')}>{tr('Jump into a room', 'Entrer dans un salon', 'ادخل غرفة')}</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { n: '1', icon: 'door' as const, title: tr('Enter a room', 'Entrez dans un salon', 'ادخل غرفة'), text: tr('Use quick play, a room code, or pick a public room. Up to 20 players by default.', 'Utilisez le jeu rapide, un code ou un salon public. 20 joueurs par défaut.', 'استخدم اللعب السريع أو رمز الغرفة أو اختر غرفة عامة. حتى 20 لاعبًا افتراضيًا.') },
          { n: '2', icon: 'pencil' as const, title: tr('Draw or guess', 'Dessinez ou devinez', 'ارسم أو خمّن'), text: tr('The drawer picks one of three words and sketches it. Guessers type what they see.', 'Le dessinateur choisit un mot parmi trois et le dessine. Les autres tapent ce qu’ils voient.', 'يختار الرسام كلمة من ثلاث ويرسمها. يكتب الباقون ما يرونه.') },
          { n: '3', icon: 'trophy' as const, title: tr('Score & rotate', 'Marquez et tournez', 'سجّل وتبادل'), text: tr('Faster guesses earn more. Turns rotate until a player reaches the points target.', 'Plus vite = plus de points. Les tours s’enchaînent jusqu’à ce qu’un joueur atteigne l’objectif.', 'التخمين الأسرع يمنح أكثر. تتناوب الأدوار حتى يصل لاعب إلى هدف النقاط.') },
        ].map((step) => (
          <Card key={step.n} className="p-5">
            <div className="flex items-center justify-between">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/10 text-accent"><Icon name={step.icon} size={18} /></span>
              <span className="font-display text-3xl font-extrabold text-white/5">{step.n}</span>
            </div>
            <h3 className="mt-3 font-display text-sm font-bold">{step.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">{step.text}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold"><Icon name="sparkles" size={16} className="text-gold" /> {tr('How scoring works', 'Le calcul des points', 'كيف تُحسب النقاط')}</h2>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted">
            <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-accent" />{tr('A correct guess earns 60-200 points depending on how much time is left.', 'Une bonne réponse rapporte 60 à 200 points selon le temps restant.', 'التخمين الصحيح يمنح 60-200 نقطة حسب الوقت المتبقي.')}</li>
            <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-accent" />{tr('The first correct guessers get an extra speed bonus.', 'Les premiers à trouver gagnent un bonus de vitesse.', 'أول من يخمّن يحصل على مكافأة سرعة.')}</li>
            <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-accent" />{tr('The drawer earns 25 points for every player who guesses correctly.', 'Le dessinateur gagne 25 points par joueur qui devine.', 'يكسب الرسام 25 نقطة لكل لاعب يخمّن صحيحًا.')}</li>
            <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-accent" />{tr('The server validates every guess and calculates every score. The browser only displays them.', 'Le serveur valide chaque réponse et calcule les scores. Le navigateur les affiche seulement.', 'الخادم يتحقق من كل تخمين ويحسب كل نقطة. المتصفح يعرضها فقط.')}</li>
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold"><Icon name="lightbulb" size={16} className="text-gold" /> {tr('Draw better, not faster', 'Dessinez mieux, pas plus vite', 'ارسم أفضل، لا أسرع')}</h2>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted">
            <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" />{tr('Start with the biggest shape, then add the details.', 'Commencez par la grande forme, puis les détails.', 'ابدأ بالشكل الأكبر ثم أضف التفاصيل.')}</li>
            <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" />{tr('Use colour to hint at the category - green for nature, warm tones for food.', 'La couleur peut suggérer la catégorie : vert pour la nature, tons chauds pour la nourriture.', 'استخدم اللون لتلميح الفئة - الأخضر للطبيعة، الألوان الدافئة للطعام.')}</li>
            <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" />{tr('Eraser and undo are free. Do not be afraid to restart a line.', 'Gomme et annulation sont gratuites. N’ayez pas peur de refaire un trait.', 'الممحاة والتراجع مجانيان. لا تخف من إعادة الخط.')}</li>
            <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" />{tr('No writing letters or numbers - draw the idea instead.', 'Pas de lettres ni de chiffres - dessinez l’idée.', 'لا تكتب حروفًا أو أرقامًا - ارسم الفكرة.')}</li>
          </ul>
        </Card>
      </div>

      <div className="mt-8">
        <SectionTitle title={tr('Questions people ask', 'Les questions fréquentes', 'أسئلة يطرحها الناس')} />
      </div>
      <div className="mt-3">
        <Accordion
          items={[
            { q: tr('Do I need an account to play?', 'Faut-il un compte pour jouer ?', 'هل أحتاج حسابًا للعب؟'), a: tr('No. You can play as a guest right away. An account keeps your XP, friends and match history across devices once Supabase is connected.', 'Non. Jouez tout de suite en invité. Un compte garde votre XP, vos amis et votre historique entre appareils une fois Supabase connecté.', 'لا. يمكنك اللعب كضيف فورًا. الحساب يحفظ خبرتك وأصدقاءك وسجلك بين الأجهزة عند ربط Supabase.') },
            { q: tr('How many players fit in a room?', 'Combien de joueurs par salon ?', 'كم لاعبًا في الغرفة؟'), a: tr('20 players by default. Hosts can raise it to 50 after performance testing, or lower it for a cosy game.', '20 joueurs par défaut. L’hôte peut monter à 50 après tests de performance, ou réduire pour une partie intime.', '20 لاعبًا افتراضيًا. يمكن للمضيف رفعها إلى 50 بعد اختبار الأداء، أو تقليلها للعب الهادئ.') },
            { q: tr('What happens when I disconnect?', 'Que se passe-t-il si je me déconnecte ?', 'ماذا يحدث عند الانقطاع؟'), a: tr('Your seat is kept for a short while. Reopen the same room link and you rejoin with your score, the current drawing and the chat history.', 'Votre place est gardée un moment. Rouvrez le lien du salon et vous revenez avec votre score, le dessin en cours et le chat.', 'يبقى مقعدك قليلًا. أعد فتح رابط الغرفة لتعود بنقاطك والرسم الحالي وسجل الدردشة.') },
            { q: tr('Which languages can rooms use?', 'Quelles langues pour les salons ?', 'أي لغات للغرف؟'), a: tr('English, French, Arabic and Moroccan Darija word packs, with the interface available in English, French and Arabic (RTL).', 'Des mots en anglais, français, arabe et darija marocaine, avec une interface en anglais, français et arabe (RTL).', 'حزم كلمات بالإنجليزية والفرنسية والعربية والدارجة المغربية، والواجهة متاحة بالإنجليزية والفرنسية والعربية (من اليمين لليسار).') },
            { q: tr('Is there voice chat?', 'Y a-t-il un chat vocal ?', 'هل توجد مكالمة صوتية؟'), a: tr('Not yet. Chat, guesses and emoji reactions run through the room server today.', 'Pas encore. Chat, réponses et réactions emoji passent par le serveur.', 'ليس بعد. الدردشة والتخمينات وتفاعلات الإيموجي تعمل عبر الخادم.') },
            { q: tr('Can I play with friends on another network?', 'Puis-je jouer avec des amis sur un autre réseau ?', 'هل ألعب مع أصدقاء على شبكة أخرى؟'), a: tr('Yes, once the room server is deployed to Cloudflare. Each room is a single authoritative coordinator, so everyone shares the same drawing and scores.', 'Oui, une fois le serveur de salons déployé sur Cloudflare. Chaque salon est un coordinateur unique, tous partagent dessin et scores.', 'نعم، بعد نشر خادم الغرف على Cloudflare. كل غرفة منسّق واحد، فالجميع يتشاركون الرسم والنقاط.') },
          ]}
        />
      </div>
    </PageShell>
  );
}

export function Legal() {
  const { tr } = useApp();
  const sections = [
    {
      title: tr('Privacy in plain words', 'Confidentialité, simplement', 'الخصوصية ببساطة'),
      body: tr('MIMO DRAW stores the profile, preferences and match history you create in this browser by default. When you connect your own Supabase project, account data (email, profile, statistics, friends and reports) is stored there under your control. We never sell personal data, and the game does not ask for a real name to let you play.', 'MIMO DRAW stocke par défaut dans ce navigateur votre profil, vos préférences et votre historique. Si vous connectez votre projet Supabase, les données de compte (email, profil, statistiques, amis, signalements) y sont stockées sous votre contrôle. Aucune donnée personnelle n’est vendue, et le jeu ne demande pas votre vrai nom.', 'يحفظ MIMO DRAW الملف والتفضيلات وسجل المباريات في هذا المتصفح افتراضيًا. عند ربط مشروع Supabase الخاص بك، تُخزَّن بيانات الحساب (البريد والملف والإحصاءات والأصدقاء والبلاغات) هناك تحت سيطرتك. لا نبيع البيانات الشخصية، واللعبة لا تطلب اسمك الحقيقي.'),
    },
    {
      title: tr('What is stored', 'Ce qui est stocké', 'ما يُخزَّن'),
      body: tr('Local mode: your display name, avatar choice, language, sound and privacy preferences, XP, friends, requests and match history. Cloud mode adds an email address for authentication and an avatar file in Supabase Storage. No payment details are collected.', 'Mode local : nom affiché, avatar, langue, préférences son et confidentialité, XP, amis, demandes et historique. Le mode cloud ajoute un email pour l’authentification et un fichier d’avatar dans Supabase Storage. Aucun moyen de paiement.', 'الوضع المحلي: الاسم المعروض والصورة واللغة وتفضيلات الصوت والخصوصية والخبرة والأصدقاء والطلبات وسجل المباريات. الوضع السحابي يضيف بريدًا للتحقق وملف صورة في Supabase Storage. لا تُجمع بيانات دفع.'),
    },
    {
      title: tr('Fair play', 'Jeu équitable', 'اللعب النزيه'),
      body: tr('Harassment, hate, spamming, deliberately leaking answers or drawing inappropriate content can be reported in a room. Moderators may warn, suspend or ban accounts. Scores are validated by the server, so editing the page or the network traffic will not change them.', 'Harcèlement, haine, spam, fuite de réponses ou contenus inappropriés peuvent être signalés. Les modérateurs peuvent avertir, suspendre ou bannir. Les scores sont validés par le serveur : modifier la page ou le trafic ne les change pas.', 'يمكن الإبلاغ عن المضايقة أو الكراهية أو البريد المزعج أو تسريب الإجابات أو المحتوى غير اللائق. يمكن للمشرفين التحذير أو الإيقاف أو الحظر. الخادم يتحقق من النقاط، فلا تغييرها بتعديل الصفحة أو الشبكة.'),
    },
    {
      title: tr('Terms of use', 'Conditions d’utilisation', 'شروط الاستخدام'),
      body: tr('Play kindly, use one account per person, do not attempt to disrupt rooms or extract other players’ data. The service is provided as-is for fun; rooms may close, scores may reset with a new season, and demo data is not a promise of permanent storage. Content you draw is yours - you grant the service permission to display it to the other players in your room.', 'Jouez gentiment, un compte par personne, ne perturbez pas les salons et n’essayez pas d’extraire les données des autres. Le service est fourni tel quel pour le plaisir ; les saisons peuvent remettre les scores à zéro. Vos dessins vous appartiennent - vous autorisez le service à les montrer aux joueurs de votre salon.', 'العب بلطف، حساب واحد للشخص، لا تعطل الغرف ولا تحاول استخراج بيانات الآخرين. الخدمة مقدمة كما هي للمتعة؛ قد تُغلق الغرف وتُصفَّر النقاط بموسم جديد. رسوماتك لك - وتمنح الخدمة إذن عرضها للاعبين في غرفتك.'),
    },
    {
      title: tr('Contact', 'Contact', 'التواصل'),
      body: `${tr('Questions or data requests:', 'Questions ou demandes de données :', 'أسئلة أو طلبات بيانات:')} ${config.supportEmail}`,
    },
  ];
  return (
    <PageShell className="max-w-3xl">
      <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">{tr('The fine print, without the fog', 'Les petites lignes, sans le brouillard', 'التفاصيل الصغيرة، بلا ضباب')}</p>
      <h1 className="mt-2 font-display text-3xl font-extrabold">{tr('Privacy & terms', 'Confidentialité et conditions', 'الخصوصية والشروط')}</h1>
      <p className="mt-2 text-sm text-muted">{tr('A clear summary for a friendly drawing game. Last updated December 2026.', 'Un résumé clair pour un jeu de dessin amical. Mis à jour en décembre 2026.', 'ملخص واضح للعبة رسم ودية. آخر تحديث ديسمبر 2026.')}</p>
      <div className="mt-6 space-y-3">
        {sections.map((section) => (
          <Card key={section.title} className="p-5">
            <h2 className="font-display text-sm font-bold text-cream">{section.title}</h2>
            <p className="mt-2 text-xs leading-relaxed text-muted">{section.body}</p>
          </Card>
        ))}
      </div>
    </PageShell>
  );
}

export function Support() {
  const { tr, systemSettings } = useApp();
  const supportEmail: string = systemSettings.supportContact?.trim() || config.supportEmail;
  return (
    <PageShell className="max-w-3xl">
      <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">{tr('We read these', 'Nous les lisons', 'نقرأها')}</p>
      <h1 className="mt-2 font-display text-3xl font-extrabold">{tr('Support & help', 'Aide et support', 'الدعم والمساعدة')}</h1>
      <p className="mt-2 text-sm text-muted">{tr('Something broken? A word that should not be in the pack? A player ruining the vibe? Tell us.', 'Quelque chose est cassé ? Un mot indésirable ? Un joueur qui gâche l’ambiance ? Dites-nous.', 'شيء معطل؟ كلمة لا يجب أن تكون؟ لاعب يفسد الجو؟ أخبرنا.')}</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {[
          { icon: 'mail' as const, title: tr('Email support', 'Email support', 'بريد الدعم'), text: supportEmail, action: `mailto:${supportEmail}` },
          { icon: 'flag' as const, title: tr('Report a player', 'Signaler un joueur', 'الإبلاغ عن لاعب'), text: tr('From the room player list, open a report.', 'Depuis la liste des joueurs en salon.', 'من قائمة اللاعبين في الغرفة.'), action: `mailto:${supportEmail}?subject=Player%20report` },
          { icon: 'alert' as const, title: tr('Report a bug', 'Signaler un bug', 'الإبلاغ عن خطأ'), text: tr('Include the room code and what you saw.', 'Incluez le code du salon et ce que vous avez vu.', 'أرفق رمز الغرفة وما رأيته.'), action: `mailto:${supportEmail}?subject=Bug%20report` },
          { icon: 'shield' as const, title: tr('Safety request', 'Demande de sécurité', 'طلب أمان'), text: tr('Harassment or account issues get priority.', 'Harcèlement ou problème de compte : priorité.', 'المضايقة أو مشاكل الحساب لها أولوية.'), action: `mailto:${supportEmail}?subject=Safety` },
        ].map((item) => (
          <Card key={item.title} className="flex flex-col p-4">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/10 text-accent"><Icon name={item.icon} size={17} /></span>
            <h2 className="mt-3 font-display text-sm font-bold">{item.title}</h2>
            <p className="mt-1 flex-1 text-[11px] leading-relaxed text-muted">{item.text}</p>
            <a href={item.action} className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline">{tr('Open', 'Ouvrir', 'افتح')} <Icon name="arrowRight" size={12} className="rtl:rotate-180" /></a>
          </Card>
        ))}
      </div>
      <Card className="mt-4 p-5">
        <h2 className="font-display text-sm font-bold">{tr('Quick fixes', 'Solutions rapides', 'حلول سريعة')}</h2>
        <ul className="mt-2 space-y-2 text-xs leading-relaxed text-muted">
          <li className="flex gap-2"><Icon name="refresh" size={13} className="mt-0.5 shrink-0 text-accent" />{tr('Room will not load: check the code, then try “Practice instead” to make sure the app itself works.', 'Le salon ne charge pas : vérifiez le code, puis essayez « S’entraîner » pour vérifier l’app.', 'الغرفة لا تفتح: تحقق من الرمز، ثم جرّب "التدريب" للتأكد من عمل التطبيق.')}</li>
          <li className="flex gap-2"><Icon name="lightbulb" size={13} className="mt-0.5 shrink-0 text-gold" />{tr('Drawing feels laggy on an old phone: close other tabs; the canvas batches strokes to keep the connection light.', 'Dessin lent sur un vieux téléphone : fermez les autres onglets ; la toile regroupe les traits.', 'الرسم بطيء على هاتف قديم: أغلق النوافذ الأخرى؛ اللوحة تجمع الخطوط.')}</li>
          <li className="flex gap-2"><Icon name="lock" size={13} className="mt-0.5 shrink-0 text-success" />{tr('Forgot a private room password? Ask the host for the invite link; only the host can share it.', 'Mot de passe oublié ? Demandez le lien d’invitation à l’hôte.', 'نسيت كلمة غرفة خاصة؟ اطلب رابط الدعوة من المضيف.')}</li>
        </ul>
      </Card>
    </PageShell>
  );
}

export function NotFound() {
  const { go, tr } = useApp();
  return (
    <PageShell className="grid min-h-[60vh] max-w-2xl place-items-center">
      <div className="text-center">
        <div className="mx-auto mb-4 w-44 overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
          <DoodleScene className="w-full" />
        </div>
        <p className="font-display text-6xl font-extrabold text-gradient">404</p>
        <h1 className="mt-1 font-display text-xl font-bold">{tr('This page wandered off the canvas', 'Cette page a quitté la toile', 'هذه الصفحة خرجت عن اللوحة')}</h1>
        <p className="mt-1 text-sm text-muted">{tr('The link may be old, or a doodle ate it.', 'Le lien est peut-être ancien, ou un gribouillis l’a mangé.', 'قد يكون الرابط قديمًا، أو أكلته خربشة.')}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button icon="home" onClick={() => go('/home')}>{tr('Go home', 'Accueil', 'الرئيسية')}</Button>
          <Button variant="secondary" icon="play" onClick={() => go('/lobby')}>{tr('Play instead', 'Jouer plutôt', 'العب بدلًا من ذلك')}</Button>
        </div>
      </div>
    </PageShell>
  );
}
