export function Switch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className="inline-flex min-h-12 min-w-24 items-center justify-center rounded-xl border px-3 font-semibold disabled:opacity-45 aria-checked:border-leaf-600 aria-checked:bg-leaf-100 aria-checked:text-leaf-900 aria-[checked=false]:border-red-300 aria-[checked=false]:bg-red-50 aria-[checked=false]:text-red-800">
      {checked ? 'มีขาย' : 'หมด'}
    </button>
  );
}
