import Modal from '../ui/Modal.jsx'
import Button from '../ui/Button.jsx'

export default function ConfirmDialog({ open, onClose, onConfirm, pending, title, children, confirmLabel }) {
  return <Modal open={open} onClose={onClose} title={title} pending={pending}>
    <p className="text-sm leading-6 text-muted">{children}</p>
    <div className="mt-6 flex flex-wrap justify-end gap-3">
      <Button variant="outline" onClick={onClose} disabled={pending} autoFocus>Cancel</Button>
      <Button variant="destructive" onClick={onConfirm} loading={pending}>{confirmLabel}</Button>
    </div>
  </Modal>
}
