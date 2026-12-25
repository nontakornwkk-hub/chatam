/** ลำดับขั้นที่ลูกค้าเห็น ขั้นที่ผ่านแล้วเป็นแถบดำ */
export function Steps({ names, at }: { names: string[]; at: number }) {
  return (
    <ol className="grid auto-cols-fr grid-flow-col gap-1.5 text-center text-sm">
      {names.map((name, i) => (
        <li key={name} aria-current={i === at ? 'step' : undefined} className={i === at ? 'font-bold' : 'text-stone-700'}>
          <span aria-hidden className={`mb-1.5 block h-2 rounded-full ${i <= at ? 'bg-ink' : 'bg-white'}`} />{name}
        </li>
      ))}
    </ol>
  );
}
