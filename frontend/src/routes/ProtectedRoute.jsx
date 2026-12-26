import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'
import SessionState from '../components/common/SessionState.jsx'
import { safeRedirect } from '../utils/safeRedirect.js'
import { ROUTES } from '../constants/routes.js'

export default function ProtectedRoute() {
  const { isAuthenticated } = useAuth()
  const location = useLocation()
  return <SessionState>{isAuthenticated ? <Outlet /> : <Navigate to={ROUTES.login} replace state={{ from: safeRedirect(location.pathname + location.search) }} />}</SessionState>
}
