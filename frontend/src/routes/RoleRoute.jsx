import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'
import SessionState from '../components/common/SessionState.jsx'
import { ROUTES } from '../constants/routes.js'

export default function RoleRoute({ allowedRoles }) {
  const { isAuthenticated, user } = useAuth()
  return <SessionState>{!isAuthenticated ? <Navigate to={ROUTES.login} replace />
    : allowedRoles.includes(user.role) ? <Outlet /> : <Navigate to={ROUTES.forbidden} replace />}</SessionState>
}
