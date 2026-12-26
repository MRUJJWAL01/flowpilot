import { Outlet } from 'react-router-dom'
import BrandLogo from '../common/BrandLogo.jsx'

export default function AuthLayout() {
  return <main id="main" className="flex min-h-svh flex-col items-center justify-center px-4 py-10 sm:py-14">
    <div className="mb-7"><BrandLogo /></div>
    <div className="w-full max-w-[420px] rounded-xl border border-border bg-surface p-5 shadow-xs sm:p-8">
      <Outlet />
    </div>
  </main>
}
