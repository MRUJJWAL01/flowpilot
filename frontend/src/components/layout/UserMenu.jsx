import { ChevronDown, LogOut, Settings } from 'lucide-react'
import Avatar from '../ui/Avatar.jsx'
import Dropdown from '../ui/Dropdown.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import { ROUTES } from '../../constants/routes.js'

export default function UserMenu() {
  const { user, logout } = useAuth()
  return <Dropdown label="Account menu"
    trigger={<><Avatar name={user.name} /><ChevronDown aria-hidden="true" className="size-4" /></>}
    header={<><p className="break-words text-sm font-medium text-ink">{user.name}</p>
      <p className="mt-0.5 break-all text-xs text-muted">{user.email}</p></>}
    items={[
      { id: 'settings', label: 'Settings', icon: Settings, to: ROUTES.settings },
      { id: 'logout', label: 'Sign out', icon: LogOut, onSelect: () => { void logout().catch(() => {}) } },
    ]} />
}
