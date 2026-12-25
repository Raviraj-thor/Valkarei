import { type Context, type Tx, table, id } from './records'
import { native } from '../src/relations'
import { evaluate, refs, catalog } from './flowSchema'
import type { Graph, Step, SourceInfo } from '../src/flowModel'
export type Bag = Record<string, unknown>
export function variables(
  row: Bag,
  key: string,
  user: string,
  now = new Date(),
): Bag {
  return {
    ...Object.fromEntries(
      Object.entries(row).map(([k, v]) => ['$record.' + k, v]),
    ),
    $id: key,
    $user: user,
    $today: now.toISOString().slice(0, 10),
    $now: now.toISOString(),
  }
}
export const resolve = (vars: Bag, v: string) =>
  v.startsWith('$') ? vars[v] : v
export function matches(
  p: Graph,
  c: SourceInfo[],
  n: Step,
  vars: Bag,
  changed: string[],
) {
  if (!n.rules.length) return true
  const kinds = refs(p, c, n)
  const groups = new Map<number, boolean[]>()
  for (const r of n.rules) {
    const a = groups.get(r.group) ?? []
    a.push(
      !!evaluate(
        r,
        vars[r.left],
        resolve(vars, r.right),
        kinds.get(r.left)!,
        changed,
      ),
    )
    groups.set(r.group, a)
  }
  return n.mode === 'AND'
    ? [...groups.values()].some((g) => g.every(Boolean))
    : [...groups.values()].every((g) => g.some(Boolean))
}
export async function record(
  tx: Tx,
  target: string,
  key: string,
): Promise<Bag> {
  const where = { id: id.parse(key) }
  if (native(target))
    return JSON.parse(
      JSON.stringify(await table(tx, target).findUniqueOrThrow({ where })),
    )
  return (
    await tx.crmRecord.findFirstOrThrow({
      where: { ...where, objectId: target, object: { enabled: true } },
    })
  ).values as Bag
}
export async function enqueueRecord(
  tx: Tx,
  ctx: Context,
  target: string,
  key: string,
  data: unknown,
  old?: unknown,
) {
  const list = await tx.flow.findMany({
    where: { target, type: 'RECORD', active: { not: null }, deletedAt: null },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  })
  if (!list.length) return
  const row: Bag = JSON.parse(JSON.stringify(data)),
    before = old ? JSON.parse(JSON.stringify(old)) : null
  const event = old ? 'UPDATE' : 'CREATE',
    c = await catalog(tx)
  for (const f of list) {
    const p = f.versions[0].definition as unknown as Graph
    if (p.event !== 'BOTH' && p.event !== event) continue
    const keys = c.find((o) => o.id === target)?.fields.map((f) => f.key) ?? []
    const changed = keys.filter(
      (k) => before && JSON.stringify(row[k]) !== JSON.stringify(before[k]),
    )
    const references = new Set(
      p.nodes.flatMap((n) => [
        n.value,
        ...n.values.map((v) => v.value),
        ...n.rules.flatMap((r) => [r.left, r.right]),
      ]),
    )
    const snapshot = Object.fromEntries(
      keys
        .filter((k) => references.has('$record.' + k))
        .map((k) => [k, row[k] ?? null]),
    )
    let invalidEntry = false
    try {
      if (
        !matches(
          p,
          c,
          p.nodes.find((n) => n.kind === 'Start')!,
          variables(snapshot, key, ctx.actor.id),
          changed,
        )
      )
        continue
    } catch {
      invalidEntry = true
    }
    await tx.flowExecution.createMany({
      skipDuplicates: true,
      data: [
        {
          flowId: f.id,
          version: f.active!,
          actorId: ctx.actor.id,
          event,
          eventKey: ctx.requestId + ':' + target + ':' + key,
          recordId: key,
          payload: { snapshot, changed, invalidEntry },
          steps: [],
        },
      ],
    })
  }
}
