import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useData } from './recordData'
import { Modal } from './UI'
import { request } from './api'
import { suggest, type Definition } from './customTypes'
import type { Relation } from './relations'
const headings = [
  'Relationship type',
  'Target object',
  'Label and API name',
  'Required behavior',
  'Sharing and deletion',
  'Review configuration',
  'Save relationship',
]
function Wizard({
  obj,
  all,
  initial,
  close,
  saved,
}: {
  obj: Definition
  all: Definition[]
  initial?: Relation
  close: () => void
  saved: () => void
}) {
  const [step, move] = useState(initial ? 2 : 0),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [kind, type] = useState<Relation['kind']>(initial?.kind || 'LOOKUP')
  const [target, pick] = useState(initial?.target || ''),
    [label, rename] = useState(initial?.label || ''),
    [key, api] = useState(initial?.key || ''),
    [manual, custom] = useState(false)
  const [multiple, share] = useState(initial?.multiple ?? true),
    [required, requireParent] = useState(initial?.required ?? false),
    [policy, rule] = useState(initial?.policy || 'RESTRICT')
  const parent = all.find((o) => o.id === target)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (step < 6) {
      move(step + 1)
      return
    }
    if (
      initial &&
      (initial.policy !== policy ||
        initial.required !== required ||
        initial.multiple !== multiple) &&
      !confirm(
        'Change the rules for linked records? Existing values will be checked.',
      )
    )
      return
    wait(true)
    try {
      await request(
        'relationships/' + obj.id + (initial ? '/' + initial.id : ''),
        {
          label,
          multiple,
          required,
          policy,
          ...(initial ? {} : { key, target, kind, enabled: true }),
        },
        initial ? 'PATCH' : 'POST',
      )
      saved()
    } catch (e) {
      fail((e as Error).message)
      wait(false)
    }
  }
  return (
    <Modal
      close={() => {
        if (!busy) close()
      }}
      title={initial ? 'Edit relationship' : 'New relationship'}
    >
      <form className="crm-form" onSubmit={submit}>
        <div className="col-span-full space-y-4">
          <small>Step {step + 1} of 7</small>
          <h3>{headings[step]}</h3>
          {step === 0 && (
            <>
              <label>
                Relationship type
                <select
                  value={kind}
                  onChange={(e) => {
                    const master = e.target.value === 'MASTER_DETAIL'
                    type(master ? 'MASTER_DETAIL' : 'LOOKUP')
                    requireParent(master)
                    rule('RESTRICT')
                  }}
                >
                  <option value="LOOKUP">Lookup</option>
                  <option value="MASTER_DETAIL">Master-Detail</option>
                </select>
              </label>
              <p>
                {kind === 'LOOKUP'
                  ? 'Reference a target without changing ownership.'
                  : 'Every child needs a parent. Deletion is restricted. Child ownership stays independent.'}
              </p>
            </>
          )}
          {step === 1 && (
            <label>
              Target object *
              <select
                required
                value={target}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">Choose an object</option>
                {all
                  .filter((o) => o.enabled && o.id !== obj.id)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.plural}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {step === 2 && (
            <>
              <label>
                Relationship label *
                <input
                  required
                  maxLength={80}
                  value={label}
                  onChange={(e) => {
                    rename(e.target.value)
                    if (!initial && !manual) api(suggest(e.target.value))
                  }}
                />
              </label>
              <label>
                API name *
                <input
                  required
                  readOnly={!!initial}
                  maxLength={48}
                  pattern="[a-zA-Z][a-zA-Z0-9_]*"
                  value={key}
                  onChange={(e) => {
                    custom(true)
                    api(e.target.value.toLowerCase())
                  }}
                />
              </label>
            </>
          )}
          {step === 3 && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={required}
                  disabled={kind === 'MASTER_DETAIL'}
                  onChange={(e) => {
                    requireParent(e.target.checked)
                    if (e.target.checked) rule('RESTRICT')
                  }}
                />
                Required parent
              </label>
              <p>
                All existing records must have a parent before this can be
                required.
              </p>
            </>
          )}
          {step === 4 && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={multiple}
                  onChange={(e) => share(e.target.checked)}
                />
                Allow multiple records to reference the same target
              </label>
              <label>
                When the target is deleted
                <select
                  value={policy}
                  onChange={(e) => rule(e.target.value as Relation['policy'])}
                >
                  <option value="RESTRICT">Restrict deletion</option>
                  {!required && (
                    <option value="SET_NULL">
                      Clear the optional link (Set Null)
                    </option>
                  )}
                </select>
              </label>
              <p>No child records will be deleted.</p>
            </>
          )}
          {step >= 5 && (
            <>
              <p>
                {obj.plural} → {parent?.plural}
              </p>
              <strong>
                {label} · {key}
              </strong>
              <p>
                {kind === 'LOOKUP' ? 'Lookup' : 'Master-Detail'} ·{' '}
                {required ? 'Required' : 'Optional'} ·{' '}
                {multiple ? 'Many to one' : 'One to one'} ·{' '}
                {policy === 'RESTRICT' ? 'Restrict deletion' : 'Set Null'}
              </p>
              {step === 6 && <p>Save these settings for {obj.plural}?</p>}
            </>
          )}
        </div>
        <footer>
          {error && <p role="alert">{error}</p>}
          <div className="flex gap-5 justify-end">
            <button
              disabled={busy}
              type="button"
              onClick={() => {
                fail('')
                if (step === (initial ? 2 : 0)) close()
                else move(step - 1)
              }}
            >
              {step === (initial ? 2 : 0) ? 'Cancel' : 'Back'}
            </button>
            <button className="crm-btn" disabled={busy}>
              {step === 6 ? 'Save relationship' : 'Next'}
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  )
}
export function Relationships({
  obj,
  all,
  refresh,
}: {
  obj: Definition
  all: Definition[]
  refresh: () => void
}) {
  const { data, error } = useData<Relation[]>('relationships/' + obj.id)
  const [wizard, open] = useState<Relation | null | undefined>(),
    [failure, fail] = useState('')
  async function toggle(r: Relation) {
    if (
      !confirm(
        (r.enabled ? 'Disable' : 'Enable') +
          ' ' +
          r.label +
          '? Stored links and deletion protections remain.' +
          (!r.enabled || r.kind !== 'MASTER_DETAIL'
            ? ''
            : ' New child creation will pause until re-enabled.'),
      )
    )
      return
    try {
      await request(
        'relationships/' + obj.id + '/' + r.id,
        { enabled: !r.enabled },
        'PATCH',
      )
      refresh()
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <section className="mb-6">
      <div className="bar mb-3">
        <h3>Relationships ({data?.length ?? '…'})</h3>
        {!obj.standard && (
          <button className="crm-btn" onClick={() => open(null)}>
            <Plus />
            New relationship
          </button>
        )}
      </div>
      {(error || failure) && <p role="alert">{error || failure}</p>}
      {data && (
        <div className="card !p-0 overflow-auto">
          {!data.length ? (
            <p className="p-5">No outgoing relationships.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  {[
                    'Label',
                    'API name',
                    'Target',
                    'Type',
                    'Rules',
                    'Links',
                    'Actions',
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id}>
                    <td>{r.label}</td>
                    <td>{r.key}</td>
                    <td>
                      <Link
                        className="text-blue-700"
                        to={'?object=' + r.target}
                      >
                        {r.targetLabel}
                      </Link>
                    </td>
                    <td>
                      <span className="badge">
                        {r.kind === 'LOOKUP' ? 'Lookup' : 'Master-Detail'}
                      </span>
                    </td>
                    <td>
                      {r.enabled ? 'Enabled' : 'Disabled'} ·{' '}
                      {r.required ? 'Required' : 'Optional'} ·{' '}
                      {r.multiple ? 'Many to one' : 'One to one'} ·{' '}
                      {r.policy === 'RESTRICT' ? 'Restrict' : 'Set Null'}
                    </td>
                    <td>{r.count}</td>
                    <td>
                      {r.builtin ? (
                        'Protected'
                      ) : (
                        <div className="flex gap-4 text-blue-700">
                          <button onClick={() => open(r)}>Edit</button>
                          <button onClick={() => toggle(r)}>
                            {r.enabled ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {wizard !== undefined && (
        <Wizard
          obj={obj}
          all={all}
          initial={wizard || undefined}
          close={() => open(undefined)}
          saved={refresh}
        />
      )}
    </section>
  )
}
