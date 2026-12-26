import { Link } from 'react-router-dom'
import BrandLogo from '../components/common/BrandLogo.jsx'
import { ROUTES } from '../constants/routes.js'

export default function ForbiddenPage() {
  return <main id="main" className="mx-auto flex min-h-svh max-w-md flex-col items-start justify-center gap-5 px-5">
    <BrandLogo /><h1 className="text-2xl font-semibold tracking-tight">Access denied</h1>
    <p className="text-sm text-muted">You do not have access to this page.</p>
    <Link to={ROUTES.dashboard} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover">Back to dashboard</Link>
  </main>
}
