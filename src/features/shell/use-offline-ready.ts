import { useEffect, useState } from 'react';

const WAIT_MS = 20_000;

/** ready คือเก็บตัวแอปไว้ในเครื่องแล้ว โหลดหน้าใหม่ได้แม้ไม่มีเน็ต */
export function useOfflineReady(): 'checking' | 'ready' | 'missing' {
  const [state, setState] = useState<'checking' | 'ready' | 'missing'>(() => ('serviceWorker' in navigator ? 'checking' : 'missing'));
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let gone = false;
    const timer = setTimeout(() => setState('missing'), WAIT_MS);
    void navigator.serviceWorker.ready.then(() => { clearTimeout(timer); if (!gone) setState('ready'); });
    return () => { gone = true; clearTimeout(timer); };
  }, []);
  return state;
}
