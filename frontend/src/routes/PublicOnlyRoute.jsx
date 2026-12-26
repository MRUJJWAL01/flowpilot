import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'
import SessionState from '../components/common/SessionState.jsx'
import { safeRedirect } from '../utils/safeRedirect.js'

export default function PublicOnlyRoute() {
  const { isAuthenticated } = useAuth()
  const location = useLocation()
  return <SessionState>{isAuthenticated ? <Navigate to={safeRedirect(location.state?.from)} replace /> : <Outlet />}</SessionState>
}
