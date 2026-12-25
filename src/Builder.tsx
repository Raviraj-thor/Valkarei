import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  DndContext,
  DragOverlay,
  useDraggable,
  useDroppable,
  pointerWithin,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  GripVertical,
  Plus,
  Monitor,
  Tablet,
  Smartphone,
  Undo2,
  Redo2,
  Layers,
  ArrowUp,
  ArrowDown,
  Eye,
} from 'lucide-react'
import { PageRenderer, columns } from './PageRenderer'
import {
  containers,
  recordTypes,
  dataTypes,
  charts,
  chartTypes,
  collectionTypes,
  tableTypes,
  group,
  descendants,
  makeBlock,
  supports,
  type Blueprint,
  type Block,
  type Saved,
  type Source,
  type BlockType,
} from './builderModel'
import { useData } from './recordData'
import { request } from './api'
import './builder.css'
const kinds = ['APP', 'HOME', 'LIST', 'RECORD'] as const
const sizes = { Desktop: Monitor, Tablet, Mobile: Smartphone }
const blank: Blueprint = {
  name: '',
  target: '',
  kind: 'APP',
  audience: 'All',
  blocks: [],
}
const status = (r: Saved) =>
  r.slot ? 'Active' : r.releases.length ? 'Inactive' : 'Draft'
