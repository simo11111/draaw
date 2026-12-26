import type { AvatarConfig } from '../store';
import { Icon } from './ui';
import { ACCESSORY_OPTIONS, AVATAR_COLORS, AvatarFace, EYE_OPTIONS, MOUTH_OPTIONS, randomAvatarConfig } from './AvatarFace';

export { AvatarFace, randomAvatarConfig, normalizeAvatarConfig, AVATAR_COLORS, EYE_OPTIONS, MOUTH_OPTIONS, ACCESSORY_OPTIONS } from './AvatarFace';

function Row({ label, value, onPrev, onNext }: { label: string; value: string; onPrev: () => void; onNext: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</span>
      <button type="button" onClick={onPrev} className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-ink-2 text-cream hover:border-accent/40" aria-label={`Previous ${label}`}>
        <Icon name="arrowLeft" size={16} />
      </button>
      <div className="min-w-0 flex-1 rounded-lg border border-line/70 bg-ink-2/50 px-3 py-2 text-center text-sm text-cream capitalize">{value.replace(/_/g, ' ')}</div>
      <button type="button" onClick={onNext} className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-ink-2 text-cream hover:border-accent/40" aria-label={`Next ${label}`}>
        <Icon name="arrowRight" size={16} />
      </button>
    </div>
  );
}

export function AvatarBuilder({ value, onChange, labels }: { value: AvatarConfig; onChange: (next: AvatarConfig) => void; labels?: { color: string; eyes: string; mouth: string; accessory: string; random: string } }) {
  const l = labels ?? { color: 'Color', eyes: 'Eyes', mouth: 'Mouth', accessory: 'Accessory', random: 'Randomize' };
  const cycle = <T extends string>(arr: readonly T[], current: string, dir: 1 | -1) => {
    const idx = Math.max(0, arr.indexOf(current as T));
    return arr[(idx + dir + arr.length) % arr.length]!;
  };
  const set = (patch: Partial<AvatarConfig>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center gap-3">
        <div className="rounded-full border-4 border-line/70 bg-ink-2/40 p-2 shadow-card">
          <AvatarFace config={value} size={160} />
        </div>
        <button type="button" onClick={() => onChange(randomAvatarConfig())} className="inline-flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-4 py-2 text-sm font-semibold text-accent hover:bg-accent/15">
          <span aria-hidden="true">🎲</span> {l.random}
        </button>
      </div>
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="w-24 shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{l.color}</span>
          <div className="flex flex-wrap gap-2">
            {AVATAR_COLORS.map((color) => (
              <button key={color} type="button" onClick={() => set({ color })} className={`h-8 w-8 rounded-full border-2 transition ${value.color === color ? 'border-cream scale-110' : 'border-white/10 hover:border-white/30'}`} style={{ backgroundColor: color }} aria-label={color} title={color} />
            ))}
          </div>
        </div>
        <Row label={l.eyes} value={value.eyes} onPrev={() => set({ eyes: cycle(EYE_OPTIONS, value.eyes, -1) })} onNext={() => set({ eyes: cycle(EYE_OPTIONS, value.eyes, 1) })} />
        <Row label={l.mouth} value={value.mouth} onPrev={() => set({ mouth: cycle(MOUTH_OPTIONS, value.mouth, -1) })} onNext={() => set({ mouth: cycle(MOUTH_OPTIONS, value.mouth, 1) })} />
        <Row label={l.accessory} value={value.accessory} onPrev={() => set({ accessory: cycle(ACCESSORY_OPTIONS, value.accessory, -1) })} onNext={() => set({ accessory: cycle(ACCESSORY_OPTIONS, value.accessory, 1) })} />
      </div>
    </div>
  );
}
