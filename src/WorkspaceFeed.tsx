import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, FolderClock } from 'lucide-react'
import { request } from './api'
import { useData } from './recordData'
import { route } from './relations'
type Hit = {
  id: string
  module: string
  name: string
  label: string
  time?: string
  action?: 'CREATE' | 'UPDATE' | 'LEAD_CONVERSION'
}
type Feed = { records: Hit[]; activity: Hit[] }
const actionText = {
  CREATE: 'Created',
  UPDATE: 'Updated',
  LEAD_CONVERSION: 'Converted',
}
export function useVisit(module: string, recordId?: string) {
  useEffect(() => {
    if (recordId)
      request('workspace/views', { module, recordId }).catch(() =>
        console.warn('Recent record could not be saved.'),
      )
  }, [module, recordId])
}
function Rows({
  items,
  close,
  empty,
}: {
  items: Hit[]
  close?: () => void
  empty: string
}) {
  return items.length ? (
    <div className="divide-y divide-slate-100">
      {items.map((item, i) => (
        <Link
          className="block py-3 hover:text-blue-700"
          key={item.id + i}
          to={route(item.module) + '?id=' + item.id}
          onClick={close}
        >
          <span className="block font-medium break-words">{item.name}</span>
          <small>
            {item.action && actionText[item.action] + ' · '}
            {item.label}
            {item.time && ' · ' + new Date(item.time).toLocaleString()}
          </small>
        </Link>
      ))}
    </div>
  ) : (
    <p className="mt-4">{empty}</p>
  )
}
export function WorkspaceFeed({
  version = 0,
  close,
}: {
  version?: number
  close?: () => void
}) {
  const { data, error } = useData<Feed>('workspace/recent', version)
  if (error) return <p role="alert">{error}</p>
  if (!data) return <p role="status">Loading recent records…</p>
  const activity = (
    <Rows
      items={data.activity}
      close={close}
      empty="Record changes will appear here."
    />
  )
  if (close)
    return (
      <>
        <h3>Recent Activity</h3>
        {activity}
      </>
    )
  return (
    <>
      <section className="card">
        <h3 className="flex gap-2 items-center">
          <FolderClock />
          Recent Records
        </h3>
        <Rows items={data.records} empty="Open a record to see it here." />
      </section>
      <section className="card">
        <h3 className="flex gap-2 items-center">
          <Activity />
          Recent Activity
        </h3>
        {activity}
      </section>
    </>
  )
}
export function SearchResults({
  query,
  close,
}: {
  query: string
  close: () => void
}) {
  const [q, set] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => set(query.trim()), 200)
    return () => clearTimeout(timer)
  }, [query])
  const { data, error } = useData<Hit[]>(
    q ? 'workspace/search?q=' + encodeURIComponent(q) : '',
  )
  if (!query.trim()) return null
  return (
    <section className="mt-4">
      <h3>Records</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : data && q === query.trim() ? (
        <Rows items={data} close={close} empty="No matching records." />
      ) : (
        <p>Searching…</p>
      )}
    </section>
  )
}
