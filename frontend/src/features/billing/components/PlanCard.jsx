import Card from '../../../components/ui/Card.jsx'
import Button from '../../../components/ui/Button.jsx'
import { formatPrice, formatInterval } from '../billing.formatters.js'

export default function PlanCard({ plan, currency, current, action, disabled, onSelect }) {
  const { entitlements } = plan
  return <Card className="flex min-w-0 flex-col">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{plan.name}</h2>
    </div>
    <p className="mt-4 text-2xl font-semibold tracking-tight">
      {formatPrice(plan.amountPaisa, currency)}
      {plan.amountPaisa > 0 && <span className="text-sm font-normal text-muted"> / month</span>}
    </p>
    <ul className="mb-6 mt-5 space-y-3 text-sm text-muted">
      <li>{entitlements.maxWebsites === null ? 'Unlimited websites' : entitlements.maxWebsites + (entitlements.maxWebsites === 1 ? ' website' : ' websites')}</li>
      <li>Audits every {formatInterval(entitlements.minAuditIntervalMinutes)}</li>
      <li>AI suggestions {entitlements.aiEnabled ? 'included' : 'unavailable'}</li>
      <li>{entitlements.jobPriority === 'high' ? 'High' : 'Normal'} queue priority</li>
    </ul>
    <Button className="mt-auto w-full" variant={current ? 'outline' : 'primary'} disabled={disabled || current}
      onClick={() => onSelect(plan.code)} aria-label={current ? plan.name + ' is your current plan' : action + ' ' + plan.name}>
      {current ? 'Current plan' : action + ' ' + plan.name}
    </Button>
  </Card>
}
