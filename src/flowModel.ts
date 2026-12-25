import type { z } from 'zod'
import type { schema } from '../server/flowSchema'
export const types = ['RECORD', 'SCHEDULED', 'MANUAL', 'SCREEN'] as const
export const elements = [
  'Start',
  'Decision',
  'Assignment',
  'Get Record',
  'Create Record',
  'Update Record',
  'Assign Owner',
  'Create Task',
  'Notification',
  'Email',
  'Screen',
  'Failure',
  'End',
] as const
export const operators = [
  'Equals',
  'Not Equals',
  'Contains',
  'Does Not Contain',
  'Starts With',
  'Ends With',
  'Is Empty',
  'Is Not Empty',
  'Greater Than',
  'Less Than',
  'Greater Than or Equal',
  'Less Than or Equal',
  'In',
  'Not In',
  'Changed',
] as const
export const inputs = [
  'Text',
  'Number',
  'Date',
  'Dropdown',
  'Checkbox',
] as const
export type Graph = z.infer<typeof schema>
export type Step = Graph['nodes'][number]
export type Test = Step['rules'][number]
export type SourceInfo = {
  id: string
  name: string
  fields: {
    key: string
    label: string
    kind: string
    options: string[]
    required: boolean
  }[]
}
export type Prompt = {
  key: string
  title: string
  kind: (typeof inputs)[number]
  choices: string[]
  required: boolean
}
export type Run = {
  id: string
  event: string
  recordId: string
  version: number
  state: string
  startedAt: string | null
  queuedAt: string
  endedAt: string | null
  retries: number
  reason: string | null
  steps: string[]
}
export type FlowRow = {
  id: string
  name: string
  type: Graph['type']
  target: string
  draft: Graph
  active: number | null
  version: number
  creator: { name: string }
  updatedAt: string
  last?: Run
  schedule?: { nextAt: string | null }
}
export function step(kind: Step['kind'], x = 60, y = 60): Step {
  return {
    id: crypto.randomUUID(),
    kind,
    title: kind,
    x,
    y,
    next: '',
    otherwise: '',
    mode: 'AND',
    rules: [],
    key: '',
    value: '',
    source: '',
    field: '',
    values: [],
    input: 'Text',
    choices: [],
    required: true,
  }
}
export function emptyGraph(): Graph {
  const a = step('Start'),
    b = step('End', 60, 320)
  a.next = b.id
  return {
    name: '',
    type: 'RECORD',
    target: 'leads',
    event: 'CREATE',
    editors: false,
    startAt: '',
    minutes: 0,
    nodes: [a, b],
  }
}
export const actions = [
  'Create Record',
  'Update Record',
  'Assign Owner',
  'Create Task',
  'Notification',
  'Email',
]
export const terminal = (kind: string) => kind === 'End' || kind === 'Failure'
export const ordered = [
  'Number',
  'Decimal',
  'Currency',
  'Percent',
  'Date',
  'DateTime',
]
export function allowedOps(kind: string, changed: boolean) {
  return operators.filter((_, i) =>
    i === 14
      ? changed
      : i >= 8 && i <= 11
        ? ordered.includes(kind)
        : i >= 2 && i <= 5
          ? !ordered.includes(kind) && kind !== 'Checkbox'
          : true,
  )
}
