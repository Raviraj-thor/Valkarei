import { z } from 'zod'
import {
  elements,
  types,
  operators,
  inputs,
  terminal,
  allowedOps,
  actions,
  ordered,
  type Graph,
  type Step,
  type Test,
  type SourceInfo,
} from '../src/flowModel'
import { numeric, mandatory } from '../src/crmFields'
import { sources } from './builderSchema'
import { RecordError, type Tx } from './records'
import { native } from '../src/relations'
const key = z.string().max(60)
const str = z
  .string()
  .max(1500)
  .refine((s) => !s.includes('\0'))
const edge = z.union([z.uuid(), z.literal('')])
const title = z.string().trim().min(1).max(100)
const node = z.strictObject({
  id: z.uuid(),
  kind: z.enum(elements),
  title,
  x: z.number().min(-10000).max(10000),
  y: z.number().min(-10000).max(10000),
  next: edge,
  otherwise: edge,
  mode: z.enum(['AND', 'OR']),
  rules: z
    .array(
      z.strictObject({
        left: key,
        op: z.enum(operators),
        right: str,
        group: z.number().int().min(1).max(8),
      }),
    )
    .max(20),
  key,
  source: key,
  field: key,
  value: str,
  values: z.array(z.strictObject({ field: key, value: str })).max(30),
  input: z.enum(inputs),
  choices: z.array(z.string().trim().min(1).max(80)).max(40),
  required: z.boolean(),
})
export const schema = z.strictObject({
  name: title,
  type: z.enum(types),
  target: key,
  event: z.enum(['CREATE', 'UPDATE', 'BOTH']),
  editors: z.boolean(),
  minutes: z.number().int().min(0).max(525600),
  startAt: z.string().max(40),
  nodes: z.array(node).min(1).max(50),
})
export async function catalog(tx: Tx): Promise<SourceInfo[]> {
  const list = await sources(tx)
  const custom = await tx.customField.findMany({
    where: { enabled: true, visible: true },
    select: { objectId: true, key: true, kind: true, required: true },
  })
  return list.map((o) => ({
    ...o,
    fields: o.fields.map((f) => {
      const field = custom.find((c) => c.objectId === o.id && c.key === f.key)
      return {
        ...f,
        kind:
          field?.kind ??
          (numeric.includes(f.key)
            ? 'Number'
            : f.key === 'closeDate'
              ? 'Date'
              : f.options.length
                ? 'Picklist'
                : 'Text'),
        required: field?.required ?? mandatory.includes(f.key),
      }
    }),
  }))
}
export const fail = (message: string): never => {
  throw new RecordError(message)
}
export function smtpReady() {
  return !!(
    process.env.FLOW_SMTP_HOST &&
    process.env.FLOW_SMTP_USER &&
    process.env.FLOW_SMTP_PASSWORD &&
    z.email().safeParse(process.env.FLOW_EMAIL_TO).success &&
    z.email().safeParse(process.env.FLOW_EMAIL_FROM).success
  )
}
export function fieldOf(c: SourceInfo[], source: string, k: string) {
  const f = c.find((o) => o.id === source)?.fields.find((f) => f.key === k)
  if (!f) throw new RecordError('Unknown or unavailable field: ' + k)
  return f
}
export function cast(value: unknown, kind: string): unknown {
  if (value == null || value === '') return null
  if (ordered.slice(0, 4).includes(kind)) {
    if (!Number.isFinite(Number(value))) fail('Expected a number.')
    return Number(value)
  }
  if (kind === 'Checkbox')
    return (
      z
        .union([z.boolean(), z.enum(['true', 'false'])])
        .parse(value)
        .toString() === 'true'
    )
  if (kind === 'Date') return z.iso.date().parse(String(value).slice(0, 10))
  if (kind === 'DateTime')
    return new Date(z.iso.datetime({ offset: true }).parse(value)).toISOString()
  if (kind === 'Multi-Select Picklist')
    return Array.isArray(value)
      ? value
      : String(value)
          .split(',')
          .map((x) => x.trim())
  return String(value)
}
export function refs(p: Graph, c: SourceInfo[], n: Step) {
  const obj = c.find((o) => o.id === p.target)
  if (!obj) throw new RecordError('Object unavailable.')
  const map = new Map<string, string>([
    ['$id', 'Text'],
    ['$user', 'Text'],
    ['$now', 'DateTime'],
    ['$today', 'Date'],
  ])
  for (const f of obj.fields) map.set('$record.' + f.key, f.kind)
  for (const x of p.nodes)
    if (x !== n && ['Assignment', 'Get Record', 'Screen'].includes(x.kind))
      map.set(
        '$var.' + x.key,
        x.kind === 'Get Record' ? fieldOf(c, x.source, x.field).kind : x.input,
      )
  return map
}
export function validate(p: Graph, c: SourceInfo[], publishing = false) {
  const byId = new Map(p.nodes.map((n) => [n.id, n]))
  if (!c.some((o) => o.id === p.target)) fail('Object unavailable.')
  const starts = p.nodes.filter((n) => n.kind === 'Start')
  if (starts.length !== 1 || byId.size !== p.nodes.length)
    fail('Use one Start and distinct node IDs.')
  if (p.type === 'SCHEDULED') {
    const stamp = z.iso.datetime({ offset: true }).safeParse(p.startAt)
    if (!stamp.success || !Number.isFinite(Date.parse(p.startAt)))
      fail('Choose a schedule start date and time.')
  }
  const variables = new Set<string>()
  const mails = p.nodes.filter((n) => n.kind === 'Email')
  if (mails.length) {
    if (
      mails.length > 1 ||
      p.nodes.some((n) => actions.includes(n.kind) && n.kind !== 'Email') ||
      p.type !== 'MANUAL' ||
      p.editors
    )
      fail(
        'Email requires an admin-only manual flow with no other write actions.',
      )
    if (publishing && !smtpReady())
      fail(
        'SMTP is not configured. Set the FLOW_SMTP and FLOW_EMAIL environment settings.',
      )
  }
  for (const n of p.nodes) {
    if (n.kind === 'Screen' && p.type !== 'SCREEN')
      fail('Screen nodes require a Screen flow.')
    if (n.kind === 'Assign Owner' && !native(p.target))
      fail('Owner assignment requires a standard object.')
    if (['Assignment', 'Screen', 'Get Record'].includes(n.kind)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,35}$/.test(n.key) || variables.has(n.key))
        fail('Use distinct variable names starting with a letter.')
      variables.add(n.key)
      if (n.kind === 'Screen' && n.input === 'Dropdown' && !n.choices.length)
        fail('Enter dropdown options.')
    }
    const vars = refs(p, c, n)
    const verify = (v: string) => {
      if (v.startsWith('$') && !vars.has(v))
        fail('Unknown or unavailable variable.')
    }
    verify(n.value)
    if (n.kind === 'Get Record') fieldOf(c, n.source, n.field)
    if (n.kind === 'Decision' && !n.rules.length)
      fail('Add a decision condition.')
    if (n.rules.length && !['Decision', 'Start'].includes(n.kind))
      fail('Invalid condition placement.')
    for (const rule of n.rules) {
      const kind = vars.get(rule.left)
      if (
        !kind ||
        !allowedOps(
          kind,
          p.type === 'RECORD' &&
            p.event !== 'CREATE' &&
            rule.left.startsWith('$record.'),
        ).includes(rule.op)
      )
        throw new RecordError('Invalid field or condition operator.')
      verify(rule.right)
      if (
        !['Changed', 'Is Empty', 'Is Not Empty'].includes(rule.op) &&
        !rule.right.startsWith('$')
      ) {
        const vals = ['In', 'Not In'].includes(rule.op)
          ? rule.right.split(',').map((s) => s.trim())
          : [rule.right]
        for (const value of vals) cast(value, kind)
      }
    }
    if (['Create Record', 'Update Record'].includes(n.kind)) {
      const source = n.kind === 'Create Record' ? n.source : p.target
      if (
        !n.values.length ||
        new Set(n.values.map((x) => x.field)).size !== n.values.length
      )
        fail('Configure distinct field mappings.')
      for (const v of n.values) {
        const field = fieldOf(c, source, v.field)
        if (field.kind === 'Auto Number') fail('Auto Number is protected.')
        verify(v.value)
        if (!v.value.startsWith('$')) cast(v.value, field.kind)
      }
      if (n.kind === 'Create Record')
        for (const f of c.find((o) => o.id === source)!.fields) {
          if (
            f.required &&
            f.kind !== 'Auto Number' &&
            (!native(source) ||
              ['name', 'company', 'lastName'].includes(f.key)) &&
            !n.values.some((v) => v.field === f.key)
          )
            fail('Map required field ' + f.label + '.')
        }
    }
    if (
      [
        'Email',
        'Notification',
        'Create Task',
        'Get Record',
        'Assign Owner',
      ].includes(n.kind) &&
      !n.value.trim()
    )
      fail(n.kind + ' needs a value.')
    if (
      terminal(n.kind)
        ? n.next || n.otherwise
        : !n.next || (n.kind === 'Decision') !== !!n.otherwise
    )
      fail('Check connections on ' + n.title + '.')
  }
  if (p.type === 'SCREEN' && !p.nodes.some((n) => n.kind === 'Screen'))
    fail('Add a screen.')
  const seen = new Set<string>(),
    stack = new Set<string>()
  function visit(id: string) {
    if (stack.has(id)) fail('Cycles are not permitted.')
    if (seen.has(id)) return
    const n = byId.get(id)
    if (!n) throw new RecordError('Missing connection.')
    seen.add(id)
    stack.add(id)
    if (n.next) visit(n.next)
    if (n.otherwise) visit(n.otherwise)
    stack.delete(id)
  }
  visit(starts[0].id)
  if (seen.size !== p.nodes.length) fail('Connect or remove unreachable nodes.')
  // Only variables defined on every incoming path are available.
  const guaranteed = new Map<string, Set<string>>()
  function before(n: Step): Set<string> {
    const prev = guaranteed.get(n.id)
    if (prev) return prev
    const parents = p.nodes.filter(
      (x) => x.next === n.id || x.otherwise === n.id,
    )
    const paths = parents.map(
      (x) =>
        new Set([
          ...before(x),
          ...(x.key && ['Assignment', 'Get Record', 'Screen'].includes(x.kind)
            ? ['$var.' + x.key]
            : []),
        ]),
    )
    const names = new Set(
      [...(paths[0] || [])].filter((k) => paths.every((path) => path.has(k))),
    )
    guaranteed.set(n.id, names)
    return names
  }
  for (const n of p.nodes) {
    for (const v of [
      n.value,
      ...n.values.map((f) => f.value),
      ...n.rules.flatMap((r) => [r.left, r.right]),
    ])
      if (v.startsWith('$var.') && !before(n).has(v))
        fail('Variable not available on every route: ' + v)
    if (
      p.type === 'SCREEN' &&
      actions.includes(n.kind) &&
      p.nodes.some((x) => x.kind === 'Screen' && reachable(n, x.id))
    )
      fail('Place screens before write actions.')
  }
  function reachable(start: Step, id: string) {
    const todo = [start],
      visited = new Set<string>()
    while (todo.length) {
      const n = todo.pop()!
      if (n.id === id) return true
      if (visited.has(n.id)) continue
      visited.add(n.id)
      for (const next of [n.next, n.otherwise])
        if (next) todo.push(byId.get(next)!)
    }
    return false
  }
  if (mails.length && byId.get(mails[0].next)?.kind !== 'End')
    fail('Connect email directly to End.')
  return p
}
export function evaluate(
  r: Test,
  left: unknown,
  right: unknown,
  kind: string,
  changed: string[],
) {
  const a = cast(left, kind),
    s = String(a ?? ''),
    empty = a == null || (Array.isArray(a) && !a.length)
  if (r.op === 'Changed') return changed.includes(r.left.slice(8))
  if (r.op === 'Is Empty') return empty
  if (r.op === 'Is Not Empty') return !empty
  if (r.op === 'In' || r.op === 'Not In') {
    const list = Array.isArray(right)
      ? right
      : String(right)
          .split(',')
          .map((v) => v.trim())
    return (
      list.some((v) => JSON.stringify(a) === JSON.stringify(cast(v, kind))) ===
      (r.op === 'In')
    )
  }
  const b = cast(right, kind),
    t = String(b ?? '')
  switch (r.op) {
    case 'Equals':
      return JSON.stringify(a) === JSON.stringify(b)
    case 'Not Equals':
      return JSON.stringify(a) !== JSON.stringify(b)
    case 'Contains':
      return s.includes(t)
    case 'Does Not Contain':
      return !s.includes(t)
    case 'Starts With':
      return s.startsWith(t)
    case 'Ends With':
      return s.endsWith(t)
    case 'Greater Than':
      return a != null && b != null && a > b
    case 'Less Than':
      return a != null && b != null && a < b
    case 'Greater Than or Equal':
      return a != null && b != null && a >= b
    case 'Less Than or Equal':
      return a != null && b != null && a <= b
  }
}
