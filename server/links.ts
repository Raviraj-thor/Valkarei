import { Prisma, type RecordLink, type Relationship } from '@prisma/client'
import { native, type Reference } from '../src/relations'
import { singular } from '../src/crmFields'
import { audit } from './security'
import { table, title, RecordError, type Tx, type Context } from './records'
const columns = {
  leads: 'leadId',
  accounts: 'accountId',
  contacts: 'contactId',
  opportunities: 'opportunityId',
} as const
export const column = (key: string) => (native(key) ? columns[key] : 'parentId')
const targetOf = (r: RecordLink) =>
  r.parentId || r.leadId || r.accountId || r.contactId || r.opportunityId
export async function reference(
  tx: Tx,
  target: string,
  key: string,
): Promise<Reference> {
  if (native(target)) {
    const row = await table(tx, target).findUniqueOrThrow({
      where: { id: key },
    })
    return { id: key, name: title(row) }
  }
  const row = await tx.crmRecord.findUniqueOrThrow({
    where: { id: key, objectId: target, object: { enabled: true } },
    select: { values: true },
  })
  return { id: key, name: String((row.values as Prisma.JsonObject).name) }
}
export async function definitions(tx: Tx, sourceId: string, admin = false) {
  const rows = await tx.relationship.findMany({
    where: {
      sourceId,
      ...(admin
        ? {}
        : {
            enabled: true,
            OR: [{ targetId: null }, { targetObject: { enabled: true } }],
          }),
    },
    include: {
      targetObject: { select: { plural: true } },
      _count: { select: { links: true } },
    },
    orderBy: { createdAt: 'asc' },
  })
  return rows.map(({ targetObject, _count, ...r }) => ({
    ...r,
    count: _count.links,
    targetLabel: native(r.target) ? singular[r.target] : targetObject?.plural,
  }))
}
export async function references(tx: Tx, childId: string) {
  const rows = await tx.recordLink.findMany({
    where: {
      childId,
      relationship: {
        enabled: true,
        OR: [{ targetId: null }, { targetObject: { enabled: true } }],
      },
    },
    include: { relationship: true },
  })
  const links: Record<string, Reference> = {}
  for (const r of rows)
    links[r.relationship.key] = await reference(
      tx,
      r.relationship.target,
      targetOf(r)!,
    )
  return links
}
async function log(
  tx: Tx,
  ctx: Context,
  r: Relationship,
  childId: string,
  before: string | null,
  after: string | null,
) {
  await audit(tx, ctx.requestId, ctx.actor, {
    module: r.sourceId,
    action: 'UPDATE',
    recordId: childId,
    changeSummary:
      (after ? (before ? 'Changed ' : 'Linked ') : 'Cleared ') +
      r.label +
      ' (' +
      r.key +
      ')',
    beforeValues: { relationshipId: r.id, targetId: before },
    afterValues: { relationshipId: r.id, targetId: after },
  })
}
export async function syncLinks(
  tx: Tx,
  ctx: Context,
  sourceId: string,
  childId: string,
  changes: Record<string, string | null>,
) {
  const defs = await definitions(tx, sourceId)
  if (Object.keys(changes).some((k) => !defs.some((r) => r.key === k)))
    throw new RecordError('Unknown or disabled relationship.')
  for (const r of defs) {
    const relationshipId = r.id
    const where = { relationshipId_childId: { relationshipId, childId } }
    const prev = await tx.recordLink.findUnique({ where })
    const before = prev ? targetOf(prev) : null
    const after = Object.hasOwn(changes, r.key) ? changes[r.key] : before
    if (!after && r.required) throw new RecordError(r.label + ' is required.')
    if (before === after) continue
    if (after) {
      await reference(tx, r.target, after)
      const link = { [column(r.target)]: after }
      if (
        !r.multiple &&
        (await tx.recordLink.count({ where: { relationshipId, ...link } }))
      )
        throw new RecordError(r.label + ' already has a linked record.', 409)
      await tx.recordLink.upsert({
        where,
        create: { relationshipId, childId, ...link },
        update: link,
      })
    } else await tx.recordLink.delete({ where })
    await log(tx, ctx, r, childId, before, after)
  }
}
export async function beforeDelete(
  tx: Tx,
  ctx: Context,
  target: string,
  key: string,
) {
  const rows = await tx.recordLink.findMany({
    where: { [column(target)]: key, relationship: { target } },
    include: { relationship: true },
  })
  if (
    rows.some(
      (x) => x.relationship.policy !== 'SET_NULL' || x.relationship.required,
    )
  )
    throw new RecordError(
      'Referenced by a protected relationship. Reassign or remove child links first.',
      409,
    )
  for (const link of rows) {
    await tx.recordLink.delete({
      where: {
        relationshipId_childId: {
          relationshipId: link.relationshipId,
          childId: link.childId,
        },
      },
    })
    await tx.crmRecord.update({
      where: { id: link.childId },
      data: { updatedAt: new Date() },
    })
    await log(tx, ctx, link.relationship, link.childId, key, null)
  }
  if (!native(target)) {
    const outgoing = await tx.recordLink.findMany({
      where: { childId: key },
      include: { relationship: true },
    })
    for (const link of outgoing)
      await log(tx, ctx, link.relationship, key, targetOf(link), null)
  }
}
export async function relationshipFilter(
  tx: Tx,
  sourceId: string,
  relation?: string,
  related?: string,
) {
  if (!relation && !related) return Prisma.empty
  const def = (await definitions(tx, sourceId)).find((r) => r.id === relation)
  if (!def || !related)
    throw new RecordError('Choose a valid relationship and record.')
  await reference(tx, def.target, related)
  const cols = {
    leadId: Prisma.sql`"leadId"`,
    accountId: Prisma.sql`"accountId"`,
    contactId: Prisma.sql`"contactId"`,
    opportunityId: Prisma.sql`"opportunityId"`,
    parentId: Prisma.sql`"parentId"`,
  }
  return Prisma.sql`EXISTS (SELECT 1 FROM "RecordLink" l WHERE l."childId"=r.id AND l."relationshipId"=${def.id} AND l.${cols[column(def.target)]}=${related})`
}
export const relatedName = (query: string) => Prisma.sql`EXISTS (
SELECT 1 FROM "RecordLink" l JOIN "Relationship" d ON d.id=l."relationshipId" AND d.enabled
LEFT JOIN "Account" a ON a.id=l."accountId"
LEFT JOIN "Contact" c ON c.id=l."contactId"
LEFT JOIN "Lead" p ON p.id=l."leadId"
LEFT JOIN "Opportunity" o ON o.id=l."opportunityId"
LEFT JOIN "CrmRecord" t ON t.id=l."parentId"
LEFT JOIN "CustomObject" m ON t."objectId"=m.id
WHERE l."childId"=r.id AND (d."targetId" IS NULL OR (m.enabled AND m.searchable))
AND strpos(lower(concat_ws(' ',a.name,c."firstName",c."lastName",p."firstName",p."lastName",o.name,t."values"->>'name')),lower(${query}))>0)`
