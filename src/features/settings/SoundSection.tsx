import { useId } from 'react';
import { type Alarm, play, TONE_NAMES, type Tone } from '../tables/chime';
import type { Draft, Form, Problems } from './form';
import { Card, ToggleRow } from './parts';

const ALARMS: [Alarm, 'toneCash' | 'toneClaim' | 'toneLate', string][] = [['cash', 'toneCash', 'ออเดอร์ใหม่และคำขอจากโต๊ะ'], ['claim', 'toneClaim', 'ลูกค้าแนบสลิปแล้ว'], ['late', 'toneLate', 'ออเดอร์ล่าช้า']];
type Props = { form: Form; problems: Problems; set: (change: Draft) => void };

export function SoundSection({ form, problems, set }: Props) {
  const id = useId();
  return (
    <>
      <Card title="เสียงแจ้งเตือนในร้าน" detail="ตั้งแยกแต่ละเครื่อง">
        <ToggleRow label="เปิดเสียงเตือน" detail={form.soundOn ? 'ดังทุกหน้าของแอปในเครื่องนี้' : 'ปิดเสียง ยังเห็นแถบออเดอร์บนจอ'} checked={form.soundOn} onChange={(soundOn) => set({ soundOn })} />
        {form.soundOn && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {ALARMS.map(([alarm, key, label]) => (
                <label key={alarm} className="block"><span className="mb-1 block font-semibold">{label}</span>
                  <select className="field text-lg" value={form[key]} onChange={(e) => { const tone = e.target.value as Tone; set({ [key]: tone }); play(tone, form.volume); }}>
                    {TONE_NAMES.map(([tone, name]) => <option key={tone} value={tone}>{name}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div>
              <label htmlFor={id} className="mb-1 flex justify-between font-semibold"><span>ระดับเสียง</span><span aria-hidden className="tabular-nums">{form.volume}%</span></label>
              <input id={id} type="range" min={0} max={100} step={5} className="h-12 w-full accent-ink" value={form.volume} aria-valuetext={`${form.volume}%`} onChange={(e) => set({ volume: Number(e.target.value) })} />
            </div>
            <ToggleRow label="เตือนซ้ำทุก 30 วินาที" detail={form.repeat ? 'จนกว่าจะเปิดออเดอร์หรือรับเงิน' : 'ดังครั้งเดียวต่อออเดอร์'} checked={form.repeat} onChange={(repeat) => set({ repeat })} />
            <button type="button" className="btn-soft" onClick={() => play(form.toneCash === 'off' ? 'bell' : form.toneCash, form.volume)}>ทดสอบเสียง</button>
          </>
        )}
      </Card>
      {form.soundOn && (
        <Card title="โหมดเงียบ">
          <ToggleRow label="ปิดเสียงช่วงเวลาที่กำหนด" detail={form.quiet ? `เงียบ ${form.quietFrom} ถึง ${form.quietTo}` : 'ดังได้ตลอดเวลา'} checked={form.quiet} onChange={(quiet) => set({ quiet })} />
          {form.quiet && (
            <div className="grid grid-cols-2 gap-3">
              {([['quietFrom', 'ตั้งแต่'], ['quietTo', 'ถึง']] as const).map(([key, label]) => (
                <label key={key} className="block"><span className="mb-1 block font-semibold">{label}</span>
                  <input type="time" className="field text-lg" value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
                  {problems[key] && <span className="mt-1 block text-sm font-semibold text-amber-900">{problems[key]}</span>}</label>
              ))}
            </div>
          )}
        </Card>
      )}
    </>
  );
}
