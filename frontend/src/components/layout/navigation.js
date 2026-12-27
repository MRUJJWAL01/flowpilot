import { LayoutDashboard, Settings, CreditCard, Users, Shield, Globe } from 'lucide-react'
import { ROUTES } from '../../constants/routes.js'

export const navigation = Object.freeze([
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: ROUTES.dashboard },
  { id: 'websites', label: 'Websites', icon: Globe, path: ROUTES.websites },
  { id: 'billing', label: 'Billing', icon: CreditCard, path: ROUTES.billing },
  { id: 'admin', label: 'Admin', icon: Shield, path: ROUTES.admin, allowedRoles: ['ADMIN'], end: true },
  { id: 'admin-users', label: 'User management', icon: Users, path: ROUTES.adminUsers, allowedRoles: ['ADMIN'] },
  { id: 'settings', label: 'Settings', icon: Settings, path: ROUTES.settings },
])
