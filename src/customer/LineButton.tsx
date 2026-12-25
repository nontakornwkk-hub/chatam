import { type LineOffer, lineChatUrl } from '../domain/line';
import { Icon } from '../ui/Icon';
import { LineMark } from '../ui/LineMark';

/** ปิดหน้านี้ไปแล้วก็ยังรู้ว่าของเสร็จหรือออกส่ง */
export function LineButton({ line, code, when }: { line: LineOffer; code: string; when: string }) {
  if (line.linked) return <p className="flex items-center justify-center gap-2 rounded-2xl bg-mint px-4 py-3 font-semibold"><Icon name="check" className="size-5" />จะแจ้งทาง LINE เมื่อ{when}</p>;
  return (
    <div className="rounded-2xl bg-white p-3 text-center">
      <a className="btn-dark min-h-14 w-full text-lg" href={lineChatUrl(line.id, code)}><LineMark className="size-8 rounded-xl" />รับแจ้งเตือนทาง LINE</a>
      <p className="mt-2 text-sm text-stone-700">LINE จะเปิดพร้อมข้อความ กดส่งได้เลย</p>
    </div>
  );
}
