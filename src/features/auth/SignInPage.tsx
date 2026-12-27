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
