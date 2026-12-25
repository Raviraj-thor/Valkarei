import { arranged, type Applied } from './LayoutGrid'
import { useLocation } from 'react-router-dom'
import { useState, type FormEvent } from 'react'
import {
  fields,
  label,
  mandatory,
  numeric,
  optionsFor,
  singular,
  currency,
  type Module,
} from './crmFields'
import {
  display,
  useData,
  type Page,
  type Item,
  type Person,
} from './recordData'
import { request } from './api'
import { Modal } from './UI'
function Lookup({
  caption,
  required,
  field,
  initial,
  placeholder,
}: {
  caption?: string
  required?: boolean
  field: string
  initial?: Item
  placeholder: string
}) {
  const [query, search] = useState('')
  const prefill = useLocation().state
  const [selected, choose] = useState(
    initial || (prefill?.relation === field ? prefill.parent : undefined),
  )
  const [page, move] = useState(1)
  const kind = field === 'accountId' ? 'accounts' : 'contacts'
  const { data, error } = useData<Page>(
    kind + '?pageSize=25&page=' + page + '&q=' + encodeURIComponent(query),
  )
  return (
    <div className="lookup">
      <label>
        {caption || label(field)}
        {required ? ' *' : ''}
        <input
          value={query}
          onChange={(e) => {
            move(1)
            search(e.target.value)
          }}
          placeholder={'Search ' + kind}
        />
      </label>
      <select
        required={required}
        aria-label={'Select ' + (caption || label(field))}
        name={field}
        value={selected?.id || ''}
        onChange={(e) =>
          choose(data?.items.find((r) => r.id === e.target.value))
        }
      >
        <option value="">{placeholder}</option>
        {selected && !data?.items.some((r) => r.id === selected.id) && (
          <option value={selected.id}>{display(selected)}</option>
        )}
        {data?.items.map((r) => (
          <option key={r.id} value={r.id}>
            {display(r)}{' '}
            {r.account
              ? ' · ' + display(r.account)
              : r.email
                ? ' · ' + r.email
                : ''}
          </option>
        ))}
      </select>
      <small>
        {error ||
          (!data
            ? 'Loading…'
            : data.total > 25
              ? 'Search to narrow the first 25 results.'
              : data.total === 0
                ? 'No matches.'
                : '')}
      </small>
      {data && data.total > 25 && (
        <div className="flex justify-between">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => move(page - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page * 25 >= data.total}
            onClick={() => move(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}
type Props = {
  sections: Applied
  m: Module
  row?: Item
  owners: Person[]
  action: string
  close: () => void
  done: (id: string, message: string) => void
}
export function RecordForm({
  sections,
  m,
  row,
  owners,
  action,
  close,
  done,
}: Props) {
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [deal, add] = useState(false)
  const [amount, setAmount] = useState(Number(row?.amount || 0)),
    [prob, setProb] = useState(Number(row?.probability || 0))
  const prefill = useLocation().state
  const converting = action === 'Convert',
    deleting = action === 'Delete'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const values = Object.fromEntries(new FormData(e.currentTarget))
    const payload: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(values)) {
      if (v === '') {
        if (row && !converting && k !== 'ownerId') payload[k] = null
        continue
      }
      payload[k] = numeric.includes(k) ? Number(v) : v
    }
    // Preserve a related-list parent when the layout omits its picker.
    if (
      !row &&
      ['accountId', 'primaryContactId'].includes(prefill?.relation) &&
      fields[m].includes(prefill.relation) &&
      !Object.hasOwn(values, prefill.relation)
    )
      payload[prefill.relation] = prefill.parent.id
    if (converting && deal)
      payload.opportunity = { name: values.dealName, amount, probability: prob }
    delete payload.dealName
    wait(true)
    fail('')
    try {
      const path =
        m + (row ? '/' + row.id : '') + (converting ? '/convert' : '')
      const saved = await request<Item>(
        path,
        deleting ? undefined : payload,
        deleting ? 'DELETE' : converting || !row ? 'POST' : 'PUT',
      )
      done(
        deleting ? '' : saved.id,
        singular[m] +
          (deleting
            ? ' deleted.'
            : converting
              ? ' converted. Open the linked records below.'
              : ' saved.'),
      )
    } catch (e) {
      fail((e as Error).message)
      wait(false)
    }
  }
  const financial = (k: string, caption?: string) => (
    <label key={k}>
      {caption || label(k)} *
      <input
        type="number"
        required
        min="0"
        max={k === 'amount' ? 99999999999999.99 : 100}
        step={k === 'amount' ? '0.01' : '1'}
        name={converting ? undefined : k}
        defaultValue={k === 'amount' ? amount : prob}
        onChange={(e) =>
          (k === 'amount' ? setAmount : setProb)(Number(e.target.value))
        }
      />
    </label>
  )
  return (
    <Modal
      title={action + ' ' + singular[m]}
      close={() => {
        if (!busy) close()
      }}
    >
      <form onSubmit={submit} className="crm-form">
        {deleting ? (
          <p>
            Delete <strong>{row && display(row)}</strong>? This cannot be
            undone. Protected links block deletion. Optional Set Null links will
            be cleared.
          </p>
        ) : converting ? (
          <>
            <p>
              Use the lead’s company and name to create new records, or select
              existing ones.
            </p>
            <Lookup
              field="accountId"
              placeholder={'Create account · ' + row?.company}
            />
            <Lookup
              field="contactId"
              placeholder={'Create contact · ' + display(row!)}
            />
            <label className="flex gap-2 items-center">
              <input
                type="checkbox"
                checked={deal}
                onChange={(e) => add(e.target.checked)}
              />
              Create opportunity
            </label>
            {deal && (
              <>
                <label>
                  Opportunity name *
                  <input
                    name="dealName"
                    required
                    maxLength={200}
                    defaultValue={row?.company + ' expansion'}
                  />
                </label>
                {financial('amount')}
                {financial('probability')}
              </>
            )}
          </>
        ) : (
          <>
            {arranged(sections, fields[m], (k, f) => {
              const caption = f?.label || label(k)
              const control = () => {
                const value = String(row?.[k] ?? '')
                if (k === 'accountId' || k === 'primaryContactId')
                  return (
                    <Lookup
                      key={k}
                      field={k}
                      caption={caption}
                      required={f?.required}
                      initial={
                        k === 'accountId' ? row?.account : row?.primaryContact
                      }
                      placeholder="No association"
                    />
                  )
                if (k === 'amount' || k === 'probability')
                  return financial(k, caption)
                const choices = optionsFor(m, k),
                  required = mandatory.includes(k) || !!f?.required
                return (
                  <label
                    key={k}
                    className={k === 'description' ? 'col-span-full' : ''}
                  >
                    {caption}
                    {required ? ' *' : ''}
                    {choices ? (
                      <select
                        name={k}
                        required={required}
                        defaultValue={value || (required ? choices[0] : '')}
                      >
                        {!required && <option value="">None</option>}
                        {choices
                          .filter((c) => c !== 'Converted')
                          .map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                      </select>
                    ) : k === 'description' ? (
                      <textarea
                        required={required}
                        name={k}
                        rows={3}
                        maxLength={3000}
                        defaultValue={value}
                      />
                    ) : (
                      <input
                        name={k}
                        required={required}
                        defaultValue={
                          k === 'closeDate' ? value.slice(0, 10) : value
                        }
                        type={
                          k === 'closeDate'
                            ? 'date'
                            : k === 'email'
                              ? 'email'
                              : k === 'website'
                                ? 'url'
                                : numeric.includes(k)
                                  ? 'number'
                                  : 'text'
                        }
                        maxLength={200}
                        min="0"
                        step={k === 'annualRevenue' ? '0.01' : '1'}
                      />
                    )}
                  </label>
                )
              }
              return f?.readOnly ? (
                <fieldset disabled>
                  <small>Read-only</small>
                  {control()}
                </fieldset>
              ) : (
                control()
              )
            })}
            {owners.length > 0 && (
              <label>
                Owner
                <select name="ownerId" defaultValue="">
                  <option value="">
                    {row ? row.owner.name : 'Assign to me'}
                  </option>
                  {owners
                    .filter((o) => o.isActive)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </>
        )}
        {(deal || (m === 'opportunities' && !deleting)) && (
          <p className="self-end">
            Expected revenue <strong>{currency((amount * prob) / 100)}</strong>
          </p>
        )}
        <footer>
          {error && <p role="alert">{error}</p>}
          <div className="flex justify-end items-center gap-5">
            <button type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button
              disabled={busy}
              className={deleting ? 'crm-btn danger' : 'crm-btn'}
            >
              {busy
                ? 'Saving…'
                : deleting
                  ? 'Confirm delete'
                  : converting
                    ? 'Convert lead'
                    : 'Save'}
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  )
}
