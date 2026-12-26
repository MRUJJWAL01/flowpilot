import { useState } from 'react'
import { useAuth } from '../../../hooks/useAuth.js'
import ConfirmDialog from '../../../components/common/ConfirmDialog.jsx'
import Button from '../../../components/ui/Button.jsx'

export default function SessionSettings() {
  const { logoutAll } = useAuth()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  return <>
    <Button variant="outline" onClick={() => setOpen(true)}>Sign out of all sessions</Button>
    <ConfirmDialog open={open} onClose={() => setOpen(false)} pending={pending}
      title="Sign out of all sessions?" confirmLabel="Sign out everywhere" onConfirm={async () => {
        setPending(true)
        try { await logoutAll() } catch { /* Recovery remains available on the sign-in page. */ }
        finally { setPending(false); setOpen(false) }
      }}>This will sign you out on every device.</ConfirmDialog>
  </>
}
