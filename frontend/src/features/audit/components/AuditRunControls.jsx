import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { auditApi } from '../audit.api.js'
import { logs } from '../../../utils/logs.js'
import { formatDateTime as formatDate } from '../../../utils/formatters.js'
import Button from '../../../components/ui/Button.jsx'
import Alert from '../../../components/ui/Alert.jsx'

function auditEligibilityTime(website, latest, minimumMinutes) {
  const interval = Math.max(minimumMinutes, website.auditIntervalMinutes || 0) * 60000
  const times = [website.lastAuditAt, latest?.startedAt, latest?.createdAt].filter(Boolean)
    .map((value) => new Date(value).getTime()).filter(Number.isFinite)
  return times.length ? Math.max(...times) + interval : 0
}
export default function AuditRunControls({ websiteId, website, minAuditIntervalMinutes, latest, onQueued, compact = false }) {
  const key = useRef(null)
  const pending = useRef(false)
  const [now, setNow] = useState(Date.now)
  const eligibleAt = auditEligibilityTime(website, latest, minAuditIntervalMinutes)
  useEffect(() => {
    if (eligibleAt <= Date.now()) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(eligibleAt - Date.now() + 10, 60000))
    return () => clearTimeout(timer)
  }, [eligibleAt, now])
  const mutation = useMutation({
    retry: false,
    mutationFn: async () => {
      key.current ??= { websiteId, value: crypto.randomUUID() }
      if (key.current.websiteId !== websiteId) key.current = { websiteId, value: crypto.randomUUID() }
      return auditApi.run(websiteId, key.current.value)
    },
    onSuccess: async (result) => {
      key.current = null
      logs.info('Audit queued')
      await onQueued?.(result)
    },
    onError: (error) => logs.error('Audit queue request failed', error),
  })
  const active = ['QUEUED', 'RUNNING'].includes(latest?.status) ||
    (mutation.data && mutation.data.auditId !== latest?.id)
  const disabled = website.status !== 'ACTIVE' || active || eligibleAt > now
  const showEligibility = eligibleAt > now && (!website.nextAuditAt ||
    formatDate(website.nextAuditAt) !== formatDate(new Date(eligibleAt).toISOString()))
  async function run() {
    if (pending.current || disabled) return
    pending.current = true
    try { await mutation.mutateAsync() } catch { /* The actionable error remains visible for retry. */ }
    finally { pending.current = false }
  }
  return <div className={compact ? 'space-y-3' : 'space-y-3 rounded-xl border border-border bg-surface p-5 sm:p-6'}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      {!compact && <div className="flex flex-wrap gap-x-8 gap-y-3 text-xs text-muted">
        {website.nextAuditAt && <p>Next scheduled:<span className="mt-1 block text-sm font-medium text-ink">{formatDate(website.nextAuditAt)}</span></p>}
        {website.lastAuditAt && <p>Last successful:<span className="mt-1 block text-sm font-medium text-ink">{formatDate(website.lastAuditAt)}</span></p>}
        {showEligibility && <p>Next available:<span className="mt-1 block text-sm font-medium text-ink">{formatDate(new Date(eligibleAt).toISOString())}</span></p>}
        {website.status === 'PAUSED' && <p>Resume this website to run audits.</p>}
      </div>}
      <Button leadingIcon={Play} size={compact ? 'small' : undefined} loading={mutation.isPending} disabled={Boolean(disabled)} onClick={() => { void run() }}>Run Audit</Button>
    </div>
    {mutation.isError && <Alert>{mutation.error.message}</Alert>}
  </div>
}
