import { useState } from 'react';
import { formatBaht } from '../../domain/money';
import { owed } from '../../domain/order';
import { SettleDialog } from './SettleDialog';
import { useUnpaid } from './unpaid';

/** ใครยังไม่จ่าย แตะแล้วรับเงินได้เลย */
export function UnpaidList({ className = '', tablesOnly }: { className?: string; tablesOnly?: boolean }) {
  const groups = useUnpaid().filter((g) => !tablesOnly || g.tableId);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = groups.find((g) => g.key === openKey);
  if (groups.length === 0) return null;
  return (
    <section aria-label="ยังไม่จ่าย" className={`rounded-[1.6rem] bg-butter p-3 ${className}`}>
      <h2 className="flex justify-between px-1 font-semibold"><span>ยังไม่จ่าย</span><span className="tabular-nums">฿{formatBaht(groups.reduce((s, g) => s + owed(g.orders), 0))}</span></h2>
      <ul>
        {groups.map((g) => (
          <li key={g.key} className="flex items-center gap-2 border-b border-dashed border-stone-400 py-2 pl-1 last:border-0 last:pb-0">
            <span className="min-w-0 flex-1 leading-snug"><strong className="block truncate text-lg">{g.title}</strong><span className="text-sm text-stone-700">{g.orders.length > 1 ? `${g.orders.length} บิล · ` : ''}฿{formatBaht(owed(g.orders))}</span></span>
            <button className="btn-soft px-4" aria-label={`รับเงิน ${g.title}`} onClick={() => setOpenKey(g.key)}>รับเงิน</button>
          </li>
        ))}
      </ul>
      {open && <SettleDialog title={`รับเงิน ${open.title}`} orders={open.orders} onClose={() => setOpenKey(null)} />}
    </section>
  );
}
