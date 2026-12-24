import { useEffect, useState } from 'react';
import type { Spot } from '../../domain/delivery';

/** ตำแหน่งของมือถือเครื่องนี้ระหว่างเปิดหน้าอยู่ ใช้บนจอนี้เท่านั้น */
export function useMe(on: boolean): { me: Spot | null; denied: boolean } {
  const [me, setMe] = useState<Spot | null>(null);
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    if (!on || !('geolocation' in navigator)) return;
    const id = navigator.geolocation.watchPosition(({ coords: c }) => {
      setDenied(false);
      if (c.accuracy <= 200) setMe({ lat: c.latitude, lng: c.longitude }); // หยาบกว่านี้จุดจะกระโดด
    }, (e) => { if (e.code === e.PERMISSION_DENIED) { setDenied(true); setMe(null); } }, { enableHighAccuracy: true, maximumAge: 5000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [on]);
  return { me: on ? me : null, denied: on && denied };
}
