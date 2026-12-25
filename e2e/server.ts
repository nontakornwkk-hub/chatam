import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { unstable_startWorker as startWorker } from 'wrangler';

const OWNER = 'owner@example.test';
const TEMPLATE = path.resolve('.e2e/template');
const node = (file: string, ...args: string[]) => execFileSync(process.execPath, [file, ...args], { stdio: 'pipe', env: { ...process.env, CI: '1' } });

/** สร้างเว็บและฐานข้อมูลต้นแบบครั้งเดียว แล้วแต่ละเทสต์คัดลอกไปใช้ */
export default function globalSetup() {
  rmSync('.e2e', { recursive: true, force: true });
  node('node_modules/vite/bin/vite.js', 'build');
  rmSync('dist/chatam/.dev.vars', { force: true }); // ค่าทดลองของเครื่องนี้ต้องไม่มีผลกับเทสต์
  const d1 = (...args: string[]) => node('node_modules/wrangler/bin/wrangler.js', 'd1', ...args, '--local', '--persist-to', TEMPLATE);
  d1('migrations', 'apply', 'chatam');
  d1('execute', 'chatam', '--file', 'migrations-dev/seed.sql');
}

/** แทนบริการเส้นทาง แต่ละช่วงหักมุมหนึ่งครั้ง ยาว 2 กม. ใช้เวลา 10 นาที บ้านเหนือละติจูด 14 ไกล 6 กม. */
async function routeServer() {
  const server = createServer((req, res) => {
    const points = new URL(req.url!, 'http://x').searchParams.get('waypoints')!.split('|').map((p) => p.split(',').map(Number) as [number, number]);
    const legs = points.slice(1).map((b, i) => ({ from: points[i]!, b }));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { time: 600 * legs.length, legs: legs.map(({ b }) => ({ time: 600, distance: b[0] > 14 ? 6000 : 2000, steps: [{ from_index: 1, instruction: { type: 'Left', streets: ['ถนนทดลอง'] } }] })) }, geometry: { type: 'MultiLineString', coordinates: legs.map(({ from: a, b }) => [[a[1], a[0]], [b[1], a[0]], [b[1], b[0]]]) } }] }));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, stop: () => server.close() };
}

export async function startServer(options: { signedIn: boolean; lineUrl?: string }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'chatam-e2e-'));
  cpSync(TEMPLATE, dir, { recursive: true });
  const routes = await routeServer();
  const worker = await startWorker({
    config: 'dist/chatam/wrangler.json',
    bindings: {
      OWNER_EMAIL: { type: 'plain_text', value: OWNER },
      GEOAPIFY_KEY: { type: 'plain_text', value: 'test' },
      ROUTE_URL: { type: 'plain_text', value: routes.url },
      ...(options.lineUrl ? { LINE_URL: { type: 'plain_text' as const, value: options.lineUrl } } : {}),
      ...(options.signedIn ? { DEV_OWNER_EMAIL: { type: 'plain_text' as const, value: OWNER } } : {}),
    },
    dev: { server: { hostname: '127.0.0.1', port: 0 }, inspector: false, persist: dir, watch: false, logLevel: 'error' },
  });
  await worker.ready;
  const url = (await worker.url).origin;
  return {
    url,
    async stop() {
      await worker.dispose();
      routes.stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}
