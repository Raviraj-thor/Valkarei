import type { z } from 'zod'
import type { definition } from '../server/builderSchema'
export const containers = [
  'Single Column',
  'Two Columns',
  'Three Columns',
  'Tabs',
  'Accordion',
  'Section',
  'Vertical',
  'Horizontal',
  'Card',
] as const
export const recordTypes = [
  'Record Header',
  'Record Details',
  'Record Summary',
  'Related Lists',
  'Activity Timeline',
  'Contacts Panel',
  'Lead Information',
  'Account Information',
  'Opportunity Information',
] as const
export const dataTypes = [
  'Record List',
  'Data Table',
  'Record Counter',
  'KPI Card',
  'Search Panel',
  'Filter Panel',
  'Recent Records',
  'Flow Inbox',
  'Record Selector',
] as const
export const charts = [
  'Bar Chart',
  'Line Chart',
  'Pie Chart',
  'Donut Chart',
  'Metric Card',
  'Pipeline Summary',
  'Lead Status Summary',
  'Opportunity Forecast',
] as const
export const blockTypes = [
  ...containers,
  ...recordTypes,
  ...dataTypes,
  ...charts,
  'Text',
] as const
export type BlockType = (typeof blockTypes)[number]
export type Blueprint = z.infer<typeof definition>
export type Block = Blueprint['blocks'][number]
export type Source = {
  id: string
  name: string
  searchable: boolean
  fields: { key: string; label: string; options: string[] }[]
  links: { id: string; target: string; label: string }[]
}
export type Live = { id: string; slot: string; page: Blueprint }
export type Saved = {
  id: string
  version: number
  updatedAt: string
  modifier: { name: string }
  draft: Blueprint
  slot: string | null
  liveVersion: number | null
  releases: { version: number; activatedAt: string }[]
}
export const group = (type: string) => containers.some((c) => c === type)
export const collectionTypes = [
  'Data Table',
  'Record List',
  'Record Counter',
  'KPI Card',
  'Search Panel',
  'Filter Panel',
  'Record Selector',
  'Related Lists',
  'Contacts Panel',
]
export const tableTypes = [
  'Data Table',
  'Record List',
  'Search Panel',
  'Filter Panel',
  'Related Lists',
  'Contacts Panel',
]
export const chartTypes = [
  'Bar Chart',
  'Line Chart',
  'Pie Chart',
  'Donut Chart',
]
export const restrictions: Record<string, string> = {
  'Contacts Panel': 'accounts',
  'Lead Information': 'leads',
  'Account Information': 'accounts',
  'Opportunity Information': 'opportunities',
}
export function supports(
  page: Pick<Blueprint, 'kind' | 'target'>,
  type: BlockType,
) {
  return (
    !recordTypes.some((t) => t === type) ||
    (page.kind === 'RECORD' &&
      (!restrictions[type] || restrictions[type] === page.target))
  )
}
export function descendants(nodes: Block[], id: string) {
  const ids = new Set([id])
  for (let n = 0; n < nodes.length; n++) {
    const count = ids.size
    for (const b of nodes) if (ids.has(b.parent)) ids.add(b.id)
    if (count === ids.size) break
  }
  return ids
}
export function makeBlock(
  type: BlockType,
  parent: string,
  source: string,
): Block {
  return {
    id: crypto.randomUUID(),
    type,
    parent,
    title: type,
    source: collectionTypes.includes(type) ? source : '',
    columns: [],
    sort: 'updatedAt',
    order: 'desc',
    filter: '',
    value: '',
    query: '',
    limit: 5,
    aggregate: 'count',
    compact: false,
    relation: '',
    width: 1,
    height: 0,
    tone: 'Plain',
    visibility: 'All',
    breakdown: 'status',
    metric: 'open',
    text: '',
  }
}
