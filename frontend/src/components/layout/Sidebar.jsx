import BrandLogo from '../common/BrandLogo.jsx'
import Navigation from './Navigation.jsx'

export default function Sidebar() {
  return <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-border bg-surface lg:flex">
    <div className="flex h-16 items-center border-b border-border px-6"><BrandLogo to="/dashboard" /></div>
    <div className="p-4"><Navigation /></div>
  </aside>
}
