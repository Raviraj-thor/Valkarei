import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, X, type LucideIcon } from 'lucide-react'
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="flex items-center justify-between mb-5">
        <h3>{title}</h3>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Breadcrumb({ name }: { name: string }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex gap-2 items-center text-xs mb-5"
    >
      <Link to="/home">Workspace</Link>
      <ChevronRight />
      {name}
    </nav>
  )
}
export function Empty({
  name,
  Icon,
  children,
}: {
  name: string
  Icon: LucideIcon
  children: ReactNode
}) {
  return (
    <section className="card">
      <div className="flex justify-between items-center">
        <h3>{name}</h3>
        <small>Planned</small>
      </div>
      <div className="empty">
        <Icon />
        {children}
      </div>
    </section>
  )
}
export function Toast({ dismiss }: { dismiss: () => void }) {
  useEffect(() => {
    const id = setTimeout(dismiss, 2500)
    return () => clearTimeout(id)
  }, [dismiss])
  return (
    <div
      role="status"
      className="fixed bottom-5 right-5 rounded-lg bg-slate-900 text-white p-4"
    >
      Signed in successfully
    </div>
  )
}
