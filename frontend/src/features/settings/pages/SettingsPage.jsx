import ProfileForm from '../components/ProfileForm.jsx'
import ChangePasswordForm from '../components/ChangePasswordForm.jsx'
import SessionSettings from '../components/SessionSettings.jsx'

export default function SettingsPage() {
  return <div className="mx-auto grid max-w-5xl items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
    <div className="min-w-0 space-y-5">
      <section aria-labelledby="settings-profile" className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-4 sm:px-6"><h2 id="settings-profile" className="font-semibold">Profile</h2></div>
        <div className="p-5 sm:p-6"><ProfileForm /></div>
      </section>
      <section aria-labelledby="settings-password" className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-4 sm:px-6"><h2 id="settings-password" className="font-semibold">Password</h2></div>
        <div className="p-5 sm:p-6"><ChangePasswordForm /></div>
      </section>
    </div>
    <section aria-labelledby="settings-sessions" className="min-w-0 rounded-xl border border-border bg-surface p-5 sm:p-6 lg:sticky lg:top-20">
      <h2 id="settings-sessions" className="mb-4 font-semibold">Sessions</h2>
      <SessionSettings />
    </section>
  </div>
}
