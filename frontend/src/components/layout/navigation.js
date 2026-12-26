import { LayoutDashboard, Settings } from 'lucide-react'
import { ROUTES } from '../../constants/routes.js'

export const navigation = Object.freeze([
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: ROUTES.dashboard },
  { id: 'settings', label: 'Settings', icon: Settings, path: ROUTES.settings },
])
