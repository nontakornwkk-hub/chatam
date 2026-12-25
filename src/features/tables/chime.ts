const KEY = 'chatam-sound';
const PEAK = { soft: 0.08, normal: 0.25, loud: 0.6 } as const;
export type Volume = keyof typeof PEAK;
export type Sound = { on: boolean; volume: Volume };

/** ตั้งแยกแต่ละเครื่อง เพราะเครื่องที่พกไปส่งของอาจไม่อยากให้ดัง */
export function readSound(): Sound {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Sound>;
    return { on: saved.on !== false, volume: saved.volume && saved.volume in PEAK ? saved.volume : 'normal' };
  } catch { return { on: true, volume: 'normal' }; }
}
export const saveSound = (sound: Sound) => localStorage.setItem(KEY, JSON.stringify(sound));

let audio: AudioContext | undefined;

/** เบราว์เซอร์ให้มีเสียงหลังเจ้าของแตะจอครั้งแรกแล้วเท่านั้น */
export function chime(sound = readSound()) {
  if (!sound.on) return;
  try {
    audio ??= new AudioContext();
    void audio.resume();
    [880, 1175].forEach((hz, i) => {
      const [tone, volume] = [audio!.createOscillator(), audio!.createGain()];
      const at = audio!.currentTime + i * 0.18;
      tone.frequency.value = hz;
      volume.gain.setValueAtTime(PEAK[sound.volume], at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      tone.connect(volume).connect(audio!.destination);
      tone.start(at);
      tone.stop(at + 0.5);
    });
  } catch { /* เครื่องไม่มีเสียง แถบบนจอยังบอกอยู่ */ }
}
