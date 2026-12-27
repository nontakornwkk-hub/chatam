import { useEffect, useState } from 'react';
import { getBackend } from './backend';
import { AuthGate } from './features/auth/AuthGate';
import { DeliveryScreen } from './features/delivery/DeliveryScreen';
import { wasRiding } from './features/delivery/RiderView';
import { MembersScreen } from './features/members/MembersScreen';
import { MenuScreen } from './features/menu/MenuScreen';
import { QueueScreen } from './features/queue/QueueScreen';
import { ReportScreen } from './features/reports/ReportScreen';
import { SellScreen } from './features/sell/SellScreen';
import type { Draft } from './features/settings/form';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { NavRail, type TabId } from './features/shell/NavRail';
import { PageHeader } from './features/shell/PageHeader';
import { useAppUpdate } from './features/shell/UpdatePrompt';
import { TableOrders } from './features/tables/TableOrders';
import { TablesScreen } from './features/tables/TablesScreen';
import { startSync } from './local/sync';
import { useAwake } from './ui/use-awake';

/** แท็บเล็ตที่ตั้งไว้หน้าร้านจอต้องไม่ดับระหว่างรอลูกค้า มือถือของเจ้าของดับตามปกติ */
const isTablet = () => window.matchMedia?.('(pointer: coarse) and (min-width: 48rem) and (min-height: 600px)').matches ?? false;

export function App() {
  return <AuthGate><Shell /></AuthGate>;
}

function Shell() {
  const [tab, setTab] = useState<TabId>(() => (wasRiding() ? 'delivery' : 'sell'));
  const [settingsDraft, setSettingsDraft] = useState<Draft>({});
  const update = useAppUpdate();
  const [tablet] = useState(isTablet);
  useAwake(tablet);
  useEffect(() => startSync(getBackend()), []);
  const header = <PageHeader tab={tab} update={update} />;
  return (
    <div data-pos className="flex h-dvh flex-col-reverse pt-[env(safe-area-inset-top)] md:flex-row">
      <NavRail tab={tab} onTab={setTab} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-3">
        <TableOrders />
        <div className="min-h-0 flex-1">
        {/* หน้าขายคงอยู่ตลอด บิลที่คีย์ค้างจึงไม่หายเมื่อสลับแท็บ */}
        <div className="h-full" hidden={tab !== 'sell'}>
          <SellScreen header={tab === 'sell' && header} />
        </div>
        {tab === 'queue' && <QueueScreen header={header} onSell={() => setTab('sell')} />}
        {tab === 'delivery' && <DeliveryScreen header={header} onSell={() => setTab('sell')} />}
        {tab === 'settings' && <SettingsScreen draft={settingsDraft} onDraft={setSettingsDraft} update={update} onTables={() => setTab('tables')} />}
        {tab !== 'sell' && tab !== 'queue' && tab !== 'delivery' && tab !== 'settings' && (
          <div className="flex h-full flex-col gap-3">
            {header}
            <div className="min-h-0 flex-1">
              {tab === 'tables' && <TablesScreen />}
              {tab === 'menu' && <MenuScreen />}
              {tab === 'members' && <MembersScreen />}
              {tab === 'reports' && <ReportScreen />}
            </div>
          </div>
        )}
        </div>
      </main>
    </div>
  );
}
