import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { logs } from '../../../utils/logs.js'
import { useAuth } from '../../../hooks/useAuth.js'
import ConfirmDialog from '../../../components/common/ConfirmDialog.jsx'
import Button from '../../../components/ui/Button.jsx'

export default function SessionSettings() {
  const { logoutAll } = useAuth()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  return <>
    <p className="mb-5 text-sm leading-relaxed text-muted">Sign out on every device, including this one.</p>
    <Button variant="outline" leadingIcon={LogOut} className="w-full border-danger/25 text-danger hover:bg-danger-soft hover:text-danger" onClick={() => setOpen(true)}>Sign out of all sessions</Button>
    <ConfirmDialog open={open} onClose={() => setOpen(false)} pending={pending}
      title="Sign out of all sessions?" confirmLabel="Sign out everywhere" onConfirm={async () => {
        setPending(true)
        try { await logoutAll(); logs.info('All sessions signed out') }
        catch (error) { logs.error('Sign out of all sessions failed', error) }
        finally { setPending(false); setOpen(false) }
      }}>This will sign you out on every device.</ConfirmDialog>
  </>
}
