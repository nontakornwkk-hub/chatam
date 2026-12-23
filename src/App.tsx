import { useState } from 'react';
import { AuthGate } from './features/auth/AuthGate';

const TABS = [['sell', 'ขาย'], ['queue', 'คิว'], ['menu', 'เมนู'], ['reports', 'ยอดขาย'], ['settings', 'ตั้งค่า']] as const;
export type TabId = (typeof TABS)[number][0];

export function App() {
  return <AuthGate><Shell /></AuthGate>;
}

function Shell() {
  const [tab, setTab] = useState<TabId>('sell');
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 bg-leaf-900 px-2 text-white">
        <nav role="tablist" className="flex overflow-x-auto">
          {TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className="min-h-14 min-w-14 border-b-4 border-transparent px-3 text-lg font-semibold aria-selected:border-white">
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="min-h-0 flex-1" />
    </div>
  );
}
