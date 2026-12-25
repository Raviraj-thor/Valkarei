import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { catalog, cast, evaluate, fail } from './flowSchema'
import { RecordError, table, id, type Tx } from './records'
import { allowedOps, operators } from '../src/flowModel'
import { isNumeric } from '../src/customTypes'
import { native, builtins } from '../src/relations'
import {
  periods,
  formats,
  metrics,
  charts,
  widgets,
  categories,
  audiences,
  type Plan,
  type Rule,
  type Source,
  type Result,
  type Widget,
} from '../src/analyticsModel'
const key = z.string().max(160),
  name = z.string().trim().min(1).max(100)
export const rule = z.strictObject({
  field: key,
  op: z.enum([...operators, ...periods]),
  value: z.string().max(500),
  group: z.number().int().min(1).max(8),
})
export const definition = z.strictObject({
  name,
  description: z.string().max(1000),
  target: key,
  format: z.enum(formats),
  audience: z.enum(audiences),
  columns: z.array(key).min(1).max(24),
  rules: z.array(rule).max(20),
  mode: z.enum(['AND', 'OR']),
  group: key,
  secondary: key,
  metric: z.enum(metrics),
  measure: key,
  sort: key,
  descending: z.boolean(),
  chart: z.enum(['None', ...charts]),
  legend: z.boolean(),
  title: key,
})
export const board = z.strictObject({
  name,
  kind: z.enum(categories),
  audience: z.enum(['ADMIN', 'EDITOR', 'VIEWER', 'All']),
  active: z.boolean(),
  default: z.boolean(),
  widgets: z
    .array(
      z.strictObject({
        title: name,
        reportId: id,
        type: z.enum(widgets),
        width: z.number().int().min(1).max(3),
        filters: z.array(rule).max(4),
      }),
    )
    .min(1)
    .max(12),
})
type Link = { id: string; target: string; label: string }
type Model = Source & { links: Link[] }
export async function models(tx: Tx): Promise<Model[]> {
  const permitted = new Set(
    (
      await tx.customObject.findMany({
        where: { enabled: true, reports: true },
        select: { id: true },
      })
    ).map((o) => o.id),
  )
  const list = (await catalog(tx)).filter(
    (o) => native(o.id) || permitted.has(o.id),
  )
  const relations = await tx.relationship.findMany({
    where: { enabled: true, sourceId: { in: [...permitted] } },
  })
  const base = list.map((o) => ({
    id: o.id,
    name: o.name,
    fields: [
      ...o.fields.map(({ key, label, kind }) => ({ key, label, kind })),
      { key: 'createdAt', label: 'Created', kind: 'DateTime' },
      { key: 'updatedAt', label: 'Modified', kind: 'DateTime' },
      { key: 'id', label: 'Record ID', kind: 'Text' },
    ],
  }))
  return base.map((o) => {
    const links: Link[] = native(o.id)
      ? builtins
          .filter((b) => b[0] === o.id)
          .map(([, target, id, label]) => ({ target, id, label }))
      : relations
          .filter(
            (r) => r.sourceId === o.id && base.some((b) => b.id === r.target),
          )
          .map(({ id, target, label }) => ({ id, target, label }))
    return {
      ...o,
      links,
      fields: [
        ...o.fields,
        ...links.flatMap((l) =>
          base
            .find((x) => x.id === l.target)!
            .fields.map((f) => ({
              ...f,
              key: l.id + '.' + f.key,
              label: l.label + ' / ' + f.label,
            })),
        ),
      ],
    }
  })
}
const dateOps: readonly string[] = periods
export function range(r: Rule, now = new Date()) {
  const d = new Date(now.toISOString().slice(0, 10) + 'T00:00:00Z')
  let days = 1,
    months = 0
  if (r.op === 'Custom Range') {
    const [a, b, ...extra] = r.value
      .split(',')
      .map((x) => z.iso.date().parse(x.trim()))
    if (!b || a > b || extra.length)
      fail('Use two ordered dates, separated by a comma.')
    return [a, new Date(Date.parse(b) + 86400000).toISOString().slice(0, 10)]
  }
  if (r.op === 'Yesterday') d.setUTCDate(d.getUTCDate() - 1)
  if (r.op.endsWith('Week')) {
    days = 7
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  }
  if (/Month|Quarter|Year/.test(r.op)) {
    months = r.op.endsWith('Year') ? 12 : r.op.endsWith('Quarter') ? 3 : 1
    d.setUTCDate(1)
    d.setUTCMonth(d.getUTCMonth() - (d.getUTCMonth() % months))
  }
  const shift = (n: number) =>
    months
      ? d.setUTCMonth(d.getUTCMonth() + months * n)
      : d.setUTCDate(d.getUTCDate() + days * n)
  if (r.op.startsWith('Last')) shift(-1)
  const start = d.toISOString().slice(0, 10)
  shift(1)
  return [start, d.toISOString().slice(0, 10)]
}
function compile(m: Model, r: Rule) {
  const f = m.fields.find((f) => f.key === r.field)
  if (!f) throw new RecordError('Filter field unavailable.')
  if (dateOps.includes(r.op)) {
    if (!['Date', 'DateTime'].includes(f.kind)) fail('Choose a date field.')
    const [a, b] = range(r)
    return (v: unknown) =>
      !!v && String(v).slice(0, 10) >= a && String(v).slice(0, 10) < b
  }
  const op = allowedOps(f.kind, false).find((o) => o === r.op)
  if (!op) throw new RecordError('Unsupported operator for this field.')
  const test = { left: r.field, right: r.value, group: r.group, op }
  if (!op.includes('Empty')) {
    if (!r.value.trim()) fail('Enter a filter value.')
    for (const v of op === 'In' || op === 'Not In'
      ? r.value.split(',').map((s) => s.trim())
      : [r.value])
      cast(v, f.kind)
  }
  return (v: unknown) => !!evaluate(test, v, r.value, f.kind, [])
}
export function check(p: Plan, list: Model[], w?: Widget) {
  const m = list.find((x) => x.id === p.target)
  if (!m) throw new RecordError('Object unavailable for reporting.')
  const field = (k: string) => {
    const f = m.fields.find((x) => x.key === k)
    if (!f) throw new RecordError('Field unavailable for reporting.')
    return f
  }
  p.columns.forEach(field)
  if (new Set(p.columns).size !== p.columns.length)
    fail('Choose distinct columns.')
  for (const k of [p.group, p.secondary, p.sort, p.measure]) if (k) field(k)
  if (p.format === 'Joined' && !p.columns.some((k) => k.includes('.')))
    fail('Select a related column.')
  if (
    (p.chart !== 'None' ||
      p.format === 'Summary' ||
      p.format === 'Matrix' ||
      p.secondary) &&
    !p.group
  )
    fail('Select a grouping field.')
  if (
    (p.format === 'Matrix' && !p.secondary) ||
    (p.secondary && p.group === p.secondary)
  )
    fail('Choose distinct row and column groups.')
  if (p.metric !== 'Count' && !isNumeric(field(p.measure).kind))
    fail('Choose a numeric measure.')
  if (w) {
    if (
      (w.type === 'Pipeline Summary' && p.target !== 'opportunities') ||
      (w.type === 'Lead Conversion Summary' && p.target !== 'leads')
    )
      fail('Select a compatible report source.')
    if ([...charts, 'Funnel'].some((x) => x === w.type) && !p.group)
      fail('Chart widgets need a grouped report.')
  }
  const groups = new Map<
    number,
    { key: string; test: ReturnType<typeof compile> }[]
  >()
  for (const r of p.rules) {
    const group = groups.get(r.group) ?? []
    group.push({ key: r.field, test: compile(m, r) })
    groups.set(r.group, group)
  }
  const filters = (w?.filters ?? []).map((r) => ({
    key: r.field,
    test: compile(m, r),
  }))
  return { m, field, groups: [...groups.values()], filters }
}
type Row = Record<string, unknown>
async function load(tx: Tx, target: string, ids?: string[]): Promise<Row[]> {
  const args = {
    take: 5001,
    orderBy: { id: 'asc' as const },
    where: { id: ids ? { in: ids } : undefined },
  }
  const rows = native(target)
    ? await table(tx, target).findMany(args)
    : await tx.crmRecord.findMany({
        ...args,
        where: { ...args.where, objectId: target },
      })
  if (rows.length > 5000)
    fail('This source exceeds the 5,000-record reporting limit.')
  return JSON.parse(
    JSON.stringify(
      rows.map((r) =>
        'values' in r
          ? {
              ...(r.values as Row),
              id: r.id,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
            }
          : r,
      ),
    ),
  )
}
const display = (v: unknown) =>
  v == null ? '' : Array.isArray(v) ? v.join(', ') : String(v)
