import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'
import BrandLogo from '../components/common/BrandLogo.jsx'
import { ROUTES } from '../constants/routes.js'

export default function NotFoundPage() {
  const { isAuthenticated } = useAuth()
  return <main id="main" className="mx-auto flex min-h-svh max-w-md flex-col items-start justify-center gap-5 px-5">
    <BrandLogo /><h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
    <Link to={isAuthenticated ? ROUTES.dashboard : ROUTES.login} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover">
      {isAuthenticated ? 'Back to dashboard' : 'Back to sign in'}
    </Link>
  </main>
}
