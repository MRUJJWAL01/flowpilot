import { Link } from 'react-router-dom'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/common/EmptyState.jsx'

export default function NotFoundPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-xl flex-1 px-6 py-20">
      <Card>
        <EmptyState title="Page not found">
          <Link to="/" className="inline-flex min-h-11 items-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700">Back to home</Link>
        </EmptyState>
      </Card>
    </main>
  )
}
