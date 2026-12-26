import { useAuth } from '../../hooks/useAuth.js'
import LoadingScreen from './LoadingScreen.jsx'
import Button from '../ui/Button.jsx'
import Alert from '../ui/Alert.jsx'
import { AUTH_STATUS } from '../../constants/auth.js'

export default function SessionState({ children }) {
  const auth = useAuth()
  if (auth.isInitializing) return <LoadingScreen />
  if (auth.status === AUTH_STATUS.ERROR) return <main id="main" className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 px-5">
    <h1 className="text-xl font-semibold">Unable to load your account</h1>
    <Alert>{auth.authError?.message || 'Check your connection and try again.'}</Alert>
    <Button onClick={auth.retrySessionRestoration}>Try again</Button>
  </main>
  return children
}
