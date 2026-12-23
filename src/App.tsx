import { useEffect, useState } from 'react';
import { getBackend } from './backend';
import { AuthGate } from './features/auth/AuthGate';
import { MenuScreen } from './features/menu/MenuScreen';
import { QueuePanel } from './features/queue/QueuePanel';
import { QueueScreen } from './features/queue/QueueScreen';
import { ReportScreen } from './features/reports/ReportScreen';
import { SellScreen } from './features/sell/SellScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { SyncBadge } from './features/shell/SyncBadge';
import { UpdatePrompt } from './features/shell/UpdatePrompt';
import { startSync } from './local/sync';

const TABS = [['sell', 'ขาย'], ['queue', 'คิว'], ['menu', 'เมนู'], ['reports', 'ยอดขาย'], ['settings', 'ตั้งค่า']] as const;
type TabId = (typeof TABS)[number][0];

export function App() {
  return <AuthGate><Shell /></AuthGate>;
}

function Shell() {
  const [tab, setTab] = useState<TabId>('sell');
  useEffect(() => startSync(getBackend()), []);
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-end gap-x-2 bg-leaf-900 px-2 text-white">
        <nav role="tablist" className="flex w-full overflow-x-auto sm:w-auto sm:flex-1">
          {TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className="min-h-14 min-w-14 shrink-0 border-b-4 border-transparent px-3 text-lg font-semibold aria-selected:border-white">
              {label}
            </button>
          ))}
        </nav>
        <UpdatePrompt />
        <SyncBadge />
      </header>
      <main className="min-h-0 flex-1">
        {/* หน้าขายคงอยู่ตลอด บิลที่คีย์ค้างจึงไม่หายเมื่อสลับแท็บ */}
        <div className="flex h-full" hidden={tab !== 'sell'}>
          <div className="min-w-0 flex-1"><SellScreen /></div>
          {tab === 'sell' && <aside className="hidden w-72 shrink-0 border-l border-stone-300 lg:block xl:w-80"><QueuePanel /></aside>}
        </div>
        {tab === 'queue' && <QueueScreen />}
        {tab === 'menu' && <MenuScreen />}
        {tab === 'reports' && <ReportScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
    </div>
  );
}
