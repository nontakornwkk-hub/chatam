import { useCatalog, useDeviceId } from '../../local/catalog';
import type { TabId } from './NavRail';
import { SyncBadge } from './SyncBadge';
import { UpdatePrompt } from './UpdatePrompt';

const TITLES: Record<TabId, string> = { sell: 'หน้าขาย', queue: 'คิวออเดอร์', tables: 'โต๊ะ', delivery: 'จัดส่ง', menu: 'จัดการเมนู', members: 'สมาชิก', reports: 'สรุปยอดขาย', settings: 'ตั้งค่าร้าน' };

type Props = { tab: TabId; update: ServiceWorker | null; /** แทนชื่อแท็บ */ title?: string; /** แทนชื่อร้านและเครื่อง */ detail?: string };
export function PageHeader({ tab, update, title, detail }: Props) {
  const catalog = useCatalog();
  const deviceId = useDeviceId();
  const device = catalog?.devices.find((d) => d.id === deviceId)?.name;
  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold md:text-[1.75rem]">{title ?? TITLES[tab]}</h1>
        <p className="truncate text-sm text-stone-600">{detail ?? [catalog?.settings.shopName, device].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <UpdatePrompt waiting={update} />
        <SyncBadge />
      </div>
    </header>
  );
}
