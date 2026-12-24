import { useEffect, useState } from 'react';

/** เวลาปัจจุบัน เดินทุก 5 วินาที */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
