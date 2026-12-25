export type FieldInfo = {
  key: string
  label: string
  kind: string
  required: boolean
}
export type Placement = {
  key: string
  label: string
  required: boolean
  readOnly: boolean
  visible: boolean
  column: number
}
export type Section = { title: string; columns: number; fields: Placement[] }
export type Layout = {
  id: string
  objectKey: string
  name: string
  active: boolean
  defaultFor: string | null
  version: number
  createdAt: string
  updatedAt: string
  sections: Section[]
}

export function placement(f: FieldInfo, column = 1): Placement {
  return {
    key: f.key,
    label: '',
    required: f.required,
    readOnly: f.kind === 'Auto Number',
    visible: true,
    column,
  }
}
