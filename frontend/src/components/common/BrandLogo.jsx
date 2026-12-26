import { Link } from 'react-router-dom'

export default function BrandLogo({ to = '/' }) {
  return <Link to={to} aria-label="FlowPilot home" className="inline-flex w-fit items-center gap-2.5 rounded text-lg font-bold tracking-tight text-ink">
    <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" className="shrink-0 text-primary">
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path d="M9 22V10h14M9 16h10l-4 6" fill="none" stroke="white" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    FlowPilot
  </Link>
}
