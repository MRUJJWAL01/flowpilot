import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth.js'
import { formatDate } from '../../../utils/formatters.js'
import Avatar from '../../../components/ui/Avatar.jsx'
import Card from '../../../components/ui/Card.jsx'
import { ROUTES } from '../../../constants/routes.js'
import SubscriptionSummary from '../../billing/components/SubscriptionSummary.jsx'

export default function DashboardPage() {
  const { user } = useAuth()
  return <div className="grid max-w-4xl gap-4 md:grid-cols-2"><Card>
    <div className="flex min-w-0 items-start gap-4">
      <Avatar name={user.name} className="size-12 text-base" />
      <div className="min-w-0">
        <h2 className="break-words text-xl font-semibold tracking-tight">{user.name}</h2>
        <p className="mt-1 break-all text-sm text-muted">{user.email}</p>
      </div>
    </div>
    <dl className="mt-6 border-t border-border pt-5 text-sm">
      <div className="flex flex-wrap justify-between gap-3"><dt className="text-muted">Member since</dt><dd className="font-medium">{formatDate(user.createdAt)}</dd></div>
    </dl>
    <Link to={ROUTES.settings} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium hover:bg-canvas">
      Account settings<ArrowRight aria-hidden="true" className="size-4" />
    </Link>
  </Card><SubscriptionSummary /></div>
}
