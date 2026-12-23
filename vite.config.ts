import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** สร้าง sw.js ที่รู้จักทุกไฟล์ของเวอร์ชันนี้ เนื้อหาเปลี่ยนเมื่อไร เบราว์เซอร์จะเห็นว่าเป็นเวอร์ชันใหม่ */
function serviceWorker(): Plugin {
  return {
    name: 'chatam-service-worker',
    apply: 'build',
    applyToEnvironment: (environment) => environment.name === 'client',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const hash = createHash('sha256');
        for (const [name, file] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b)))
          hash.update(name).update(file.type === 'chunk' ? file.code : file.source);
        const publicFiles = readdirSync('public');
        for (const f of publicFiles) hash.update(readFileSync(`public/${f}`));
        const template = readFileSync('src/sw.js', 'utf8');
        const files = ['/', ...Object.keys(bundle).filter((n) => n.startsWith('assets/')).map((n) => `/${n}`), ...publicFiles.map((f) => `/${f}`)];
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: template.replace("'chatam-__BUILD__'", `'chatam-${hash.update(template).digest('hex').slice(0, 12)}'`).replace('= __FILES__', `= ${JSON.stringify(files)}`),
        });
      },
    },
  };
}

export default defineConfig({ plugins: [react(), tailwindcss(), cloudflare(), serviceWorker()] });
