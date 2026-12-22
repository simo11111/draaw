export type UiLanguage = 'en' | 'fr' | 'ar';

export const UI_LANGUAGES: { id: UiLanguage; label: string; native: string; dir: 'ltr' | 'rtl' }[] = [
  { id: 'en', label: 'English', native: 'English', dir: 'ltr' },
  { id: 'fr', label: 'French', native: 'Français', dir: 'ltr' },
  { id: 'ar', label: 'Arabic', native: 'العربية', dir: 'rtl' },
];

export function dirFor(lang: UiLanguage): 'ltr' | 'rtl' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

/** Pick one of three strings. Used for page copy so no key can ever go missing. */
export function tri(lang: UiLanguage, en: string, fr: string, ar: string): string {
  if (lang === 'ar') return ar;
  if (lang === 'fr') return fr;
  return en;
}

const COMMON = {
  play: ['Play', 'Jouer', 'العب'],
  playNow: ['Play now', 'Jouer maintenant', 'العب الآن'],
  quickPlay: ['Quick play', 'Partie rapide', 'لعب سريع'],
  createRoom: ['Create room', 'Créer un salon', 'إنشاء غرفة'],
  joinRoom: ['Join room', 'Rejoindre', 'الانضمام'],
  browseRooms: ['Browse rooms', 'Parcourir les salons', 'تصفح الغرف'],
  roomCode: ['Room code', 'Code du salon', 'رمز الغرفة'],
  enterCode: ['Enter a room code', 'Entrez un code', 'أدخل رمز الغرفة'],
  players: ['Players', 'Joueurs', 'اللاعبون'],
  rounds: ['Rounds', 'Manches', 'الجولات'],
  roundTime: ['Round time', 'Durée', 'مدة الجولة'],
  points: ['Points', 'Points', 'النقاط'],
  language: ['Language', 'Langue', 'اللغة'],
  categories: ['Categories', 'Catégories', 'الفئات'],
  startGame: ['Start game', 'Démarrer', 'ابدأ اللعبة'],
  back: ['Back', 'Retour', 'رجوع'],
  copy: ['Copy', 'Copier', 'نسخ'],
  copied: ['Copied!', 'Copié !', 'تم النسخ!'],
  share: ['Share', 'Partager', 'مشاركة'],
  send: ['Send', 'Envoyer', 'إرسال'],
  cancel: ['Cancel', 'Annuler', 'إلغاء'],
  save: ['Save', 'Enregistrer', 'حفظ'],
  search: ['Search', 'Rechercher', 'بحث'],
  online: ['Online', 'En ligne', 'متصل'],
  offline: ['Offline', 'Hors ligne', 'غير متصل'],
  public: ['Public', 'Public', 'عام'],
  private: ['Private', 'Privé', 'خاص'],
  password: ['Password', 'Mot de passe', 'كلمة المرور'],
  maxPlayers: ['Max players', 'Joueurs max', 'أقصى عدد'],
  pointsGoal: ['Points to win', 'Points pour gagner', 'نقاط الفوز'],
  host: ['Host', 'Hôte', 'المضيف'],
  drawer: ['Drawer', 'Dessinateur', 'الرسام'],
  waiting: ['Waiting for players', 'En attente de joueurs', 'بانتظار اللاعبين'],
  chat: ['Chat', 'Chat', 'الدردشة'],
  guessPlaceholder: ['Type your guess…', 'Votre réponse…', 'اكتب تخمينك…'],
  chatPlaceholder: ['Say something…', 'Dites quelque chose…', 'قل شيئًا…'],
  correct: ['Correct!', 'Correct !', 'صحيح!'],
  roundOver: ['Round over', 'Manche terminée', 'انتهت الجولة'],
  gameOver: ['Game over', 'Partie terminée', 'انتهت اللعبة'],
  playAgain: ['Play again', 'Rejouer', 'العب مرة أخرى'],
  finalRanking: ['Final ranking', 'Classement final', 'الترتيب النهائي'],
  you: ['You', 'Vous', 'أنت'],
  practice: ['Practice', 'Entraînement', 'تدريب'],
  leaveRoom: ['Leave room', 'Quitter', 'مغادرة الغرفة'],
  level: ['Level', 'Niveau', 'المستوى'],
  rank: ['Rank', 'Rang', 'الرتبة'],
  wins: ['Wins', 'Victoires', 'انتصارات'],
  matches: ['Matches', 'Parties', 'مباريات'],
  winRate: ['Win rate', 'Taux de victoire', 'نسبة الفوز'],
  bestScore: ['Best score', 'Meilleur score', 'أفضل نتيجة'],
  streak: ['Streak', 'Série', 'سلسلة'],
  achievements: ['Achievements', 'Succès', 'الإنجازات'],
  friends: ['Friends', 'Amis', 'الأصدقاء'],
  settings: ['Settings', 'Réglages', 'الإعدادات'],
  rankings: ['Rankings', 'Classement', 'الترتيب'],
  admin: ['Admin', 'Admin', 'الإدارة'],
  profile: ['Profile', 'Profil', 'الملف'],
  home: ['Home', 'Accueil', 'الرئيسية'],
  signOut: ['Sign out', 'Déconnexion', 'تسجيل الخروج'],
  howToPlay: ['How to play', 'Comment jouer', 'كيف تلعب'],
  global: ['Global', 'Mondial', 'عالمي'],
  weekly: ['Weekly', 'Hebdo', 'أسبوعي'],
  monthly: ['Monthly', 'Mensuel', 'شهري'],
  country: ['Country', 'Pays', 'البلد'],
  season: ['Season', 'Saison', 'الموسم'],
  all: ['All', 'Tout', 'الكل'],
  join: ['Join', 'Rejoindre', 'انضمام'],
  full: ['Full', 'Complet', 'ممتلئ'],
  locked: ['Locked', 'Verrouillé', 'مقفل'],
  ready: ['Ready', 'Prêt', 'جاهز'],
  drawing: ['Drawing', 'Dessin', 'يرسم'],
  choosing: ['Choosing a word', 'Choisit un mot', 'يختار كلمة'],
  timeLeft: ['Time left', 'Temps restant', 'الوقت المتبقي'],
  wordWas: ['The word was', 'Le mot était', 'الكلمة كانت'],
} as const;

export type CommonKey = keyof typeof COMMON;

export function t(lang: UiLanguage, key: CommonKey): string {
  const row = COMMON[key];
  return lang === 'ar' ? row[2] : lang === 'fr' ? row[1] : row[0];
}
