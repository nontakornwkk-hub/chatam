export function Switch({ label, checked, onChange, disabled, on = 'มีขาย', off = 'หมด' }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; on?: string; off?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className="inline-flex min-h-12 min-w-24 items-center justify-center rounded-full border px-3 font-semibold disabled:opacity-45 aria-checked:border-emerald-300 aria-checked:bg-emerald-50 aria-checked:text-emerald-900 aria-[checked=false]:border-red-300 aria-[checked=false]:bg-red-50 aria-[checked=false]:text-red-800">
      {checked ? on : off}
    </button>
  );
}
