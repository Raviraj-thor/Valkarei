import { arranged, type Applied } from './LayoutGrid'
import { currency, fields, label, type Module } from './crmFields'
import { display, type Item } from './recordData'
import type { CustomRow, Definition, Field } from './customTypes'
import { route } from './relations'
import { Link } from 'react-router-dom'
export function related(m: Module, r?: Item) {
  return r ? (
    <Link
      className="text-blue-700 hover:underline"
      to={'/' + m + '?id=' + r.id}
    >
      {display(r)}
    </Link>
  ) : (
    '—'
  )
}
export function value(r: Item, k: string) {
  if (k === 'owner') return r.owner.name
  if (k === 'accountId') return related('accounts', r.account)
  if (k === 'primaryContactId') return related('contacts', r.primaryContact)
  if (r[k] == null) return '—'
  if (['annualRevenue', 'amount', 'expectedRevenue'].includes(k))
    return currency(r[k])
  if (k === 'probability') return r[k] + '%'
  if (k === 'closeDate') return String(r[k]).slice(0, 10)
  if (k.endsWith('At')) return new Date(String(r[k])).toLocaleString()
  if (['status', 'stage', 'rating'].includes(k))
    return (
      <span className="badge" data-state={r[k]}>
        {String(r[k])}
      </span>
    )
  return String(r[k])
}
export function customDisplay(row: CustomRow, f: Field) {
  const value = row.values[f.key]
  if (value == null) return '—'
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (f.kind === 'Currency') return currency(value)
  if (f.kind === 'Percent') return value + '%'
  if (f.kind === 'DateTime') return new Date(String(value)).toLocaleString()
  return String(value)
}

export function StandardFields({
  m,
  row: r,
  sections,
}: {
  m: Module
  row: Item
  sections: Applied
}) {
  return (
    <dl className="card grid sm:grid-cols-2 gap-5">
      {sections &&
        arranged(sections, [], (k, f) => (
          <>
            <dt>
              {f?.label || label(k)} {f?.readOnly && <small>Read-only</small>}
            </dt>
            <dd>{value(r, k)}</dd>
          </>
        ))}
      {[
        ...(sections ? [] : fields[m]),
        ...(m === 'opportunities' ? ['expectedRevenue'] : []),
        'owner',
        'createdAt',
        'updatedAt',
      ].map((k) => (
        <div key={k} className={k === 'description' ? 'col-span-full' : ''}>
          <dt>{label(k)}</dt>
          <dd>{value(r, k)}</dd>
        </div>
      ))}
    </dl>
  )
}
export function CustomFields({
  obj,
  row,
  sections,
}: {
  obj: Definition
  row: CustomRow
  sections: Applied
}) {
  const fields = [...obj.fields].sort(
    (a, b) => Number(b.key === 'name') - Number(a.key === 'name'),
  )
  const layoutKeys = [
    ...fields.map((f) => f.key),
    ...obj.relationships.map((r) => 'link:' + r.key),
  ]
  return (
    <dl className="card mt-5 grid gap-6 sm:grid-cols-2">
      {arranged(sections, layoutKeys, (key, p) => {
        const f = fields.find((x) => x.key === key)
        const r = obj.relationships.find((x) => 'link:' + x.key === key)
        if (!r && !f) return null
        const ref = r && row.links[r.key]
        return (
          <div key={key}>
            <dt>
              {p?.label || f?.label || r?.label}
              {r &&
                !p?.label &&
                (r.kind === 'LOOKUP' ? ' · Lookup' : ' · Master-Detail')}{' '}
              {p?.readOnly && <small>Read-only</small>}
            </dt>
            <dd>
              {f ? (
                customDisplay(row, f)
              ) : r && ref ? (
                <Link
                  className="text-blue-700"
                  to={route(r.target) + '?id=' + ref.id}
                >
                  {ref.name}
                </Link>
              ) : (
                '—'
              )}
            </dd>
          </div>
        )
      })}{' '}
      <div>
        <dt>Owner</dt>
        <dd>{row.owner.name}</dd>
      </div>
      <div>
        <dt>Created</dt>
        <dd>{new Date(row.createdAt).toLocaleString()}</dd>
      </div>
      <div>
        <dt>Last modified</dt>
        <dd>{new Date(row.updatedAt).toLocaleString()}</dd>
      </div>
    </dl>
  )
}
