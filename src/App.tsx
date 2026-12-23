import { useEffect, useState } from 'react';
import { getBackend } from './backend';
import { AuthGate } from './features/auth/AuthGate';
import { MenuScreen } from './features/menu/MenuScreen';
import { QueuePanel } from './features/queue/QueuePanel';
import { QueueScreen } from './features/queue/QueueScreen';
import { ReportScreen } from './features/reports/ReportScreen';
import { SellScreen } from './features/sell/SellScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { NavRail, type TabId } from './features/shell/NavRail';
import { PageHeader } from './features/shell/PageHeader';
import { useAppUpdate } from './features/shell/UpdatePrompt';
import { startSync } from './local/sync';

export function App() {
  return <AuthGate><Shell /></AuthGate>;
}

function Shell() {
  const [tab, setTab] = useState<TabId>('sell');
  const update = useAppUpdate();
  useEffect(() => startSync(getBackend()), []);
  const header = <PageHeader tab={tab} update={update} />;
  return (
    <div className="flex h-dvh flex-col-reverse md:flex-row">
      <NavRail tab={tab} onTab={setTab} />
      <main className="min-h-0 min-w-0 flex-1 p-3">
        {/* หน้าขายคงอยู่ตลอด บิลที่คีย์ค้างจึงไม่หายเมื่อสลับแท็บ */}
        <div className="flex h-full gap-3" hidden={tab !== 'sell'}>
          <div className="min-w-0 flex-1"><SellScreen header={tab === 'sell' && header} /></div>
          {tab === 'sell' && <aside className="hidden w-72 shrink-0 min-[1180px]:block"><QueuePanel /></aside>}
        </div>
        {tab !== 'sell' && (
          <div className="flex h-full flex-col gap-3">
            {header}
            <div className="min-h-0 flex-1">
              {tab === 'queue' && <QueueScreen />}
              {tab === 'menu' && <MenuScreen />}
              {tab === 'reports' && <ReportScreen />}
              {tab === 'settings' && <SettingsScreen />}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
