import { useState } from 'react'
import { Link } from 'react-router-dom'
import { WorkspaceFeed } from './WorkspaceFeed'
import { modules } from './modules'

import { Demo } from './Records'
import { useData } from './recordData'
import { choices, kinds, singular, currency, type Module } from './crmFields'
type Stats = Record<Module, number> & {
  open: string
  won: string
  status: Record<string, number>
  stage: Record<string, number>
}
export function Home({
  name,
  canWrite,
  admin,
}: {
  name: string
  canWrite: boolean
  admin: boolean
}) {
  const [version, reload] = useState(0)
  const { data, error } = useData<Stats>('dashboard', version)
  return (
    <>
      <section className="welcome">
        <h2>Welcome, {name}</h2>
        <p>Here’s your workspace overview.</p>
      </section>
      {error ? (
        <p role="alert">
          {error} <button onClick={() => reload(version + 1)}>Retry</button>
        </p>
      ) : !data ? (
        <p role="status">Loading overview…</p>
      ) : (
        <>
          {!kinds.some((m) => data[m]) && (
            <section className="card mt-5">
              <h3>Your workspace is ready</h3>
              <p>
                {canWrite
                  ? 'Open a module to add your first record.'
                  : 'Your team’s records will appear here.'}
              </p>
              {admin && <Demo refresh={() => reload(version + 1)} />}
            </section>
          )}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 my-5">
            {kinds.map((m, i) => {
              const { Icon, name, path } = modules[i + 1]
              return (
                <Link className="card metric" key={m} to={path}>
                  <Icon />
                  {name}
                  <strong>{data[m]}</strong>
                </Link>
              )
            })}
          </div>
          <div className="grid md:grid-cols-2 gap-4 mb-5">
            {(['status', 'stage'] as const).map((key) => {
              const leads = key === 'status',
                m = leads ? 'leads' : 'opportunities'
              return (
                <section className="card" key={key}>
                  <small>
                    {leads ? 'Open opportunity value' : 'Closed won value'}
                  </small>
                  <h2>{currency(leads ? data.open : data.won)}</h2>
                  <h3 className="mt-6 mb-3">
                    {leads ? 'Leads by status' : 'Opportunities by stage'}
                  </h3>
                  {choices[key].map((v) => (
                    <Link
                      className="flex items-center gap-3 py-2 text-sm"
                      key={v}
                      to={'/' + m + '?' + key + '=' + encodeURIComponent(v)}
                    >
                      <span className="w-32">{v}</span>
                      <span className="grow bg-slate-100 rounded-full overflow-hidden h-2">
                        <span
                          className={
                            'block h-full ' +
                            (leads ? 'bg-blue-500' : 'bg-violet-500')
                          }
                          style={{
                            width:
                              (100 * (data[key][v] || 0)) / (data[m] || 1) +
                              '%',
                          }}
                        />
                      </span>
                      {data[key][v] || 0}
                    </Link>
                  ))}
                </section>
              )
            })}
          </div>
        </>
      )}
      <div
        className={
          canWrite ? 'grid lg:grid-cols-3 gap-4' : 'grid lg:grid-cols-2 gap-4'
        }
      >
        <WorkspaceFeed version={version} />
        {canWrite && (
          <section className="card">
            <h3>Quick Actions</h3>
            {kinds.map((m) => (
              <Link
                key={m}
                className="block mt-4 font-medium text-blue-700"
                to={'/' + m + '?new=1'}
              >
                New {singular[m]}
              </Link>
            ))}
          </section>
        )}
      </div>
    </>
  )
}