export async function query(
  tx: Tx,
  list: Model[],
  p: Plan,
  page: number,
  size: number,
  w?: Widget,
  cache = new Map<string, Row[]>(),
): Promise<Result> {
  const { m, field, groups, filters } = check(p, list, w)
  const all = cache.get(m.id) ?? (await load(tx, m.id))
  cache.set(m.id, all)
  const keys = new Set([
    ...p.columns,
    p.group,
    p.secondary,
    p.sort,
    p.measure,
    ...p.rules.map((r) => r.field),
    ...filters.map((f) => f.key),
  ])
  for (const l of m.links) {
    const wanted = [...keys].filter((k) => k.startsWith(l.id + '.'))
    if (!wanted.length) continue
    const refs = new Map<string, string>()
    if (native(m.id)) {
      for (const r of all) if (r[l.id]) refs.set(String(r.id), String(r[l.id]))
    } else
      for (const link of await tx.recordLink.findMany({
        where: {
          relationshipId: l.id,
          childId: { in: all.map((r) => String(r.id)) },
        },
        take: 5000,
      })) {
        const key =
          link.parentId ??
          link.leadId ??
          link.accountId ??
          link.contactId ??
          link.opportunityId
        if (key) refs.set(link.childId, key)
      }
    const parents = new Map(
      (await load(tx, l.target, [...new Set(refs.values())])).map((r) => [
        r.id,
        r,
      ]),
    )
    for (const row of all)
      for (const k of wanted)
        row[k] = parents.get(refs.get(String(row.id)))?.[k.split('.')[1]]
  }
  const rows = all.filter((r) => {
    const pass = (a: (typeof filters)[number]) => a.test(r[a.key])
    return (
      filters.every(pass) &&
      (!groups.length ||
        (p.mode === 'AND'
          ? groups.some((g) => g.every(pass))
          : groups.every((g) => g.some(pass))))
    )
  })
  const recent = w?.type === 'Recent Records',
    sort = recent ? 'createdAt' : p.sort
  if (sort) {
    const numeric = isNumeric(field(sort).kind)
    rows.sort(
      (a, b) =>
        (recent || p.descending ? -1 : 1) *
        (numeric
          ? Number(a[sort] ?? 0) - Number(b[sort] ?? 0)
          : display(a[sort]).localeCompare(display(b[sort]))),
    )
  }
  function aggregate(items: Row[]) {
    if (p.metric === 'Count') return items.length
    const values = items
      .map((i) => i[p.measure])
      .filter((x) => x != null && x !== '')
      .map((x) => new Prisma.Decimal(String(x)))
    if (!values.length) return null
    const sum = values.reduce((a, b) => a.add(b))
    return (
      p.metric === 'Minimum'
        ? Prisma.Decimal.min(...values)
        : p.metric === 'Maximum'
          ? Prisma.Decimal.max(...values)
          : p.metric === 'Average'
            ? sum.div(values.length)
            : sum
    ).toNumber()
  }
  const keyOf = (r: Row, k: string) => display(r[k]) || '(Empty)'
  function split(items: Row[], k: string) {
    const map = new Map<string, Row[]>()
    for (const r of items) {
      const name = keyOf(r, k),
        bucket = map.get(name) ?? []
      bucket.push(r)
      map.set(name, bucket)
    }
    return map
  }
  let total = aggregate(rows),
    metric =
      p.metric === 'Count' ? 'Count' : p.metric + ' · ' + field(p.measure).label
  let headers = p.columns.map((k) => field(k).label),
    data: (string | number)[][] = []
  const points: Result['points'] = []
  let truncated = false
  const grouped = !recent && (p.format === 'Summary' || p.format === 'Matrix')
  if (p.group && !recent) {
    const matrix = p.format === 'Matrix'
    const series = matrix ? [...split(rows, p.secondary).keys()] : []
    if (series.length > 40)
      fail('Matrix exceeds 40 columns. Narrow the filters.')
    if (grouped)
      headers = [
        field(p.group).label,
        ...(matrix ? series : p.secondary ? [field(p.secondary).label] : []),
        metric,
      ]
    for (const [label, items] of split(rows, p.group)) {
      const buckets = p.secondary
        ? split(items, p.secondary)
        : new Map([['', items]])
      for (const [s, b] of buckets) {
        const v = aggregate(b)
        if (points.length < 100) {
          if (v !== null) points.push({ label, series: s, value: v })
        } else truncated = true
        if (grouped && !matrix)
          data.push([label, ...(p.secondary ? [s] : []), v ?? ''])
      }
      if (matrix)
        data.push([
          label,
          ...series.map((s) => aggregate(buckets.get(s) ?? []) ?? ''),
          aggregate(items) ?? '',
        ])
      else if (grouped && p.secondary)
        data.push([label, 'Subtotal', aggregate(items) ?? ''])
    }
  }
  if (!grouped) data = rows.map((r) => p.columns.map((k) => display(r[k])))
  if (w?.type === 'Pipeline Summary') {
    total = rows
      .filter((r) => !['Closed Won', 'Closed Lost'].includes(String(r.stage)))
      .reduce(
        (sum, r) => sum.plus(String(r.amount ?? 0)),
        new Prisma.Decimal(0),
      )
      .toNumber()
    metric = 'Open pipeline'
  }
  if (w?.type === 'Lead Conversion Summary') {
    total = rows.length
      ? (100 * rows.filter((r) => r.status === 'Converted').length) /
        rows.length
      : 0
    metric = 'Conversion %'
  }
  return {
    headers,
    rows: data.slice((page - 1) * size, page * size),
    length: data.length,
    count: rows.length,
    metric,
    total,
    points,
    truncated,
  }
}
export function csv(result: Result) {
  const quote = (v: string | number) => {
    const s = String(v)
    return (
      '"' +
      (/^[\s\u0000-\u001f]*[=+@\-]|^[\t\r\n]/.test(s) ? "'" : '') +
      s.replaceAll('"', '""') +
      '"'
    )
  }
  const output = [result.headers, ...result.rows]
    .map((row) => row.map(quote).join(','))
    .join('\r\n')
  if (Buffer.byteLength(output) > 8000000)
    fail('Export exceeds 8 MB. Narrow your selection.')
  return output
}
