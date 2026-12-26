import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar.jsx'
import Header from './Header.jsx'

export default function AppLayout() {
  const location = useLocation()
  return <div className="min-h-svh">
    <a href="#main" className="sr-only z-50 rounded-lg bg-surface p-3 focus:not-sr-only focus:fixed focus:left-4 focus:top-3">Skip to content</a>
    <Sidebar />
    <div className="min-w-0 lg:pl-60">
      <Header key={location.pathname} />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl p-4 outline-none sm:p-6"><Outlet /></main>
    </div>
  </div>
}
