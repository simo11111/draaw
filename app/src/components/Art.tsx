import { Avatar, Icon } from './ui';

export function DoodleScene({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 220" preserveAspectRatio="xMidYMid meet" className={className} role="img" aria-label="A playful hand-drawn landscape with a cat, mountains and a sun">
      <rect width="320" height="220" fill="#FDFAFA" />
      <g opacity="0.5" stroke="#E7D9DD" strokeWidth="1">
        {Array.from({ length: 9 }).map((_, i) => (
          <line key={`h${i}`} x1="0" y1={i * 26} x2="320" y2={i * 26} />
        ))}
        {Array.from({ length: 12 }).map((_, i) => (
          <line key={`v${i}`} x1={i * 28} y1="0" x2={i * 28} y2="220" />
        ))}
      </g>
      <g stroke="#211219" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <circle cx="255" cy="52" r="22" fill="#F5C66B" fillOpacity="0.85" />
        <path d="M255 18v-8M255 94v-8M221 52h-8M297 52h-8M231 28l-6-6M285 82l-6-6M279 28l6-6M225 82l6-6" stroke="#D99A32" />
        <path d="M18 178c28-42 62-68 92-50 22 13 32 40 46 50" fill="#C93B50" fillOpacity="0.18" />
        <path d="M110 178c26-58 58-92 92-72 27 16 36 50 54 72" fill="#7A1020" fillOpacity="0.13" />
        <path d="M4 180h312" strokeWidth="4" />
        <path d="M8 196c22-8 34 8 54 0s32 8 52 0 32 8 52 0 32 8 52 0 32 8 52 0 28 6 44 0" stroke="#4FD1A1" strokeWidth="3" opacity="0.8" />
        <path d="M52 177v-38" stroke="#7a4a2a" />
        <path d="M52 148c-20-6-26-24-22-38 16 2 28 14 22 38z" fill="#4FD1A1" fillOpacity="0.8" />
        <path d="M52 138c18-4 28-18 26-32-16 0-28 12-26 32z" fill="#4FD1A1" fillOpacity="0.55" />
        <ellipse cx="170" cy="160" rx="26" ry="22" fill="#F8F2F3" />
        <path d="M148 148l-4-22 18 12M192 148l4-22-18 12" fill="#F8F2F3" />
        <circle cx="161" cy="156" r="2.2" fill="#211219" stroke="none" />
        <circle cx="179" cy="156" r="2.2" fill="#211219" stroke="none" />
        <path d="M164 166c4 4 8 4 12 0" />
        <path d="M146 160h-14M146 166h-12M194 160h14M194 166h12" strokeWidth="2.2" />
        <path d="M214 128l6 10 10-8-4 12" stroke="#E54858" strokeWidth="3" fill="none" />
        <path d="M96 74c0-8 8-14 16-12 4-10 20-10 24 1 10-1 15 6 13 13" stroke="#8FC9FF" fill="#8FC9FF" fillOpacity="0.15" />
        <path d="M40 56c6-6 16-6 22 0M40 64c6-6 16-6 22 0" stroke="#E54858" strokeWidth="2.6" />
        <path d="M282 140c-4-8 2-16 10-16 2-8 14-9 18-2 8-2 13 5 10 12" stroke="#F0A6FF" fill="#F0A6FF" fillOpacity="0.12" />
        <path d="M120 100l4 8 8 1-6 6 2 8-8-4-8 4 2-8-6-6 8-1z" fill="#F5C66B" fillOpacity="0.9" stroke="#D99A32" strokeWidth="2" />
      </g>
    </svg>
  );
}

