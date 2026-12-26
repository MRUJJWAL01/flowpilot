import Modal from '../ui/Modal.jsx'
import Navigation from './Navigation.jsx'

export default function MobileNavigation({ open, onClose }) {
  return <Modal title="Navigation" open={open} onClose={onClose} drawer>
    <Navigation onNavigate={onClose} />
  </Modal>
}
