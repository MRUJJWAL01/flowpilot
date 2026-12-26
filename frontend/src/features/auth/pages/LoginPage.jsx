import LoginForm from '../components/LoginForm.jsx'
import AuthNotices from '../../../components/common/AuthNotices.jsx'

export default function LoginPage() {
  return <div className="space-y-6">
    <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
    <AuthNotices />
    <LoginForm />
  </div>
}
