import { kinds, type Module } from './crmFields'
export const native = (key: string): key is Module =>
  kinds.some((m) => m === key)
export const collection = (key: string) =>
  native(key) ? key : 'custom/' + key + '/records'
export const route = (key: string) =>
  native(key) ? '/' + key : '/custom/' + key
export type Relation = {
  id: string
  key: string
  label: string
  sourceId: string
  target: string
  targetLabel: string
  kind: 'LOOKUP' | 'MASTER_DETAIL'
  required: boolean
  multiple: boolean
  enabled: boolean
  policy: 'RESTRICT' | 'SET_NULL'
  count: number
  builtin?: boolean
}
export type Reference = { id: string; name: string }
export const builtins = [
  ['contacts', 'accounts', 'accountId', 'Account'],
  ['opportunities', 'accounts', 'accountId', 'Account'],
  ['opportunities', 'contacts', 'primaryContactId', 'Primary Contact'],
  ['leads', 'accounts', 'convertedAccountId', 'Converted Account'],
  ['leads', 'contacts', 'convertedContactId', 'Converted Contact'],
  ['leads', 'opportunities', 'convertedOpportunityId', 'Converted Opportunity'],
] as const
