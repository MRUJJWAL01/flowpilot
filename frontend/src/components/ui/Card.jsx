import { cn } from '../../utils/cn.js'

export default function Card({ children, className, ...props }) {
  return <section {...props} className={cn('rounded-xl border border-border bg-surface p-5 sm:p-6', className)}>{children}</section>
}
