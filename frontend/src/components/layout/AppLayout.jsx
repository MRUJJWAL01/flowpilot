import { Activity } from 'lucide-react'
import { Link, Outlet } from 'react-router-dom'

export default function AppLayout() {
  return (
    <div className="flex min-h-svh flex-col">
      <a className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded focus:bg-white focus:p-3" href="#main">Skip to content</a>
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-20 max-w-6xl items-center px-6 sm:px-10">
          <Link to="/" className="inline-flex items-center gap-3 rounded-md text-xl font-bold tracking-tight text-slate-950" aria-label="FlowPilot home">
            <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-600 text-white"><Activity aria-hidden="true" className="size-6" /></span>
            FlowPilot
          </Link>
        </div>
      </header>
      <Outlet />
    </div>
  )
}
