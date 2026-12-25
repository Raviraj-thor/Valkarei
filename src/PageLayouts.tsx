import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  DndContext,
  useDraggable,
  useDroppable,
  DragOverlay,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  GripVertical,
  ArrowUp,
  ArrowDown,
  Plus,
  PanelsTopLeft,
  Eye,
  Copy,
  Trash2,
} from 'lucide-react'
import { request } from './api'
import { useData } from './recordData'
import { kinds, label } from './crmFields'
import { native } from './relations'
import type { Definition } from './customTypes'
import {
  placement,
  type FieldInfo,
  type Section,
  type Layout,
  type Placement,
} from './layoutTypes'
import { LayoutGrid } from './LayoutGrid'
import { Modal } from './UI'
type Draft = Pick<Layout, 'name' | 'active' | 'sections'> & {
  isDefault: boolean
}
function draft(l: Layout): Draft {
  return {
    name: l.name,
    active: l.active,
    isDefault: !!l.defaultFor,
    sections: l.sections.map(({ title, columns, fields }) => ({
      title,
      columns,
      fields: fields.map(
        ({ key, label, column, visible, required, readOnly }) => ({
          key,
          label,
          column,
          visible,
          required,
          readOnly,
        }),
      ),
    })),
  }
}
const endpoint = (l: Layout) => 'layouts/' + l.id
export function PageLayouts({ catalog }: { catalog: Definition[] }) {
  const objects = [
    ...kinds.map((id) => ({ id, plural: label(id) })),
    ...catalog,
  ]
  const [version, refresh] = useState(0),
    [key, assign] = useState('leads'),
    [editor, open] = useState<{ key: string; row?: Layout }>(),
    [clone, copy] = useState<Layout>(),
    [busy, wait] = useState(false),
    [message, tell] = useState(''),
    [error, fail] = useState('')
  const list = useData<Layout[]>('layouts', version)
  async function run(task: () => Promise<unknown>, message: string) {
    if (busy) return
    wait(true)
    fail('')
    tell('')
    try {
      await task()
      open(undefined)
      copy(undefined)
      refresh((v) => v + 1)
      tell(message)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const update = (row: Layout, d: Draft) =>
    run(
      () => request(endpoint(row), { ...d, version: row.version }, 'PUT'),
      'Layout updated.',
    )
  const close = () => {
    open(undefined)
    copy(undefined)
    fail('')
  }
  return (
    <section className="pl">
      <div className="pl-head">
        <div>
          <h2>Page Layouts</h2>
          <p>
            Choose how teams view and enter records. Each object can have one
            active default.
          </p>
        </div>
        <div className="pl-tools">
          <select
            aria-label="Object for new layout"
            value={key}
            onChange={(e) => assign(e.target.value)}
          >
            {objects.map((o) => (
              <option key={o.id} value={o.id}>
                {o.plural}
              </option>
            ))}
          </select>
          <button
            className="crm-btn"
            disabled={busy}
            onClick={() => {
              fail('')
              open({ key })
            }}
          >
            <Plus />
            New layout
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      {(list.error || (error && !editor && !clone)) && (
        <p role="alert">{list.error || error}</p>
      )}
      {!list.data ? (
        !list.error && <p>Loading layouts…</p>
      ) : !list.data.length ? (
        <div className="card text-center py-12">
          <PanelsTopLeft className="mx-auto mb-3 text-blue-600" />
          <h3>Built-in layouts are in use</h3>
          <p>Select an object and create a layout to customize its pages.</p>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table>
            <thead>
              <tr>
                {[
                  'Layout',
                  'Object',
                  'Status',
                  'Created',
                  'Modified',
                  'Actions',
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.data.map((l) => (
                <tr key={l.id}>
                  <td>
                    <strong>{l.name}</strong>
                    <small className="block">Version {l.version}</small>
                  </td>
                  <td>
                    {objects.find((o) => o.id === l.objectKey)?.plural ||
                      'Unavailable object'}
                  </td>
                  <td>
                    <span className="badge">
                      {l.defaultFor
                        ? 'Default'
                        : l.active
                          ? 'Active'
                          : 'Inactive'}
                    </span>
                  </td>
                  <td>{new Date(l.createdAt).toLocaleString()}</td>
                  <td>{new Date(l.updatedAt).toLocaleString()}</td>
                  <td>
                    <div className="pl-tools">
                      <button
                        disabled={busy}
                        onClick={() => {
                          fail('')
                          open({ key: l.objectKey, row: l })
                        }}
                      >
                        Edit
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => {
                          fail('')
                          copy(l)
                        }}
                      >
                        <Copy />
                        Clone
                      </button>
                      {l.active && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            update(l, { ...draft(l), isDefault: !l.defaultFor })
                          }
                        >
                          {l.defaultFor ? 'Use built-in' : 'Set default'}
                        </button>
                      )}
                      <button
                        disabled={busy || !!l.defaultFor}
                        title={
                          l.defaultFor
                            ? 'Remove the default assignment first'
                            : ''
                        }
                        onClick={() =>
                          update(l, { ...draft(l), active: !l.active })
                        }
                      >
                        {l.active ? 'Deactivate' : 'Activate'}
                      </button>
                      {!l.active && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (
                              confirm(
                                'Permanently delete ' +
                                  l.name +
                                  '? Records will be preserved.',
                              )
                            )
                              void run(
                                () =>
                                  request(
                                    endpoint(l) + '?version=' + l.version,
                                    undefined,
                                    'DELETE',
                                  ),
                                'Layout deleted.',
                              )
                          }}
                        >
                          <Trash2 />
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {clone && (
        <Modal title="Clone layout" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const name = new FormData(e.currentTarget).get('name')
              void run(
                () =>
                  request(endpoint(clone) + '/clone', {
                    name,
                    version: clone.version,
                  }),
                'Inactive copy created.',
              )
            }}
          >
            <label>
              Layout name
              <input
                required
                maxLength={80}
                name="name"
                defaultValue={clone.name + ' copy'}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="crm-btn mt-4" disabled={busy}>
              Create copy
            </button>
          </form>
        </Modal>
      )}
      {editor && (
        <Editor
          objectKey={editor.key}
          objectName={
            objects.find((o) => o.id === editor.key)?.plural || 'Unavailable'
          }
          row={editor.row}
          busy={busy}
          error={error}
          close={close}
          save={(d) =>
            editor.row
              ? update(editor.row, d)
              : run(
                  () => request('layouts', { ...d, objectKey: editor.key }),
                  'Layout created.',
                )
          }
        />
      )}
    </section>
  )
}
function Handle({ id, text }: { id: string; text: string }) {
  const { setNodeRef, attributes, listeners } = useDraggable({
    id,
    data: { text },
  })
  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className="pl-grip"
      aria-label={'Drag ' + text}
    >
      <GripVertical />
    </button>
  )
}
function Drop({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div ref={setNodeRef} className={isOver ? 'pl-over' : ''}>
      {children}
    </div>
  )
}
function Arrows({
  index,
  count,
  move,
}: {
  index: number
  count: number
  move: (i: number) => void
}) {
  return (
    <>
      <button
        aria-label="Move up"
        disabled={!index}
        onClick={() => move(index - 1)}
      >
        <ArrowUp />
      </button>
      <button
        aria-label="Move down"
        disabled={index === count - 1}
        onClick={() => move(index + 1)}
      >
        <ArrowDown />
      </button>
    </>
  )
}
function Editor({
  objectKey,
  objectName,
  row,
  busy,
  error,
  close,
  save,
}: {
  objectKey: string
  objectName: string
  row?: Layout
  busy: boolean
  error: string
  close: () => void
  save: (d: Draft) => void
}) {
  const info = useData<FieldInfo[]>('layouts/fields/' + objectKey)
  const ref = useRef<HTMLDialogElement>(null)
  const [changes, set] = useState<Draft>(),
    [preview, show] = useState(false),
    [index, select] = useState(0),
    [key, choose] = useState(''),
    [q, search] = useState(''),
    [drag, track] = useState('')
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  useEffect(() => {
    if (!changes) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changes])
  const cancel = () => {
    if (!busy && (!changes || confirm('Discard unsaved layout changes?')))
      close()
  }
  const fields = info.data || []
  const meta = (k: string) => fields.find((f) => f.key === k)
  const d =
    changes ??
    (row
      ? draft(row)
      : {
          name: '',
          active: true,
          isDefault: false,
          sections: [
            {
              title: 'Record information',
              columns: 2,
              fields: fields
                .filter((f) => f.required)
                .map((f, i) => placement(f, (i % 2) + 1)),
            },
          ],
        })
  if (row && !changes)
    for (const f of d.sections.flatMap((s) => s.fields)) {
      if (meta(f.key)?.required && meta(f.key)?.kind !== 'Auto Number')
        Object.assign(f, { required: true, visible: true, readOnly: false })
    }
  const sections = d.sections,
    s = sections[index],
    p = s.fields.find((f) => f.key === key)
  const patch = (v: Partial<Draft>) => set({ ...d, ...v })
  function change(v: Partial<Section>) {
    patch({
      sections: sections.map((a, i) => (i === index ? { ...a, ...v } : a)),
    })
  }
  function prop(v: Partial<Placement>) {
    change({ fields: s.fields.map((f) => (f === p ? { ...f, ...v } : f)) })
  }
  function focus(i: number, k = '') {
    select(i)
    choose(k)
  }
  function moveSection(from: number, to: number) {
    const next = sections.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    patch({ sections: next })
    focus(to)
  }
  function move(k: string, to: number, at?: number) {
    const next = structuredClone(sections)
    const src = next.find((a) => a.fields.some((f) => f.key === k))
    const found = src?.fields.splice(
      src.fields.findIndex((f) => f.key === k),
      1,
    )[0]
    const dest = next[to],
      pos = at ?? dest.fields.length
    const field = found ?? placement(meta(k)!)
    field.column = (pos % dest.columns) + 1
    dest.fields.splice(pos, 0, field)
    if (src === dest)
      dest.fields.forEach((f, i) => (f.column = sections[to].fields[i].column))
    patch({ sections: next })
    focus(to, k)
  }
  function drop({ active, over }: DragEndEvent) {
    track('')
    if (!over) return
    const [type, i, j] = String(over.id).split('/')
    const [kind, k] = String(active.id).split('/')
    if (kind === 'section') moveSection(+k, +i)
    else move(k, +i, type === 'cell' ? +j : undefined)
  }
  const available = fields.filter(
    (f) =>
      !sections.some((a) => a.fields.some((x) => x.key === f.key)) &&
      (f.label + ' ' + f.kind + ' ' + f.key)
        .toLowerCase()
        .includes(q.toLowerCase()),
  )
  const caption = (f: Placement) => f.label || meta(f.key)?.label || f.key
  return (
    <dialog
      ref={ref}
      aria-label="Page layout editor"
      className="pl-editor"
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
    >
      <div className="pl-head">
        <div>
          <small>
            {objectName} / {preview ? 'Preview · sample data' : 'Layout editor'}{' '}
            {changes && ' · Unsaved'}
          </small>
          <input
            disabled={!info.data || busy}
            aria-label="Layout name"
            className="pl-name"
            placeholder="Enter layout name"
            maxLength={80}
            value={d.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </div>
        <div className="pl-tools">
          <label>
            <input
              type="checkbox"
              disabled={!info.data || busy}
              checked={d.active}
              onChange={() => patch({ active: !d.active, isDefault: false })}
            />{' '}
            Active
          </label>
          <label>
            <input
              type="checkbox"
              disabled={!d.active || !info.data || busy}
              checked={d.isDefault}
              onChange={() => patch({ isDefault: !d.isDefault })}
            />{' '}
            Default layout
          </label>
          <button onClick={cancel} disabled={busy}>
            Cancel
          </button>
          <button onClick={() => show(!preview)}>
            <Eye />
            {preview ? 'Back to editor' : 'Preview'}
          </button>
          <button
            className="crm-btn"
            disabled={busy || !info.data || !d.name.trim()}
            onClick={() => save(d)}
          >
            {busy ? 'Saving…' : 'Save layout'}
          </button>
        </div>
      </div>
      {(error || info.error) && <p role="alert">{error || info.error}</p>}
      {!info.data ? (
        !info.error && <p>Loading object fields…</p>
      ) : preview ? (
        <div className="card space-y-5">
          <LayoutGrid
            sections={sections}
            render={(f) => (
              <>
                <strong>
                  {caption(f)}
                  {f.required ? ' *' : ''}
                </strong>{' '}
                {f.readOnly && <small>Read-only</small>}
                <p>
                  {meta(f.key)?.kind === 'Email'
                    ? 'sample@example.org'
                    : 'Sample ' + (meta(f.key)?.kind || 'value')}
                </p>
              </>
            )}
          />
        </div>
      ) : (
        <DndContext
          onDragStart={(e) => track(e.active.data.current?.text)}
          onDragCancel={() => track('')}
          onDragEnd={drop}
        >
          <div className="pl-work">
            <div className="pl-pane">
              <h3>Available fields</h3>
              <input
                placeholder="Search fields"
                type="search"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <small>
                {native(objectKey) ? 'Standard' : 'Custom'} fields ·{' '}
                {available.length}
              </small>
              {!available.length && <p>No available matches.</p>}
              {available.map((f) => (
                <div className="pl-item" key={f.key}>
                  <Handle id={'field/' + f.key} text={f.label} />
                  <button
                    onClick={() => move(f.key, index)}
                    aria-label={'Add ' + f.label}
                  >
                    <span>
                      {f.label}
                      <small>{f.kind}</small>
                    </span>
                    <Plus />
                  </button>
                </div>
              ))}
            </div>
            <div className="pl-canvas">
              <div className="pl-tools justify-between">
                <h3>Layout canvas</h3>
                <button
                  onClick={() => {
                    patch({
                      sections: [
                        ...sections,
                        { title: 'New section', columns: 2, fields: [] },
                      ],
                    })
                    focus(sections.length)
                  }}
                >
                  <Plus />
                  Add section
                </button>
              </div>
              {sections.map((a, i) => (
                <div
                  className={'pl-block ' + (i === index ? 'pl-current' : '')}
                  key={i}
                >
                  <Drop id={'section/' + i}>
                    <div className="pl-strip">
                      <Handle id={'section/' + i} text={a.title} />
                      <button onClick={() => focus(i)}>
                        {a.title || 'Untitled'}
                      </button>
                      <Arrows
                        index={i}
                        count={sections.length}
                        move={(to) => moveSection(i, to)}
                      />
                    </div>
                  </Drop>
                  <div className="layout-grid" data-columns={a.columns}>
                    {a.fields.map((f, j) => (
                      <div data-column={f.column} key={f.key}>
                        <Drop id={'cell/' + i + '/' + j}>
                          <div
                            className={
                              'pl-item ' + (f === p ? 'pl-chosen' : '')
                            }
                          >
                            <Handle id={'field/' + f.key} text={caption(f)} />
                            <button onClick={() => focus(i, f.key)}>
                              <span>
                                {caption(f)}
                                {f.required ? ' *' : ''}
                                <small>
                                  {meta(f.key)?.kind || 'Unavailable'}
                                  {!f.visible
                                    ? ' · Hidden'
                                    : f.readOnly
                                      ? ' · Read-only'
                                      : ''}
                                </small>
                              </span>
                            </button>
                          </div>
                        </Drop>
                      </div>
                    ))}
                  </div>
                  <Drop id={'end/' + i}>
                    <button className="pl-target" onClick={() => focus(i)}>
                      Drop fields here or select from the left
                    </button>
                  </Drop>
                </div>
              ))}
            </div>
            <div className="pl-pane pl-props">
              <h3>{p ? 'Field properties' : 'Section properties'}</h3>
              {p ? (
                <>
                  <small>
                    {meta(key)?.label} · {key}
                  </small>
                  <label>
                    Display label
                    <input
                      maxLength={80}
                      value={p.label}
                      placeholder={meta(key)?.label}
                      onChange={(e) => prop({ label: e.target.value })}
                    />
                  </label>
                  <label>
                    Section
                    <select
                      value={index}
                      onChange={(e) => move(key, +e.target.value)}
                    >
                      {sections.map((a, i) => (
                        <option key={i} value={i}>
                          {a.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Column
                    <select
                      value={p.column}
                      onChange={(e) => prop({ column: +e.target.value })}
                    >
                      <option value={1}>Left</option>
                      {s.columns === 2 && <option value={2}>Right</option>}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={p.required}
                      disabled={meta(key)?.required || p.readOnly || !p.visible}
                      onChange={() => prop({ required: !p.required })}
                    />{' '}
                    Required
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={p.readOnly}
                      disabled={p.required || meta(key)?.kind === 'Auto Number'}
                      onChange={() => prop({ readOnly: !p.readOnly })}
                    />{' '}
                    Read-only
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={p.visible}
                      disabled={p.required}
                      onChange={() => prop({ visible: !p.visible })}
                    />{' '}
                    Visible
                  </label>
                  <div className="pl-tools">
                    <Arrows
                      index={s.fields.indexOf(p)}
                      count={s.fields.length}
                      move={(to) => move(key, index, to)}
                    />
                    <button
                      onClick={() => {
                        change({ fields: s.fields.filter((x) => x !== p) })
                        choose('')
                      }}
                    >
                      Remove field
                    </button>
                  </div>
                  <button onClick={() => choose('')}>Section properties</button>
                </>
              ) : (
                <>
                  <label>
                    Section title
                    <input
                      maxLength={80}
                      value={s.title}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                  </label>
                  <label>
                    Columns
                    <select
                      value={s.columns}
                      onChange={(e) => {
                        const columns = +e.target.value
                        change({
                          columns,
                          fields: s.fields.map((f, i) => ({
                            ...f,
                            column: (i % columns) + 1,
                          })),
                        })
                      }}
                    >
                      <option value={1}>One column</option>
                      <option value={2}>Two columns</option>
                    </select>
                  </label>
                  <button
                    disabled={sections.length === 1}
                    onClick={() => {
                      if (
                        !s.fields.length ||
                        confirm(
                          'Remove section and return its fields to the palette?',
                        )
                      ) {
                        patch({ sections: sections.filter((x) => x !== s) })
                        focus(0)
                      }
                    }}
                  >
                    Remove section
                  </button>
                  <p>
                    Drag the handles to reorder. Click a field to set its label,
                    position and behavior.
                  </p>
                </>
              )}
            </div>
          </div>
          <DragOverlay>
            {drag ? <div className="card">{drag}</div> : null}
          </DragOverlay>
        </DndContext>
      )}
    </dialog>
  )
}
