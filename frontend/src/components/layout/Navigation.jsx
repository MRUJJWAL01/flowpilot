import { NavLink } from 'react-router-dom'
import { navigation } from './navigation.js'
import { useAuth } from '../../hooks/useAuth.js'
import { cn } from '../../utils/cn.js'

export default function Navigation({ onNavigate }) {
  const { user } = useAuth()
  return <nav aria-label="Main navigation" className="space-y-1">
    {navigation.filter((item) => !item.allowedRoles || item.allowedRoles.includes(user.role)).map(({ id, label, icon: Icon, path, end }) =>
      <NavLink key={id} to={path} end={end} onClick={onNavigate}
        className={({ isActive }) => cn('flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
          isActive ? 'bg-primary-soft text-primary-hover' : 'text-muted hover:bg-canvas hover:text-ink')}>
        <Icon aria-hidden="true" className="size-[18px] shrink-0" />{label}
      </NavLink>)}
  </nav>
}
