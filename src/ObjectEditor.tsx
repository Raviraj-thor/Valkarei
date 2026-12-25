import { useState, type FormEvent } from 'react'
import { Modal } from './UI'
import { request } from './api'
import {
  types,
  choice,
  canUnique,
  suggest,
  type Definition,
  type Field,
  type Kind,
} from './customTypes'
import { CustomInput, readValue } from './CustomInput'
function Flag({
  name,
  checked,
  label,
}: {
  name: string
  checked?: boolean
  label: string
}) {
  return (
    <label className="flex gap-2 items-center">
      <input name={name} type="checkbox" defaultChecked={checked} />
      {label}
    </label>
  )
}
export function ObjectEditor({
  object,
  field,
  editingField,
  close,
  saved,
}: {
  object?: Definition
  field?: Field
  editingField: boolean
  close: () => void
  saved: (id: string) => void
}) {
  const current = editingField ? field : object
  const [kind, select] = useState<Kind>(field?.kind || 'Text')
  const [manual, override] = useState(false),
    [key, setKey] = useState(current?.key || '')
  const [options, setOptions] = useState(field?.options.join('\n') || '')
  const values = options
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const wizard = !editingField && !object
  const [next, step] = useState(false)
  const primary = object?.fields.find((f) => f.key === 'name')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (wizard && !next) {
      fail('')
      step(true)
      return
    }
    const data = new FormData(e.currentTarget)
    if (
      current?.enabled &&
      !data.has('enabled') &&
      !confirm(
        'Disable this ' +
          (editingField ? 'field' : 'object') +
          '? Stored records will be preserved.',
      )
    )
      return
    const base = {
      label: data.get('label'),
      description: data.get('description'),
      ...(!current ? { key } : {}),
      enabled: data.has('enabled'),
      searchable: data.has('searchable'),
    }
    const body = editingField
      ? {
          ...base,
          ...(!field ? { kind } : {}),
          help: data.get('help'),
          required: data.has('required'),
          unique: data.has('unique'),
          visible: data.has('visible'),
          options: choice(kind) ? values : [],
          defaultValue:
            kind === 'Auto Number' ? null : readValue(data, 'initial', kind),
        }
      : {
          ...base,
          plural: data.get('plural'),
          nameLabel: data.get('nameLabel'),
          ...(!object ? { nameType: data.get('nameType') } : {}),
          reports: data.has('reports'),
          navigation: data.has('navigation'),
        }
    const url =
      'objects' +
      (object ? '/' + object.id : '') +
      (editingField ? '/fields' + (field ? '/' + field.id : '') : '')
    wait(true)
    fail('')
    try {
      const result = await request<{ id: string }>(
        url,
        body,
        current ? 'PATCH' : 'POST',
      )
      saved(object?.id || result.id)
    } catch (e) {
      fail((e as Error).message)
      wait(false)
      step(false)
    }
  }
  return (
    <Modal
      title={
        (current ? 'Edit ' : 'New ') +
        (editingField ? 'Field' : 'Custom Object')
      }
      close={() => {
        if (!busy) close()
      }}
    >
      <form className="crm-form" onSubmit={submit}>
        {wizard && (
          <p>
            Step{' '}
            {next
              ? '2 of 2 · Record naming and access'
              : '1 of 2 · Object details'}
          </p>
        )}
        <div className={wizard && next ? 'hidden' : 'contents'}>
          <label>
            {editingField ? 'Field' : 'Object'} label *
            <input
              name="label"
              required
              maxLength={80}
              defaultValue={current?.label}
              onChange={(e) => {
                if (!manual && !current) setKey(suggest(e.target.value))
              }}
            />
          </label>
          {!editingField && (
            <label>
              Plural label *
              <input
                name="plural"
                required
                maxLength={80}
                defaultValue={object?.plural}
              />
            </label>
          )}
          <label>
            API name *
            <input
              required
              readOnly={!!current}
              maxLength={48}
              pattern="[a-zA-Z][a-zA-Z0-9_]*"
              value={key}
              onChange={(e) => {
                override(true)
                setKey(e.target.value.toLowerCase())
              }}
            />
          </label>
          <label>
            Description
            <textarea
              name="description"
              maxLength={1000}
              defaultValue={current?.description}
            />
          </label>
        </div>
        {editingField ? (
          <>
            <label>
              Data type *
              <select
                disabled={!!field}
                value={kind}
                onChange={(e) => select(e.target.value as Kind)}
              >
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Help text
              <input name="help" maxLength={500} defaultValue={field?.help} />
            </label>
            {choice(kind) && (
              <label>
                Picklist values * (one per line)
                <textarea
                  required
                  rows={4}
                  value={options}
                  onChange={(e) => setOptions(e.target.value)}
                />
              </label>
            )}
            {kind !== 'Auto Number' && (
              <label>
                Default value
                <CustomInput
                  key={kind}
                  kind={kind}
                  name="initial"
                  options={[...new Set(values)]}
                  initial={field?.defaultValue}
                />
              </label>
            )}
            {kind !== 'Auto Number' && (
              <Flag
                name="required"
                label="Required"
                checked={field?.required}
              />
            )}
            {canUnique(kind) && kind !== 'Auto Number' && (
              <Flag name="unique" label="Unique" checked={field?.unique} />
            )}
            <Flag
              name="visible"
              label="Visible"
              checked={field?.visible ?? true}
            />
          </>
        ) : (
          (!wizard || next) && (
            <>
              <label>
                Record name label *
                <input
                  required
                  name="nameLabel"
                  maxLength={80}
                  defaultValue={primary?.label || 'Name'}
                />
              </label>
              <label>
                Record name type
                <select
                  disabled={!!object}
                  name="nameType"
                  defaultValue={primary?.kind || 'Text'}
                >
                  <option>Text</option>
                  <option>Auto Number</option>
                </select>
              </label>
              <Flag
                name="reports"
                label="Allow reports"
                checked={object?.reports}
              />
              <Flag
                name="navigation"
                label="Show in navigation"
                checked={object?.navigation ?? true}
              />
            </>
          )
        )}
        {(!wizard || next) && (
          <>
            <Flag
              name="searchable"
              label={editingField ? 'Searchable' : 'Allow search'}
              checked={current?.searchable ?? !editingField}
            />
            <Flag
              name="enabled"
              label={editingField ? 'Enable field' : 'Enable object'}
              checked={current?.enabled ?? true}
            />
          </>
        )}
        <footer>
          {error && <p role="alert">{error}</p>}
          <div className="flex justify-end gap-4">
            <button
              type="button"
              onClick={() => (next ? step(false) : close())}
              disabled={busy}
            >
              {next ? 'Back' : 'Cancel'}
            </button>
            <button className="crm-btn" disabled={busy}>
              {busy ? 'Saving…' : wizard && !next ? 'Next' : 'Save'}
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  )
}
