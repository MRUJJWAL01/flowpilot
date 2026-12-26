import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'
import SessionState from '../components/common/SessionState.jsx'
import { ROUTES } from '../constants/routes.js'

export default function RootRoute() {
  const { isAuthenticated } = useAuth()
  return <SessionState><Navigate to={isAuthenticated ? ROUTES.dashboard : ROUTES.login} replace /></SessionState>
}
