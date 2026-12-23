import { useState } from 'react';
import { useCatalog } from '../../local/catalog';
import { OrderHistory } from './OrderHistory';
import { QueuePanel } from './QueuePanel';

export function QueueScreen() {
  const settings = useCatalog()?.settings;
  const [view, setView] = useState<'waiting' | 'day'>('waiting');
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex gap-2">
        {([['waiting', 'รอชง'], ['day', 'บิลวันนี้']] as const).map(([id, label]) => (
          <button key={id} aria-pressed={view === id} onClick={() => setView(id)}
            className="chip">{label}</button>
        ))}
      </div>
      <div className="min-h-0 flex-1">{view === 'waiting' ? <QueuePanel wide /> : settings && <OrderHistory settings={settings} />}</div>
    </div>
  );
}
