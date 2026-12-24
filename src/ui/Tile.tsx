const TONES = { orange: 'bg-brand-tint', mint: 'bg-mint', sky: 'bg-sky', butter: 'bg-butter' };
export type Tone = keyof typeof TONES;

/** ช่องสรุปตัวเลขหนึ่งตัว สีใช้แยกช่องให้หาเร็วขึ้น ไม่ได้บอกดีหรือแย่ */
export function Tile({ name, value, note, tone }: { name: string; value: string; note?: string; tone: Tone }) {
  return (
    <div role="group" aria-label={name} className={`flex min-w-0 flex-col rounded-[1.6rem] px-4 py-3.5 ${TONES[tone]}`}>
      <span className="text-sm text-stone-700">{name}</span>
      <span className="mt-auto pt-0.5 text-2xl leading-tight font-bold tabular-nums sm:text-3xl">{value}</span>
      {note && <span className="text-sm text-stone-700">{note}</span>}
    </div>
  );
}
