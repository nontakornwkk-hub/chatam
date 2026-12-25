import type { ReactNode } from 'react';
import { MenuArt } from '../../ui/MenuArt';

/** โครงหน้าก่อนเข้าร้าน จอกว้างมีแผงดำซ้าย มือถือปุ่มอยู่ล่างให้นิ้วถึง */
export function SignInPage({ title, detail, children }: { title: string; detail: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid h-dvh overflow-y-auto bg-white lg:grid-cols-2">
      <div className="hidden p-3 pr-0 lg:block">
        <div className="flex h-full flex-col justify-between rounded-[2.5rem] bg-rail p-12 text-white xl:p-16">
          <Logo className="size-20" />
          <div className="grid min-h-0 grid-cols-3 gap-4 py-8">
            {['bg-brand-tint', 'bg-butter', 'bg-mint'].map((tone, i) => <div key={tone} className={`grid min-h-0 place-items-center rounded-[2rem] p-5 ${tone}`}><MenuArt drink={i !== 1} className="h-full max-h-40 min-h-0" /></div>)}
          </div>
          <div>
            <p className="text-6xl font-bold">ChaTam</p>
            <p className="mt-4 text-2xl leading-relaxed text-stone-300">ขาย คิว โต๊ะ และจัดส่ง<br />ในที่เดียว</p>
          </div>
        </div>
      </div>
      <main className="mx-auto flex w-full max-w-md flex-col p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:justify-center">
        <div className="max-lg:my-auto max-lg:py-8 max-lg:text-center">
          <Logo className="mx-auto mb-3 size-24 lg:hidden" />
          <p className="mb-8 text-2xl font-bold lg:hidden">ChaTam</p>
          <h1 className="text-3xl font-bold lg:text-4xl">{title}</h1>
          <div className="mt-2 text-lg leading-relaxed text-stone-600">{detail}</div>
        </div>
        <div className="space-y-3 lg:mt-8">{children}</div>
      </main>
    </div>
  );
}

const Logo = ({ className }: { className: string }) => <img src="/icon-192.png" alt="" className={`rounded-[28%] ${className}`} />;

/** โลโก้ของ Google ต้องใช้สีเดิมบนพื้นขาว */
export const GoogleMark = () => (
  <span className="grid size-9 place-items-center rounded-full bg-white">
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  </span>
);
