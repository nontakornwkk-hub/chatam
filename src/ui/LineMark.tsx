/** กล่องข้อความสีเขียว ใช้บอกว่าเป็นเรื่องของ LINE */
export const LineMark = ({ className = 'size-12 rounded-2xl' }: { className?: string }) => (
  <span aria-hidden className={`grid shrink-0 place-items-center bg-line text-white ${className}`}>
    <svg viewBox="0 0 24 24" className="size-3/5" fill="currentColor"><path d="M12 3C6.5 3 2 6.6 2 11c0 4 3.6 7.3 8.4 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.2 1c0 .3-.2 1.1 1 .6s6.3-3.7 8.6-6.4C22 14 22 12.5 22 11c0-4.4-4.5-8-10-8z" /></svg>
  </span>
);
