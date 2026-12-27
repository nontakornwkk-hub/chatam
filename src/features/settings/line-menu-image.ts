import { MENU_IMAGE_MAX, MENU_SIZE, type MenuTile } from '../../domain/line-menu';
import { PATHS } from '../../ui/Icon';

const TONES = { brand: '#f28a3c', butter: '#f6ebb5', sky: '#d5e8f7' };
const [INK, PANEL] = ['#111111', '#f4f4f2'];
const [GAP, PAD, RADIUS] = [36, 70, 90];

/** วาดเมนูด้วยฟอนต์และไอคอนเดียวกับหน้าร้าน */
export async function drawMenu(canvas: HTMLCanvasElement, tiles: MenuTile[]) {
  const words = tiles.map((t) => t.lines.join('') + t.hint).join('');
  await Promise.all(['600 100px Prompt', '400 60px Prompt'].map((f) => document.fonts.load(f, words)));
  Object.assign(canvas, MENU_SIZE);
  const g = canvas.getContext('2d')!;
  g.fillStyle = PANEL;
  g.fillRect(0, 0, canvas.width, canvas.height);
  tiles.forEach((t, i) => {
    const big = t.key === 'order';
    const x = t.x + (i ? GAP / 2 : GAP), y = GAP;
    const width = t.x + t.width - x - (i === tiles.length - 1 ? GAP : GAP / 2), height = t.height - GAP * 2;
    g.fillStyle = TONES[t.tone];
    g.beginPath();
    g.roundRect(x, y, width, height, RADIUS);
    g.fill();
    const size = big ? 260 : 190;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + PAD + size / 2, y + PAD + size / 2, size / 2, 0, Math.PI * 2);
    g.fill();
    g.save();
    const icon = size * 0.56;
    g.translate(x + PAD + (size - icon) / 2, y + PAD + (size - icon) / 2);
    g.scale(icon / 24, icon / 24);
    Object.assign(g, { strokeStyle: INK, lineWidth: 1.7, lineCap: 'round', lineJoin: 'round' });
    g.stroke(new Path2D(PATHS[t.icon]));
    g.restore();
    g.fillStyle = INK;
    const room = width - PAD * 2;
    const write = (text: string, weight: number, px: number, up: number) => {
      g.font = `${weight} ${px}px Prompt, sans-serif`;
      g.font = `${weight} ${Math.min(px, Math.floor((px * room) / g.measureText(text).width))}px Prompt, sans-serif`;
      g.fillText(text, x + PAD, y + height - up);
    };
    const px = big ? 180 : 124;
    t.lines.forEach((text, n) => write(text, 600, px, PAD + (big ? 116 : 10) + (t.lines.length - 1 - n) * px * 1.3));
    if (t.hint) write(t.hint, 400, 84, PAD);
  });
}

/** LINE รับรูปไม่เกิน 1 MB */
export function menuJpeg(canvas: HTMLCanvasElement): string {
  for (const quality of [0.92, 0.8, 0.6]) {
    const data = canvas.toDataURL('image/jpeg', quality).split(',')[1]!;
    if (data.length * 0.75 <= MENU_IMAGE_MAX) return data;
  }
  throw new Error('menu image too large');
}
