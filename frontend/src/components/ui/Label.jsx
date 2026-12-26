export default function Label({ children, ...props }) {
  return <label {...props} className="mb-1.5 block text-sm font-medium text-ink">{children}</label>
}
