import { useParams } from 'react-router-dom'
import AuditPanel from '../components/AuditPanel.jsx'
import Alert from '../../../components/ui/Alert.jsx'

export default function AuditReportPage() {
  const { websiteId, auditId } = useParams()
  if (![websiteId, auditId].every((value) => /^[a-fA-F0-9]{24}$/.test(value || ''))) return <Alert>Invalid audit link.</Alert>
  return <AuditPanel key={websiteId + auditId} websiteId={websiteId} initialAuditId={auditId} />
}
