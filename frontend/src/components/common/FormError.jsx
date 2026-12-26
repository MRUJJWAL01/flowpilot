import Alert from '../ui/Alert.jsx'
import { useCooldown } from '../../hooks/useCooldown.js'

export default function FormError({ error, retryAt = 0 }) {
  const remaining = useCooldown(retryAt)
  if (!error?.message) return null
  return <Alert>{error.message}{remaining > 0 && <span className="mt-1 block">Try again in {remaining} seconds.</span>}</Alert>
}
