import { useState } from 'react'
import { Menu } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { navigation } from './navigation.js'
import Button from '../ui/Button.jsx'
import MobileNavigation from './MobileNavigation.jsx'
import UserMenu from './UserMenu.jsx'

export default function Header() {
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const title = [...navigation].sort((a, b) => b.path.length - a.path.length).find((item) => location.pathname === item.path || location.pathname.startsWith(item.path + '/'))?.label || 'FlowPilot'
  return <>
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button className="lg:hidden" size="icon" variant="ghost" aria-label="Open navigation"
          aria-expanded={mobileOpen} leadingIcon={Menu} onClick={() => setMobileOpen(true)} />
        <h1 className="truncate text-base font-semibold">{title}</h1>
      </div>
      <UserMenu />
    </header>
    <MobileNavigation open={mobileOpen} onClose={() => setMobileOpen(false)} />
  </>
}
