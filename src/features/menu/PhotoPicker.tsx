import { useCallback, useState } from 'react';
import { Icon } from '../../ui/Icon';

type Props = { photo: File | null; imageId: string | null; onPick: (photo: File) => void; onClear: () => void };

/** รูปที่เพิ่งเลือก แสดงจากในเครื่องก่อนส่งขึ้นระบบ */
function LocalPhoto({ photo, onBroken }: { photo: File; onBroken: () => void }) {
  const show = useCallback((el: HTMLImageElement | null) => {
    if (!el) return;
    const url = URL.createObjectURL(photo);
    el.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return <img ref={show} alt="" className="size-full object-cover" onError={onBroken} />;
}

export function PhotoPicker({ photo, imageId, onPick, onClear }: Props) {
  const [broken, setBroken] = useState(false);
  const filled = photo !== null || imageId !== null;
  return (
    <div>
      <div className="relative">
        <label className="relative block h-56 cursor-pointer overflow-hidden rounded-3xl bg-brand-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
          {photo ? <LocalPhoto photo={photo} onBroken={() => { setBroken(true); onClear(); }} />
            : imageId ? <img src={`/api/images/${imageId}`} alt="" className="size-full object-cover" />
            : (
              <span className="flex size-full flex-col items-center justify-center gap-1">
                <span className="mb-1 grid size-16 place-items-center rounded-full bg-white"><Icon name="camera" className="size-8" /></span>
                <span className="text-lg font-semibold">แตะเพื่อใส่รูป</span>
                <span className="text-stone-600">ไม่มีรูปก็ขายได้</span>
              </span>
            )}
          {filled && <span className="btn-soft absolute bottom-3 left-3"><Icon name="camera" className="size-5" />เปลี่ยนรูป</span>}
          <input type="file" accept="image/*" aria-label="รูปสินค้า" className="absolute inset-0 size-full cursor-pointer opacity-0"
            onClick={(e) => { e.currentTarget.value = ''; }}
            onChange={(e) => { const file = e.target.files?.[0]; if (file) { setBroken(false); onPick(file); } }} />
        </label>
        {filled && <button type="button" className="btn-soft absolute right-3 bottom-3" onClick={onClear}>เอารูปออก</button>}
      </div>
      {broken && <p role="alert" className="mt-1 font-semibold text-red-800">ใช้รูปนี้ไม่ได้ ลองรูปอื่น</p>}
    </div>
  );
}
