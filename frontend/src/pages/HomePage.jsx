import { useQuery } from '@tanstack/react-query'
import { CircleCheck, RefreshCw } from 'lucide-react'
import Card from '../components/ui/Card.jsx'
import Button from '../components/ui/Button.jsx'
import LoadingSpinner from '../components/ui/LoadingSpinner.jsx'
import ErrorState from '../components/common/ErrorState.jsx'
import { getHealth } from '../services/health.service.js'

export default function HomePage() {
  const health = useQuery({ queryKey: ['health'], queryFn: ({ signal }) => getHealth({ signal }) })

  return (
    <main id="main" className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 py-16 sm:px-10 lg:grid-cols-[1.15fr_1fr] lg:gap-20 lg:py-28">
      <h1 className="max-w-xl text-4xl font-semibold leading-tight tracking-tight text-slate-950 sm:text-5xl lg:text-6xl">
        Website <span className="text-indigo-600">monitoring</span>
      </h1>
      <Card aria-labelledby="connection-title" className="w-full">
        <h2 id="connection-title" className="mb-7 text-lg font-semibold tracking-tight text-slate-950">Connection status</h2>
        <div aria-live="polite" aria-atomic="true" className="min-h-40">
          {health.isPending ? (
            <div className="flex items-center gap-3 py-6 text-slate-600">
              <LoadingSpinner label="Checking connection" />
              <span>Checking connection…</span>
            </div>
          ) : health.isError ? (
            <ErrorState
              title="Unable to connect"
              message={health.error.code === 'REQUEST_TIMEOUT' ? 'The connection timed out. Please try again.' : 'Please try again in a moment.'}
              onRetry={() => health.refetch()}
              retrying={health.isFetching}
            />
          ) : (
            <div>
              <CircleCheck aria-hidden="true" className="mb-4 size-7 text-emerald-600" />
              <h3 className="font-semibold text-slate-950">Connected</h3>
              <Button onClick={() => health.refetch()} loading={health.isFetching} className="mt-5">
                <RefreshCw aria-hidden="true" className="size-4" /> Check again
              </Button>
            </div>
          )}
        </div>
      </Card>
    </main>
  )
}
