import type { Relation, Reference } from './relations'
export const types = [
  'Text',
  'Text Area',
  'Long Text Area',
  'Email',
  'Phone',
  'URL',
  'Number',
  'Decimal',
  'Currency',
  'Percent',
  'Checkbox',
  'Date',
  'DateTime',
  'Picklist',
  'Multi-Select Picklist',
  'Auto Number',
] as const
export type Kind = (typeof types)[number]
export type Value = string | number | boolean | string[] | null
export type Values = Record<string, Value>
export const isNumeric = (kind: string) =>
  ['Number', 'Decimal', 'Currency', 'Percent'].includes(kind)
export const choice = (kind: string) => kind.endsWith('Picklist')
export const canUnique = (kind: string) =>
  ![
    'Checkbox',
    'Multi-Select Picklist',
    'Text Area',
    'Long Text Area',
  ].includes(kind)
export type Field = {
  id: string
  key: string
  label: string
  kind: Kind
  description: string
  help: string
  required: boolean
  visible: boolean
  enabled: boolean
  unique: boolean
  searchable: boolean
  defaultValue: Value
  options: string[]
}
export type Definition = {
  relationships: Relation[]
  id: string
  key: string
  label: string
  plural: string
  description: string
  navigation: boolean
  enabled: boolean
  searchable: boolean
  reports: boolean
  standard?: boolean
  fields: Field[]
  createdAt?: string
  updatedAt?: string
  _count: { records: number }
}
export type CustomRow = {
  links: Record<string, Reference>
  id: string
  values: Values
  createdAt: string
  updatedAt: string
  owner: { name: string }
}
export function suggest(label: string) {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48)
}