export function HeroArt() {
  return (
    <div className="relative mx-auto w-full max-w-[480px] select-none overflow-visible lg:max-w-[520px]">
      <div className="hero-glow -top-10 left-1/3 h-64 w-64 bg-accent/30" />
      <div className="hero-glow bottom-0 right-0 h-52 w-52 bg-gold/15" />

      <div className="animate-float-slow relative z-10 mx-auto max-h-[420px] -rotate-2 rounded-[26px] border border-line bg-card/95 p-2.5 shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)]">
        <div className="rounded-[20px] bg-[#2a1620] p-3">
          <div className="mb-2.5 flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2">
              <Avatar seed="owl" name="Nova" size={26} />
              <div className="leading-tight">
                <div className="text-[11px] font-semibold text-cream">Nova is drawing</div>
                <div className="text-[9px] uppercase tracking-wider text-muted">8 players · first to 300</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-full bg-ink/80 px-2.5 py-1 font-display text-[11px] font-bold text-cream">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" /> 0:42
            </div>
          </div>

          <div className="relative aspect-[320/220] max-h-[300px] overflow-hidden rounded-xl bg-white shadow-inner ring-1 ring-black/10">
            <DoodleScene className="h-full w-full" />
            <div className="absolute start-2 top-2 rounded-md border border-[#40202B]/15 bg-[#F8F2F3]/90 px-2 py-1 font-mono text-[10px] font-bold tracking-[0.28em] text-[#7A1020]">
              ＿ ＿ ＿ ＿
            </div>
            <div className="absolute end-2 top-2 flex items-center gap-1 rounded-full bg-[#211219]/85 px-2 py-1 text-[9px] font-semibold text-white">
              <Icon name="users" size={10} /> 8
            </div>
            <svg className="pointer-events-none absolute bottom-3 end-6 h-8 w-8 drop-shadow" viewBox="0 0 32 32" aria-hidden="true">
              <path d="M4 2l22 14-10 2-5 10z" fill="#F8F2F3" stroke="#211219" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1.5">
              {['#F8F2F3', '#E54858', '#F5C66B', '#4FD1A1', '#8FC9FF'].map((color, index) => (
                <span
                  key={color}
                  className={`h-4 w-4 rounded-full border ${index === 1 ? 'border-cream ring-2 ring-accent/40' : 'border-white/20'}`}
                  style={{ background: color }}
                />
              ))}
            </div>
            <div className="flex items-center gap-1 text-muted">
              <span className="grid h-6 w-6 place-items-center rounded-md bg-white/5"><Icon name="undo" size={12} /></span>
              <span className="grid h-6 w-6 place-items-center rounded-md bg-white/5"><Icon name="eraser" size={12} /></span>
              <span className="grid h-6 w-6 place-items-center rounded-md bg-accent/25 text-accent"><Icon name="pencil" size={12} /></span>
            </div>
          </div>
        </div>
      </div>

      <div className="animate-float absolute -end-3 top-16 z-20 hidden items-center gap-2 rounded-xl border border-success/40 bg-[#12241d]/95 px-3 py-2 shadow-xl sm:flex">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-success/15 text-success"><Icon name="check" size={13} /></span>
        <div className="leading-tight">
          <div className="text-[11px] font-bold text-success">Correct!</div>
          <div className="text-[9px] text-white/60">Nova guessed it</div>
        </div>
        <span className="ms-1 font-display text-xs font-bold text-gold">+180</span>
      </div>

      <div className="animate-float-slow absolute -start-4 bottom-24 z-20 hidden w-40 rounded-xl border border-line bg-ink-2/95 p-2.5 shadow-xl sm:block">
        <div className="mb-1.5 flex items-center justify-between text-[9px] uppercase tracking-wider text-muted">
          <span>Live scores</span><Icon name="trophy" size={11} className="text-gold" />
        </div>
        {[
          { name: 'Ines', avatar: 'cat', score: 1240 },
          { name: 'Théo', avatar: 'ghost', score: 1180 },
          { name: 'Yara', avatar: 'owl', score: 960 },
        ].map((row, index) => (
          <div key={row.name} className="flex items-center gap-2 py-1">
            <span className={`w-3 text-[9px] font-bold ${index === 0 ? 'text-gold' : 'text-muted'}`}>{index + 1}</span>
            <Avatar seed={row.avatar} size={18} />
            <span className="flex-1 text-[10px] text-cream">{row.name}</span>
            <span className="font-display text-[10px] font-bold text-cream">{row.score}</span>
          </div>
        ))}
      </div>

      <div className="animate-float absolute -bottom-4 end-2 z-20 flex items-center gap-1.5 rounded-full border border-line bg-ink-2/95 px-3 py-2 shadow-xl">
        {['❤️', '😂', '🔥'].map((emoji) => (
          <span key={emoji} className="text-sm">{emoji}</span>
        ))}
        <span className="ms-1 rounded-full bg-white/5 px-1.5 py-0.5 text-[9px] text-muted">+12</span>
      </div>

      <svg className="absolute -start-8 top-4 h-16 w-16 text-accent/40" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path d="M8 52c14-30 34-40 48-44M50 8l6-2-2 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <svg className="absolute -end-6 bottom-6 h-20 w-20 text-gold/30" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path d="M8 32h48M32 8v48M16 16l32 32M48 16 16 48" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function RoomDoodle({ variant = 0, className = '' }: { variant?: number; className?: string }) {
  const shapes = [
    <g key="0" stroke="#E54858" strokeWidth="2.5" fill="none" strokeLinecap="round">
      <circle cx="30" cy="26" r="12" fill="#E54858" fillOpacity="0.16" />
      <path d="M6 50c10-14 22-18 36-10M50 8l4 6 6 1-4 5" />
    </g>,
    <g key="1" stroke="#F5C66B" strokeWidth="2.5" fill="none" strokeLinecap="round">
      <path d="M6 44 22 20l10 16 6-9 16 21" fill="#F5C66B" fillOpacity="0.1" />
      <circle cx="48" cy="14" r="5" fill="#F5C66B" fillOpacity="0.5" />
    </g>,
    <g key="2" stroke="#7FE3D2" strokeWidth="2.5" fill="none" strokeLinecap="round">
      <path d="M8 36c8-16 18-16 26 0s16 12 22-4" />
      <circle cx="18" cy="16" r="3" fill="#7FE3D2" />
      <circle cx="44" cy="48" r="2.5" fill="#7FE3D2" />
    </g>,
    <g key="3" stroke="#8FC9FF" strokeWidth="2.5" fill="none" strokeLinecap="round">
      <rect x="14" y="16" width="26" height="20" rx="4" fill="#8FC9FF" fillOpacity="0.12" />
      <path d="m22 26 4 4 7-8M46 44l6-6M6 18l-3 3 3 3" />
    </g>,
  ];
  return (
    <svg viewBox="0 0 64 56" className={className} fill="none" aria-hidden="true">
      {shapes[variant % shapes.length]}
    </svg>
  );
}

export function PodiumCrest({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 90" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="crest-g" x1="20" y1="10" x2="100" y2="85" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F5C66B" /><stop offset="0.5" stopColor="#E54858" /><stop offset="1" stopColor="#7A1020" />
        </linearGradient>
      </defs>
      <path d="M60 6l34 12v26c0 20-14 33-34 40-20-7-34-20-34-40V18z" fill="url(#crest-g)" fillOpacity="0.18" stroke="url(#crest-g)" strokeWidth="2" />
      <path d="m60 24 6 13 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2z" fill="url(#crest-g)" />
      <path d="M38 78l-8 8M82 78l8 8" stroke="#E54858" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function LoadingMark({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-10" role="status" aria-label={label}>
      <div className="relative h-12 w-12">
        <span className="absolute inset-0 rounded-full border-2 border-line" />
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-accent" />
        <span className="absolute inset-0 grid place-items-center"><Icon name="pencil" size={16} className="text-accent" /></span>
      </div>
      <span className="text-xs uppercase tracking-[0.2em] text-muted">{label}</span>
    </div>
  );
}
