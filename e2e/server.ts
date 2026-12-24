import { execFileSync } from 'node:child_process';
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

export async function startServer(options: { signedIn: boolean }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'chatam-e2e-'));
  cpSync(TEMPLATE, dir, { recursive: true });
  const worker = await startWorker({
    config: 'dist/chatam/wrangler.json',
    bindings: {
      OWNER_EMAIL: { type: 'plain_text', value: OWNER },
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
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}
