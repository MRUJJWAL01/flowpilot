import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.js'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'

export default function AuthNotices() {
  const { notice, logoutError, retryLogout } = useAuth()
  const location = useLocation()
  const [pending, setPending] = useState(false)
  const message = notice || location.state?.notice
  if (logoutError) return <Alert variant="warning">
    <p>You are signed out here. Server sign-out could not be confirmed.</p>
    <Button variant="outline" size="small" className="mt-3" loading={pending} onClick={async () => {
      setPending(true)
      try { await retryLogout() } catch { /* The session service retains the recovery state. */ }
      finally { setPending(false) }
    }}>Retry sign out</Button>
  </Alert>
  return message ? <Alert variant="info">{message}</Alert> : null
}
