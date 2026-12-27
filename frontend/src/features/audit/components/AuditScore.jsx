const tones = {
  good: 'text-success', average: 'text-warning', poor: 'text-danger', missing: 'text-muted',
}
export default function AuditScore({ label, value }) {
  const measured = Number.isFinite(value) && value >= 0 && value <= 100
  const tone = !measured ? 'missing' : value >= 90 ? 'good' : value >= 50 ? 'average' : 'poor'
  const accessibleLabel = label.toLowerCase().endsWith('score') ? label : label + ' score'
  return <div className="flex min-w-0 flex-col items-center gap-3 text-center">
    <div role={measured ? 'meter' : 'img'} aria-label={measured ? accessibleLabel : label + ': Not measured'}
      aria-valuemin={measured ? 0 : undefined} aria-valuemax={measured ? 100 : undefined}
      aria-valuenow={measured ? value : undefined}
      className={'relative flex size-24 shrink-0 items-center justify-center sm:size-28 ' + tones[tone]}>
      <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 size-full -rotate-90">
        <circle cx="50" cy="50" r="43" fill="currentColor" opacity="0.04" />
        <circle cx="50" cy="50" r="43" fill="none" stroke="currentColor" strokeWidth="6" opacity="0.12" />
        {measured && <circle cx="50" cy="50" r="43" fill="none" stroke="currentColor" strokeWidth="6"
          strokeLinecap="round" pathLength="100" strokeDasharray={value + ' 100'} />}
      </svg>
      <span className="relative text-3xl font-semibold tabular-nums sm:text-4xl">{measured ? Math.round(value) : '--'}</span>
    </div>
    <p className="text-sm font-medium">{label}</p>
    {!measured && <p className="-mt-2 text-xs text-muted">Not measured</p>}
  </div>
}
