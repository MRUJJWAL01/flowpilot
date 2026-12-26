import { cn } from '../../utils/cn.js'

export default function Card({ children, className, ...props }) {
  return <section {...props} className={cn('rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8', className)}>{children}</section>
}