type Session = { initial: Blueprint; row?: Saved; preview?: boolean }
export function Builder() {
  const [v, bump] = useState(0),
    [session, open] = useState<Session>(),
    [q, search] = useState(''),
    [kind, filter] = useState(''),
    [state, restrict] = useState(''),
    [error, fail] = useState(''),
    [message, tell] = useState(''),
    [busy, wait] = useState(false)
  const list = useData<Saved[]>('builder', v),
    sources = useData<Source[]>('builder/sources', v)
  const name = (id: string) =>
    sources.data?.find((o) => o.id === id)?.name || id
  async function run(
    path: string,
    body: object | undefined,
    msg: string,
    method = 'POST',
  ) {
    if (busy) return
    wait(true)
    fail('')
    tell('')
    try {
      await request(path, body, method)
      tell(msg)
      open(undefined)
      bump((x) => x + 1)
      window.dispatchEvent(new Event('catalogchanged'))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const rows = list.data?.filter(
    (r) =>
      (!state || status(r) === state) &&
      (!kind || kind === r.draft.kind) &&
      (r.draft.name + ' ' + name(r.draft.target))
        .toLowerCase()
        .includes(q.toLowerCase()),
  )
  function start(s?: Session) {
    fail('')
    tell('')
    open(s)
  }
  return (
    <div className="ab">
      <div className="ab-row mb-5">
        <div>
          <h2>Lightning App Builder</h2>
          <p>Design workspaces and publish pages for your team.</p>
        </div>
        <button
          className="crm-btn"
          disabled={!sources.data || busy}
          onClick={() => start({ initial: blank })}
        >
          <Plus />
          Create New Page
        </button>
      </div>
      <div className="ab-tools mb-4">
        <input
          type="search"
          placeholder="Search pages"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Page type filter"
          value={kind}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All page types</option>
          {kinds.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          aria-label="Status filter"
          value={state}
          onChange={(e) => restrict(e.target.value)}
        >
          <option value="">All statuses</option>
          {['Active', 'Draft', 'Inactive'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {message && <p role="status">{message}</p>}
      {(list.error || sources.error || (!session && error)) && (
        <p role="alert">{list.error || sources.error || error}</p>
      )}
      {!rows ? (
        !list.error && <p>Loading pages…</p>
      ) : !rows.length ? (
        <div className="card text-center py-12">
          <Layers className="mx-auto mb-4 text-blue-600" />
          <h3>
            {list.data?.length ? 'No matching pages' : 'Create your first page'}
          </h3>
          <p>
            Choose Home, App, List or Record and add components from the
            palette.
          </p>
        </div>
      ) : (
        <div className="card overflow-auto">
          <table>
            <thead>
              <tr>
                {[
                  'Page',
                  'Type',
                  'Object / audience',
                  'Status',
                  'Last modified',
                  'Actions',
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const { draft, version } = row,
                  path = 'builder/' + row.id
                const toggle = row.slot ? 'deactivate' : 'activate'
                return (
                  <tr key={row.id}>
                    <td>
                      <strong>{draft.name}</strong>
                      <small>
                        v{version}
                        {row.slot && row.liveVersion !== version
                          ? ' · Draft changes'
                          : ''}
                      </small>
                    </td>
                    <td>{draft.kind}</td>
                    <td>{name(draft.target) || draft.audience}</td>
                    <td>
                      <span className="badge">{status(row)}</span>
                    </td>
                    <td>
                      {new Date(row.updatedAt).toLocaleString()}
                      <small>{row.modifier.name}</small>
                    </td>
                    <td>
                      <fieldset
                        disabled={busy || !sources.data}
                        className="ab-tools min-w-60"
                      >
                        <button onClick={() => start({ initial: draft, row })}>
                          Edit Page
                        </button>
                        <button
                          onClick={() =>
                            request<Blueprint>('builder/preview', draft)
                              .then((initial) =>
                                start({ initial, row, preview: true }),
                              )
                              .catch((e) => fail(e.message))
                          }
                        >
                          Preview Page
                        </button>
                        <button
                          onClick={() => {
                            const name = prompt(
                              'Name the cloned draft',
                              draft.name + ' copy',
                            )
                            if (name)
                              void run(
                                path + '/clone',
                                { version, name },
                                'Page cloned.',
                              )
                          }}
                        >
                          Clone Page
                        </button>
                        <button
                          onClick={() => {
                            if (
                              confirm(
                                row.slot
                                  ? 'Deactivate this page?'
                                  : 'Publish this draft and replace any current assignment?',
                              )
                            )
                              void run(
                                path + '/' + toggle,
                                { version },
                                row.slot
                                  ? 'Page deactivated.'
                                  : 'Page activated.',
                              )
                          }}
                        >
                          {row.slot ? 'Deactivate' : 'Activate'}
                        </button>
                        {!row.slot && (
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  'Permanently delete this page and its published versions?',
                                )
                              )
                                void run(
                                  path + '?version=' + version,
                                  undefined,
                                  'Page deleted.',
                                  'DELETE',
                                )
                            }}
                          >
                            Delete Page
                          </button>
                        )}
                        {!!row.releases.length && (
                          <select
                            aria-label="Restore published version"
                            value=""
                            onChange={(e) => {
                              const release = Number(e.target.value)
                              if (
                                release &&
                                confirm(
                                  'Replace the draft with this published version?',
                                )
                              )
                                void run(
                                  path + '/restore',
                                  { version, release },
                                  'Version restored to draft.',
                                )
                            }}
                          >
                            <option value="">Restore version…</option>
                            {row.releases.map((r) => (
                              <option key={r.version} value={r.version}>
                                v{r.version} ·{' '}
                                {new Date(r.activatedAt).toLocaleString()}
                              </option>
                            ))}
                          </select>
                        )}
                      </fieldset>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {session && sources.data && (
        <Designer
          {...session}
          sources={sources.data}
          error={error}
          busy={busy}
          close={() => start()}
          save={(page, activate, copy) => {
            const current = copy ? undefined : session.row
            void run(
              current ? 'builder/' + current.id : 'builder',
              { page, activate, version: current?.version },
              activate ? 'Page activated.' : 'Draft saved.',
              current ? 'PUT' : 'POST',
            )
          }}
        />
      )}
    </div>
  )
}
function Handle({ id, title }: { id: string; title: string }) {
  const drag = useDraggable({ id, data: { title } })
  return (
    <button
      {...drag.attributes}
      {...drag.listeners}
      ref={drag.setNodeRef}
      aria-label={'Drag ' + title}
      className="ab-handle"
    >
      <GripVertical />
    </button>
  )
}
function Drop({
  parent,
  before = '',
  children,
}: {
  parent: string
  before?: string
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: parent + '/' + before })
  return (
    <div ref={setNodeRef} className={isOver ? 'ab-drop over' : 'ab-drop'}>
      {children}
    </div>
  )
}
function configure(b: Block, source?: Source, relation = ''): Block {
  return {
    ...b,
    aggregate: 'count',
    source: source?.id || '',
    columns: tableTypes.includes(b.type)
      ? source?.fields.slice(0, 2).map((f) => f.key) || []
      : [],
    relation,
    filter: '',
    value: '',
    query: '',
    sort: 'updatedAt',
  }
}
function Designer({
  initial,
  row,
  preview = false,
  sources,
  save,
  busy,
  error,
  close,
}: Session & {
  sources: Source[]
  busy: boolean
  error: string
  close: () => void
  save: (p: Blueprint, activate: boolean, copy: boolean) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [history, set] = useState([initial]),
    [at, go] = useState(0),
    [id, select] = useState(''),
    [tree, view] = useState(false),
    [q, search] = useState(''),
    [fold, collapse] = useState<string[]>([]),
    [drag, track] = useState(''),
    [problem, warn] = useState(''),
    [device, size] = useState('Desktop'),
    [checking, check] = useState(false),
    [shown, show] = useState<Blueprint | undefined>(
      preview ? initial : undefined,
    )
  const p = history[at],
    nodes = p.blocks,
    selected = nodes.find((b) => b.id === id)
  const [palette, left] = useState(true),
    [properties, right] = useState(true)
  const dirty = p !== initial
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  useEffect(() => {
    if (!dirty) return
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  function exit() {
    if (!busy && (!dirty || confirm('Discard unsaved page changes?'))) close()
  }
  function change(v: Partial<Blueprint>) {
    if (v.blocks) {
      if (v.blocks.length > 70) {
        warn('A page can have up to 70 components.')
        return
      }
      const parents = new Map(v.blocks.map((b) => [b.id, b.parent]))
      for (const block of v.blocks) {
        let parent = block.parent
        for (let depth = 0; parent; depth++) {
          if (depth >= 5) {
            warn('Use up to six component levels.')
            return
          }
          parent = parents.get(parent) || ''
        }
      }
    }
    const next = [...history.slice(0, at + 1), { ...p, ...v }].slice(-80)
    set(next)
    go(next.length - 1)
    warn('')
  }
  const replace = (b: Block) =>
    change({ blocks: nodes.map((n) => (n.id === b.id ? b : n)) })
  const children = (parent: string) => nodes.filter((b) => b.parent === parent)
  const chooseParent = selected
    ? group(selected.type)
      ? selected.id
      : selected.parent
    : ''
  function add(type: BlockType, parent = chooseParent, before = '') {
    const b = makeBlock(type, parent, p.target || 'leads')
    if (collectionTypes.includes(type)) {
      const related = ['Contacts Panel', 'Related Lists'].includes(type)
      const src = related
        ? sources.find(
            (o) =>
              (type !== 'Contacts Panel' || o.id === 'contacts') &&
              o.links.some((l) => l.target === p.target),
          )
        : sources.find((o) => o.id === b.source)
      Object.assign(
        b,
        configure(
          b,
          src,
          related ? src?.links.find((l) => l.target === p.target)?.id : '',
        ),
      )
      if (type === 'Filter Panel') {
        const f = src?.fields.find((f) => f.options.length)
        if (f) {
          b.filter = f.key
          b.value = f.options[0]
        }
      }
    }
    const next = nodes.slice()
    next.splice(
      before ? nodes.findIndex((x) => x.id === before) : nodes.length,
      0,
      b,
    )
    change({ blocks: next })
    select(b.id)
    collapse(fold.filter((i) => i !== parent))
  }
  function move(key: string, parent: string, before = '') {
    if (descendants(nodes, key).has(parent) || key === before) return
    const b = nodes.find((n) => n.id === key)!
    const next = nodes.filter((n) => n !== b)
    next.splice(
      before ? next.findIndex((n) => n.id === before) : next.length,
      0,
      { ...b, parent },
    )
    change({ blocks: next })
    select(key)
    collapse(fold.filter((i) => i !== parent))
  }
  function drop({ active, over }: DragEndEvent) {
    track('')
    if (!over) return
    const [parent, before] = String(over.id).split('/')
    const item = String(active.id)
    if (item.startsWith('new:')) add(item.slice(4) as BlockType, parent, before)
    else move(item, parent, before)
  }
  function duplicate(key: string) {
    const ids = new Map(
      [...descendants(nodes, key)].map((k) => [k, crypto.randomUUID()]),
    )
    const fresh = nodes
      .filter((b) => ids.has(b.id))
      .map((b) => ({
        ...b,
        id: ids.get(b.id)!,
        parent: ids.get(b.parent) || b.parent,
        title: b.id === key ? b.title.slice(0, 84) + ' copy' : b.title,
      }))
    change({ blocks: [...nodes, ...fresh] })
    select(ids.get(key)!)
  }
  function reorder(b: Block, step: number) {
    const peers = children(b.parent),
      index = peers.indexOf(b)
    move(b.id, b.parent, peers[index + (step < 0 ? -1 : 2)]?.id)
  }
  function branch(parent: string, outline = false): ReactNode {
    const peers = children(parent)
    return (
      <div
        className={outline ? 'ab-outline' : 'ab-grid'}
        data-cols={
          outline ? 1 : columns(nodes.find((n) => n.id === parent)?.type || '')
        }
      >
        {peers.map((b, i) => (
          <div
            key={b.id}
            data-span={b.width}
            className={
              outline
                ? ''
                : 'ab-node ' +
                  (b === selected ? 'selected ' : '') +
                  'ab-' +
                  b.tone
            }
          >
            {outline ? (
              <div className="ab-row">
                <button
                  aria-pressed={b === selected}
                  onClick={() => select(b.id)}
                >
                  {b.title || b.type}
                </button>
                {group(b.type) && (
                  <button
                    aria-label={'Toggle ' + b.title}
                    onClick={() =>
                      collapse(
                        fold.includes(b.id)
                          ? fold.filter((x) => x !== b.id)
                          : [...fold, b.id],
                      )
                    }
                  >
                    {fold.includes(b.id) ? '+' : '−'}
                  </button>
                )}
              </div>
            ) : (
              <Drop parent={parent} before={b.id}>
                <div className="ab-strip">
                  <Handle id={b.id} title={b.title} />
                  <button onClick={() => select(b.id)}>
                    <strong>{b.title || 'Untitled'}</strong>
                    <small>
                      {b.type}{' '}
                      {b.source &&
                        ' · ' +
                          (sources.find((o) => o.id === b.source)?.name ||
                            'Choose source')}
                    </small>
                  </button>
                  <button
                    aria-label="Move up"
                    disabled={!i}
                    onClick={() => reorder(b, -1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    aria-label="Move down"
                    disabled={i === peers.length - 1}
                    onClick={() => reorder(b, 1)}
                  >
                    <ArrowDown />
                  </button>
                </div>
              </Drop>
            )}
            {group(b.type) && !fold.includes(b.id) && branch(b.id, outline)}
          </div>
        ))}
        {!outline && (
          <div className="col-span-full">
            <Drop parent={parent}>
              <button className="ab-target" onClick={() => select(parent)}>
                {peers.length
                  ? 'Drop here to append'
                  : 'Drag a component here or click one in the palette'}
              </button>
            </Drop>
          </div>
        )}
      </div>
    )
  }
  async function previewPage() {
    if (shown) {
      show(undefined)
      return
    }
    check(true)
    warn('')
    try {
      show(await request<Blueprint>('builder/preview', p))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      check(false)
    }
  }
  const categories = [
    ['Layout', containers],
    ['Standard CRM', recordTypes],
    ['Data', dataTypes],
    ['Charts & dashboard', charts],
    ['Custom', ['Text']],
  ] as const
  return (
    <dialog
      ref={ref}
      className="ab-editor"
      aria-label="Lightning App Builder"
      onCancel={(e) => {
        e.preventDefault()
        exit()
      }}
    >
      <div className="ab-row mb-4">
        <div className="ab-tools">
          <button onClick={exit}>Back to Page List</button>
          <input
            aria-label="Page name"
            disabled={!!shown}
            placeholder="Page name"
            maxLength={90}
            value={p.name}
            onChange={(e) => change({ name: e.target.value })}
          />
          {!shown && (
            <>
              <button
                aria-label="Undo"
                disabled={!at}
                onClick={() => go(at - 1)}
              >
                <Undo2 />
              </button>
              <button
                aria-label="Redo"
                disabled={at === history.length - 1}
                onClick={() => go(at + 1)}
              >
                <Redo2 />
              </button>
            </>
          )}
        </div>
        <div className="ab-tools">
          {Object.entries(sizes).map(([k, Icon]) => (
            <button
              key={k}
              title={k}
              aria-label={k + ' preview'}
              aria-pressed={device === k}
              onClick={() => size(k)}
            >
              <Icon />
            </button>
          ))}
        </div>
        <div className="ab-tools">
          <button disabled={checking} onClick={previewPage}>
            <Eye />
            {shown ? 'Back to editor' : 'Preview'}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              const name = prompt('Save as new draft', p.name + ' copy')
              if (name) save({ ...p, name }, false, true)
            }}
          >
            Save As
          </button>
          <button disabled={busy} onClick={() => save(p, false, false)}>
            Save Draft
          </button>
          <button
            className="crm-btn"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  'Publish and assign this page now? This replaces any existing default for this assignment.',
                )
              )
                save(p, true, false)
            }}
          >
            Activate
          </button>
        </div>
      </div>
      {(problem || error) && <p role="alert">{problem || error}</p>}
      {shown ? (
        <div
          className="ab-preview"
          data-device={device}
          onClickCapture={(e) => {
            if ((e.target as HTMLElement).closest('a')) {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
        >
          <h2>{shown.name}</h2>
          <PageRenderer page={shown} preview />
        </div>
      ) : (
        <DndContext
          collisionDetection={pointerWithin}
          onDragStart={(e) => track(e.active.data.current?.title)}
          onDragCancel={() => track('')}
          onDragEnd={drop}
        >
          <div className="ab-tools ab-collapse">
            <button aria-expanded={palette} onClick={() => left(!palette)}>
              Toggle palette
            </button>
            <button
              aria-expanded={properties}
              onClick={() => right(!properties)}
            >
              Toggle properties
            </button>
          </div>
          <div
            className="ab-work"
            data-palette={palette}
            data-props={properties}
          >
            <div className="ab-side">
              <div className="ab-tools">
                <button aria-pressed={!tree} onClick={() => view(false)}>
                  Components
                </button>
                <button aria-pressed={tree} onClick={() => view(true)}>
                  Tree
                </button>
              </div>
              {tree ? (
                branch('', true)
              ) : (
                <>
                  <input
                    type="search"
                    placeholder="Find components"
                    value={q}
                    onChange={(e) => search(e.target.value)}
                  />
                  {categories.map(([category, types]) => {
                    const options = types.filter(
                      (t) =>
                        supports(p, t) &&
                        t.toLowerCase().includes(q.toLowerCase()),
                    )
                    return options.length ? (
                      <details key={category} open>
                        <summary>{category}</summary>
                        {options.map((t) => (
                          <div key={t} className="ab-option">
                            <Handle id={'new:' + t} title={t} />
                            <button
                              aria-label={'Add ' + t}
                              onClick={() => add(t)}
                            >
                              {t}
                              <Plus />
                            </button>
                          </div>
                        ))}
                      </details>
                    ) : null
                  })}
                </>
              )}
            </div>
            <div className="ab-canvas">
              <div className="ab-row mb-3">
                <button onClick={() => select('')}>Page settings</button>
                <small>
                  {nodes.length} components · {device}
                  {dirty ? ' · Unsaved' : ''}
                </small>
              </div>
              <div data-device={device}>{branch('')}</div>
            </div>
            <div className="ab-side ab-props">
              <h3>{selected ? 'Component properties' : 'Page settings'}</h3>
              {selected ? (
                <Properties
                  key={selected.id}
                  b={selected}
                  page={p}
                  sources={sources}
                  update={replace}
                  move={(parent) => move(selected.id, parent)}
                  duplicate={() => duplicate(selected.id)}
                  remove={() => {
                    const sub = descendants(nodes, selected.id)
                    if (
                      sub.size === 1 ||
                      confirm('Remove container and its contents?')
                    ) {
                      change({ blocks: nodes.filter((n) => !sub.has(n.id)) })
                      select('')
                    }
                  }}
                />
              ) : (
                <>
                  <label>
                    Page type
                    <select
                      disabled={!!row}
                      value={p.kind}
                      onChange={(e) => {
                        const kind = e.target.value as Blueprint['kind']
                        if (
                          !nodes.length ||
                          confirm('Change page type and clear components?')
                        )
                          change({
                            kind,
                            blocks: [],
                            target: ['LIST', 'RECORD'].includes(kind)
                              ? 'leads'
                              : '',
                            audience: 'All',
                          })
                      }}
                    >
                      {kinds.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  {p.target ? (
                    <label>
                      Assigned object
                      <select
                        disabled={!!row}
                        value={p.target}
                        onChange={(e) => {
                          if (
                            !nodes.length ||
                            confirm('Change object and clear components?')
                          )
                            change({ target: e.target.value, blocks: [] })
                        }}
                      >
                        {sources.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label>
                      Audience
                      <select
                        value={p.audience}
                        onChange={(e) =>
                          change({
                            audience: e.target.value as Blueprint['audience'],
                          })
                        }
                      >
                        <option>All</option>
                        <option>Admin</option>
                        <option value="Users">Editor and Viewer</option>
                      </select>
                    </label>
                  )}
                  <p>
                    {p.kind === 'APP'
                      ? 'Activation adds a navigation entry.'
                      : 'Activation makes this the default for its assignment.'}
                  </p>
                  <p className="mt-4">
                    Use containers to group components. Select a container to
                    add inside it. Use Preview for live CRM data.
                  </p>
                </>
              )}
            </div>
          </div>
          <DragOverlay>
            {drag && <div className="card">{drag}</div>}
          </DragOverlay>
        </DndContext>
      )}
    </dialog>
  )
}
function Properties({
  b,
  page,
  sources,
  update,
  move,
  duplicate,
  remove,
}: {
  b: Block
  page: Blueprint
  sources: Source[]
  update: (n: Block) => void
  move: (id: string) => void
  duplicate: () => void
  remove: () => void
}) {
  const patch = (v: Partial<Block>) => update({ ...b, ...v })
  const sub = descendants(page.blocks, b.id)
  const related = b.type === 'Related Lists' || b.type === 'Contacts Panel'
  const src = sources.find((s) => s.id === b.source)
  const options = src?.fields.filter((f) => f.options.length) || []
  function settings<
    K extends 'visibility' | 'tone' | 'metric' | 'breakdown' | 'order',
  >(k: K, title: string, choices: Block[K][]) {
    return (
      <label>
        {title}
        <select value={b[k]} onChange={(e) => patch({ [k]: e.target.value })}>
          {choices.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <>
      <small>{b.type}</small>
      <label>
        Display label
        <input
          value={b.title}
          maxLength={90}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      <label>
        Container
        <select value={b.parent} onChange={(e) => move(e.target.value)}>
          <option value="">Page root</option>
          {page.blocks
            .filter((c) => group(c.type) && !sub.has(c.id))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
        </select>
      </label>
      {b.type === 'Text' && (
        <label>
          Plain text
          <textarea
            rows={5}
            maxLength={2500}
            value={b.text}
            onChange={(e) => patch({ text: e.target.value })}
          />
        </label>
      )}
      {collectionTypes.includes(b.type) && (
        <>
          {related ? (
            <label>
              Relationship
              <select
                value={b.relation ? b.source + '/' + b.relation : ''}
                onChange={(e) => {
                  const [key, relation] = e.target.value.split('/')
                  update(
                    configure(
                      b,
                      sources.find((s) => s.id === key),
                      relation,
                    ),
                  )
                }}
              >
                <option disabled value="">
                  Select relationship
                </option>
                {sources
                  .filter(
                    (s) => b.type !== 'Contacts Panel' || s.id === 'contacts',
                  )
                  .flatMap((s) =>
                    s.links
                      .filter((l) => l.target === page.target)
                      .map((l) => (
                        <option key={s.id + l.id} value={s.id + '/' + l.id}>
                          {s.name} · {l.label}
                        </option>
                      )),
                  )}
              </select>
            </label>
          ) : (
            <label>
              Data source
              <select
                value={b.source}
                onChange={(e) =>
                  update(
                    configure(
                      b,
                      sources.find((s) => s.id === e.target.value),
                    ),
                  )
                }
              >
                {sources.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {b.type === 'KPI Card' && src?.id === 'opportunities' && (
            <label>
              Metric
              <select
                value={b.aggregate}
                onChange={(e) =>
                  patch({ aggregate: e.target.value as Block['aggregate'] })
                }
              >
                <option value="count">Record count</option>
                <option value="amount">Total amount</option>
                <option value="expectedRevenue">Expected revenue</option>
              </select>
            </label>
          )}
          {src?.searchable && (
            <label>
              Search filter
              <input
                maxLength={120}
                value={b.query}
                onChange={(e) => patch({ query: e.target.value })}
              />
            </label>
          )}
          {!!options.length && (
            <label>
              Filter
              <select
                value={b.filter ? JSON.stringify([b.filter, b.value]) : ''}
                onChange={(e) => {
                  const [filter, value] = JSON.parse(
                    e.target.value || '["",""]',
                  )
                  patch({ filter, value })
                }}
              >
                <option value="">All records</option>
                {options.flatMap((f) =>
                  f.options.map((v) => (
                    <option key={f.key + v} value={JSON.stringify([f.key, v])}>
                      {f.label} · {v}
                    </option>
                  )),
                )}
              </select>
            </label>
          )}
          {src && tableTypes.includes(b.type) && (
            <details>
              <summary>Columns ({b.columns.length})</summary>
              {src.fields.map((f) => (
                <label key={f.key}>
                  <input
                    type="checkbox"
                    checked={b.columns.includes(f.key)}
                    onChange={(e) =>
                      patch({
                        columns: e.target.checked
                          ? [...b.columns, f.key]
                          : b.columns.filter((k) => k !== f.key),
                      })
                    }
                  />
                  {f.label}
                </label>
              ))}
            </details>
          )}
          {src && !['Record Counter', 'KPI Card'].includes(b.type) && (
            <>
              <label>
                Sort by
                <select
                  value={b.sort}
                  onChange={(e) => patch({ sort: e.target.value })}
                >
                  <option value="updatedAt">Modified</option>
                  {src.fields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
              {settings('order', 'Order', ['asc', 'desc'])}
              <label>
                Page size
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={b.limit}
                  onChange={(e) => patch({ limit: Number(e.target.value) })}
                />
              </label>
            </>
          )}
        </>
      )}
      {chartTypes.includes(b.type) &&
        settings('breakdown', 'Group counts by', ['status', 'stage'])}
      {b.type === 'Metric Card' &&
        settings('metric', 'Opportunity metric', ['open', 'won', 'weighted'])}
      {settings('visibility', 'Visible to', ['All', 'Admin', 'Writers'])}
      {settings('tone', 'Style', ['Plain', 'Blue', 'Mint', 'Sand'])}
      <label>
        <input
          type="checkbox"
          checked={b.compact}
          onChange={() => patch({ compact: !b.compact })}
        />
        Compact on mobile
      </label>
      <label>
        Column span
        <select
          value={b.width}
          onChange={(e) => patch({ width: Number(e.target.value) })}
        >
          {[1, 2, 3].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <label>
        Minimum height (px)
        <input
          type="number"
          min={0}
          max={800}
          value={b.height}
          onChange={(e) => patch({ height: Number(e.target.value) })}
        />
      </label>
      <div className="ab-tools mt-4">
        <button onClick={duplicate}>Duplicate</button>
        <button onClick={remove}>Delete component</button>
      </div>
    </>
  )
}
