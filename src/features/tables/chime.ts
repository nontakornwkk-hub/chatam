const KEY = 'chatam-sound';
/** ความถี่และจังหวะของแต่ละเสียง */
const TONES = { bell: [[880, 0], [1175, 0.18]], ding: [[1568, 0]], beep: [[988, 0], [988, 0.16], [988, 0.32]] } as const;
export type Tone = keyof typeof TONES | 'off';
export const TONE_NAMES: [Tone, string][] = [['bell', 'ระฆัง'], ['ding', 'ติ๊งสั้น'], ['beep', 'บี๊บ'], ['off', 'ไม่มีเสียง']];
export type Alarm = 'cash' | 'claim' | 'late';
export type Sound = { on: boolean; /** 0 ถึง 100 */ volume: number; /** เตือนซ้ำจนกว่าจะรับเงิน */ repeat: boolean; quiet: boolean; from: string; to: string } & Record<Alarm, Tone>;

export const DEFAULT_SOUND: Sound = { on: true, volume: 60, cash: 'bell', claim: 'bell', late: 'beep', repeat: true, quiet: false, from: '22:00', to: '07:00' };
/** ค่าที่ตั้งไว้ก่อนมีแถบเลื่อน */
const OLD_VOLUME: Record<string, number> = { soft: 30, normal: 60, loud: 100 };
const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** ตั้งแยกแต่ละเครื่อง เพราะเครื่องที่พกไปส่งของอาจไม่อยากให้ดัง */
export function readSound(): Sound {
  const d = DEFAULT_SOUND;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const volume = typeof s.volume === 'string' ? OLD_VOLUME[s.volume] : s.volume;
    const tone = (alarm: Alarm) => (TONE_NAMES.some(([id]) => id === s[alarm]) ? (s[alarm] as Tone) : d[alarm]);
    return {
      on: s.on !== false, volume: typeof volume === 'number' && volume >= 0 && volume <= 100 ? volume : d.volume, cash: tone('cash'), claim: tone('claim'), late: tone('late'),
      repeat: s.repeat !== false, quiet: s.quiet === true, from: isTime(s.from) ? s.from : d.from, to: isTime(s.to) ? s.to : d.to,
    };
  } catch { return d; }
}
export const saveSound = (sound: Sound) => localStorage.setItem(KEY, JSON.stringify(sound));

/** ช่วงที่ข้ามเที่ยงคืนได้ เช่น 22:00 ถึง 07:00 */
export function isQuiet({ quiet, from, to }: Pick<Sound, 'quiet' | 'from' | 'to'>, now: Date): boolean {
  if (!quiet || from === to) return false;
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
  return from < to ? time >= from && time < to : time >= from || time < to;
}

let audio: AudioContext | undefined;

/** เบราว์เซอร์ให้มีเสียงหลังเจ้าของแตะจอครั้งแรกแล้วเท่านั้น */
export function play(tone: Tone, volume: number) {
  if (tone === 'off' || volume <= 0) return;
  try {
    audio ??= new AudioContext();
    void audio.resume();
    for (const [hz, wait] of TONES[tone]) {
      const [note, gain] = [audio.createOscillator(), audio.createGain()];
      const at = audio.currentTime + wait;
      const length = tone === 'beep' ? 0.12 : 0.5;
      note.frequency.value = hz;
      // หูได้ยินดังขึ้นแบบยกกำลัง แถบเลื่อนจึงต้องโค้งตาม
      gain.gain.setValueAtTime(Math.max(0.002, 0.6 * (volume / 100) ** 2), at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + length);
      note.connect(gain).connect(audio.destination);
      note.start(at);
      note.stop(at + length);
    }
  } catch { /* เครื่องไม่มีเสียง แถบบนจอยังบอกอยู่ */ }
}
export function chime(alarm: Alarm, now = new Date()) {
  const sound = readSound();
  if (sound.on && !isQuiet(sound, now)) play(sound[alarm], sound.volume);
}
