import { z } from 'zod'
import {
  blockTypes,
  collectionTypes,
  group,
  supports,
  type Blueprint,
  type Source,
} from '../src/builderModel'
import { fields, kinds, label, optionsFor } from '../src/crmFields'
import { builtins } from '../src/relations'
import { RecordError, type Tx } from './records'
const key = z.string().max(60)
const title = z.string().trim().min(1).max(90)
const block = z.strictObject({
  id: z.uuid(),
  type: z.enum(blockTypes),
  title,
  parent: z.union([z.uuid(), z.literal('')]),
  source: key,
  columns: z.array(key).max(12),
  sort: key,
  order: z.enum(['asc', 'desc']),
  filter: key,
  value: z.string().max(100),
  query: z.string().trim().max(120),
  limit: z.number().int().min(1).max(50),
  relation: key,
  width: z.number().int().min(1).max(3),
  aggregate: z.enum(['count', 'amount', 'expectedRevenue']).default('count'),
  compact: z.boolean().default(false),
  height: z.number().int().min(0).max(800),
  tone: z.enum(['Plain', 'Blue', 'Mint', 'Sand']),
  visibility: z.enum(['All', 'Admin', 'Writers']),
  breakdown: z.enum(['status', 'stage']),
  metric: z.enum(['open', 'won', 'weighted']),
  text: z.string().max(2500),
})
export const definition = z.strictObject({
  name: title,
  kind: z.enum(['APP', 'HOME', 'LIST', 'RECORD']),
  target: key,
  audience: z.enum(['All', 'Admin', 'Users']),
  blocks: z.array(block).max(70),
})
export async function sources(tx: Tx): Promise<Source[]> {
  const custom = await tx.customObject.findMany({
    where: { enabled: true },
    select: {
      id: true,
      plural: true,
      searchable: true,
      fields: {
        where: { enabled: true, visible: true },
        select: {
          label: true,
          key: true,
          kind: true,
          options: true,
          searchable: true,
        },
      },
      outgoing: {
        where: {
          enabled: true,
          OR: [{ targetId: null }, { targetObject: { enabled: true } }],
        },
        select: { id: true, target: true, label: true },
      },
    },
  })
  return [
    ...kinds.map((m) => ({
      id: m,
      name: label(m),
      searchable: true,
      fields: fields[m].map((key) => ({
        key,
        label: label(key),
        options: optionsFor(m, key) || [],
      })),
      links: builtins
        .filter(([src, , ,], i) => src === m && i < 3)
        .map(([, target, id, label]) => ({ id, target, label })),
    })),
    ...custom.map((o) => ({
      id: o.id,
      name: o.plural,
      searchable: o.searchable && o.fields.some((f) => f.searchable),
      fields: o.fields.map((f) => ({
        key: f.key,
        label: f.label,
        options: f.kind === 'Checkbox' ? ['true', 'false'] : f.options,
      })),
      links: o.outgoing,
    })),
  ]
}
export function validatePage(p: Blueprint, catalog: Source[], publish = false) {
  const fail = (s: string): never => {
    throw new RecordError(s)
  }
  const attached = p.kind === 'RECORD' || p.kind === 'LIST'
  if (attached ? !catalog.some((o) => o.id === p.target) : !!p.target)
    fail('Select a valid page object.')
  if (!['HOME', 'APP'].includes(p.kind) && p.audience !== 'All')
    fail('Object pages are shared.')
  const nodes = new Map(p.blocks.map((b) => [b.id, b]))
  if (nodes.size !== p.blocks.length) fail('Component IDs must be unique.')
  for (const b of p.blocks) {
    let parent = b.parent
    for (let depth = 0; parent; depth++) {
      const node = nodes.get(parent)
      if (!node || !group(node.type) || depth >= 5)
        throw new RecordError(
          'Invalid container, cycle or nesting beyond six levels.',
        )
      parent = node.parent
    }
    if (!supports(p, b.type))
      fail('Component needs a compatible record context.')
    if (publish && group(b.type) && !p.blocks.some((c) => c.parent === b.id))
      fail('Add content to ' + b.title + '.')
    if (publish && b.type === 'Text' && !b.text.trim())
      fail('Enter text for ' + b.title + '.')
    if (
      b.aggregate !== 'count' &&
      (b.type !== 'KPI Card' || b.source !== 'opportunities')
    )
      fail('Select opportunities for monetary totals.')
    if (publish && b.type === 'Filter Panel' && !b.filter)
      fail('Choose a filter for ' + b.title + '.')
    const src = catalog.find((o) => o.id === b.source)
    if (!collectionTypes.includes(b.type)) {
      if (
        b.source ||
        b.columns.length ||
        b.relation ||
        b.filter ||
        b.query ||
        b.value ||
        b.sort !== 'updatedAt'
      )
        fail('Unexpected data configuration.')
      continue
    }
    if (!src)
      throw new RecordError('Select a valid source for ' + b.title + '.')
    if (
      b.type === 'Contacts Panel' &&
      (src.id !== 'contacts' || b.relation !== 'accountId')
    )
      fail('Invalid contact association.')
    if (
      ['Related Lists', 'Contacts Panel'].includes(b.type)
        ? !src.links.some((r) => r.target === p.target && r.id === b.relation)
        : !!b.relation
    )
      fail('Choose a valid relationship.')
    if (
      new Set(b.columns).size !== b.columns.length ||
      b.columns.some((k) => !src.fields.some((f) => f.key === k)) ||
      (b.sort !== 'updatedAt' && !src.fields.some((f) => f.key === b.sort))
    )
      fail('Invalid column or sort field.')
    if (
      b.filter
        ? !src.fields.some(
            (f) => f.key === b.filter && f.options.includes(b.value),
          )
        : !!b.value
    )
      fail('Select a valid filter.')
    if ((b.query || b.type === 'Search Panel') && !src.searchable)
      fail('Search is disabled for this source.')
  }
  if (publish) {
    if (!p.blocks.length) fail('Add a component before activating.')
    if (
      p.kind === 'LIST' &&
      !p.blocks.some(
        (b) =>
          b.source === p.target &&
          [
            'Record List',
            'Data Table',
            'Search Panel',
            'Filter Panel',
          ].includes(b.type),
      )
    )
      fail('Include a list for the assigned object.')
  }
  return p
}
