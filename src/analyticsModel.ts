import type { z } from 'zod'
import type { definition, board, rule } from '../server/reportQuery'
export const charts = ['Bar', 'Line', 'Pie', 'Donut', 'Area'] as const
export const formats = ['Tabular', 'Summary', 'Matrix', 'Joined'] as const
export const metrics = [
  'Count',
  'Sum',
  'Average',
  'Minimum',
  'Maximum',
] as const
export const audiences = [
  'ADMIN',
  'EDITOR',
  'VIEWER',
  'All',
  'Private',
] as const
export const categories = [
  'CRM Home',
  'Sales',
  'Lead',
  'Opportunity',
  'Custom',
] as const
export const widgets = [
  'KPI',
  'Report Table',
  ...charts,
  'Metric Summary',
  'Funnel',
  'Recent Records',
  'Record Count',
  'Pipeline Summary',
  'Lead Conversion Summary',
] as const
export const periods = [
  'Today',
  'Yesterday',
  'This Week',
  'Last Week',
  'This Month',
  'Last Month',
  'This Quarter',
  'Last Quarter',
  'This Year',
  'Last Year',
  'Custom Range',
] as const
export type Plan = z.infer<typeof definition>
export type Board = z.infer<typeof board>
export type Widget = Board['widgets'][number]
export type Rule = z.infer<typeof rule>
export type Source = {
  id: string
  name: string
  fields: { key: string; label: string; kind: string }[]
}
export type Meta = {
  id: string
  version: number
  creator: { name: string; id: string }
  modifier: { name: string }
  createdAt: string
  updatedAt: string
}
export type Report = Meta & { definition: Plan; views: { viewedAt: string }[] }
export type SavedBoard = Board & Meta
export type Result = {
  headers: string[]
  rows: (string | number)[][]
  count: number
  total: number | null
  length: number
  points: { label: string; series: string; value: number }[]
  truncated: boolean
  metric: string
}
export const newPlan = (): Plan => ({
  name: '',
  description: '',
  target: 'leads',
  format: 'Tabular',
  audience: 'Private',
  columns: ['lastName', 'company', 'status'],
  rules: [],
  mode: 'AND',
  group: '',
  secondary: '',
  metric: 'Count',
  measure: '',
  sort: 'createdAt',
  descending: true,
  chart: 'None',
  title: '',
  legend: true,
})
export const newBoard = (): Board => ({
  name: '',
  kind: 'Custom',
  audience: 'ADMIN',
  active: false,
  default: false,
  widgets: [],
})
