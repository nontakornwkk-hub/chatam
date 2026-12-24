let audio: AudioContext | undefined;

/** เบราว์เซอร์ให้มีเสียงหลังเจ้าของแตะจอครั้งแรกแล้วเท่านั้น */
export function chime() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    [880, 1175].forEach((hz, i) => {
      const [tone, volume] = [audio!.createOscillator(), audio!.createGain()];
      const at = audio!.currentTime + i * 0.18;
      tone.frequency.value = hz;
      volume.gain.setValueAtTime(0.25, at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      tone.connect(volume).connect(audio!.destination);
      tone.start(at);
      tone.stop(at + 0.5);
    });
  } catch { /* เครื่องไม่มีเสียง แถบบนจอยังบอกอยู่ */ }
}
