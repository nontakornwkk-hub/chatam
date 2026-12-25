import type { PlaceKind } from '../domain/place';
import { PLACE_LOOK } from './place-look';

/** ไอคอนเดียวกับบนแผนที่ ใช้ในรายการ */
export const PlaceDot = ({ kind }: { kind: PlaceKind }) => (
  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full text-white" style={{ background: PLACE_LOOK[kind].color }}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5"><path d={PLACE_LOOK[kind].path} /></svg>
  </span>
);
