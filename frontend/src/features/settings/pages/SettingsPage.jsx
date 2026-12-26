import ProfileForm from '../components/ProfileForm.jsx'
import ChangePasswordForm from '../components/ChangePasswordForm.jsx'
import SessionSettings from '../components/SessionSettings.jsx'

export default function SettingsPage() {
  return <div className="max-w-4xl divide-y divide-border rounded-xl border border-border bg-surface">
    <section className="grid gap-5 p-5 sm:p-6 md:grid-cols-[160px_1fr]">
      <h2 className="text-sm font-semibold">Profile</h2><ProfileForm />
    </section>
    <section className="grid gap-5 p-5 sm:p-6 md:grid-cols-[160px_1fr]">
      <h2 className="text-sm font-semibold">Password</h2><ChangePasswordForm />
    </section>
    <section className="grid gap-5 p-5 sm:p-6 md:grid-cols-[160px_1fr]">
      <h2 className="text-sm font-semibold">Sessions</h2><div><SessionSettings /></div>
    </section>
  </div>
}
