import { z } from 'zod'
import { Prisma, type CustomField } from '@prisma/client'
import { types, choice, canUnique, type Value } from '../src/customTypes'
import { RecordError } from './records'
const reserved = new Set(
  'lead leads account accounts contact contacts opportunity opportunities task tasks campaign campaigns cases case calendar reports report dashboards dashboard usermanagement user users role roles permission permissions session sessions audit auditlog auditlogs settings admin configuration home setup api login logout auth objects object objectmanager custom customobjects customobject customfield crmrecord records record owner ownerid name id values fields field createdat updatedat deletedat createdby updatedby objectid password passwordhash token secret constructor prototype tostring valueof hasownproperty appbuilder formbuilder flowbuilder'.split(
    ' ',
  ),
)
export const key = z
  .string()
  .trim()
  .regex(
    /^[a-zA-Z][a-zA-Z0-9_]{0,47}$/,
    'Use a letter followed by letters, numbers or underscores (48 maximum).',
  )
  .toLowerCase()
  .refine((v) => !reserved.has(v.replaceAll('_', '')), 'Reserved API name.')
const text = z.string().trim().min(1).max(80)
const description = z.string().trim().max(1000)
export const objectInput = z.strictObject({
  key,
  label: text,
  plural: text,
  description: description.default(''),
  nameLabel: text.default('Name'),
  nameType: z.enum(['Text', 'Auto Number']).default('Text'),
  enabled: z.boolean().default(true),
  navigation: z.boolean().default(true),
  searchable: z.boolean().default(true),
  reports: z.boolean().default(false),
})
export const objectPatch = objectInput
  .omit({ key: true, nameType: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0)
const value = z
  .union([
    z.string().max(32000),
    z.boolean(),
    z.number(),
    z.array(z.string().max(100)).max(100),
  ])
  .nullable()
export const recordInput = z.strictObject({
  links: z
    .record(
      z.string().regex(/^[a-z][a-z0-9_]{0,47}$/),
      z.string().cuid().nullable(),
    )
    .default({}),
  values: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,47}$/), value),
})
export const fieldInput = z.strictObject({
  key,
  label: text,
  description: description.default(''),
  help: z.string().trim().max(500).default(''),
  kind: z.enum(types),
  required: z.boolean().default(false),
  unique: z.boolean().default(false),
  visible: z.boolean().default(true),
  enabled: z.boolean().default(true),
  searchable: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
  defaultValue: value.default(null),
})
export const fieldPatch = fieldInput
  .omit({ key: true, kind: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0)
type Rule = Pick<CustomField, 'label' | 'kind' | 'options' | 'required'>
export function normalize(field: Rule, raw: unknown): Value {
  const { kind, options, label } = field
  if (
    raw == null ||
    (typeof raw === 'string' && !raw.trim()) ||
    (Array.isArray(raw) && !raw.length)
  ) {
    if (field.required) throw new RecordError(label + ' is required.')
    return null
  }
  const validators: Record<string, z.ZodType> = {
    Text: z.string().trim().max(255),
    'Text Area': z.string().trim().max(2000),
    'Long Text Area': z.string().trim().max(32000),
    Email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    Phone: z
      .string()
      .trim()
      .regex(/^\+?[\d ().-]{5,32}$/)
      .refine((p) => p.replace(/\D/g, '').length >= 5),
    URL: z.url({ protocol: /^https?$/ }).max(2048),
    Number: z.number().int().safe(),
    Decimal: z.number().max(1e14).min(-1e14),
    Currency: z
      .number()
      .max(1e12)
      .min(-1e12)
      .refine((n) => new Prisma.Decimal(n).decimalPlaces() <= 2),
    Percent: z.number().min(0).max(100),
    Checkbox: z.boolean(),
    Date: z.iso.date(),
    DateTime: z.iso
      .datetime({ offset: true })
      .transform((v) => new Date(v).toISOString()),
    Picklist: z.string().refine((v) => options.includes(v)),
    'Multi-Select Picklist': z
      .array(z.string())
      .refine(
        (a) =>
          a.every((v) => options.includes(v)) && new Set(a).size === a.length,
      ),
    'Auto Number': z.string().regex(/^\d+$/),
  }
  if (typeof raw === 'string' && raw.includes('\0'))
    throw new RecordError('Invalid character in ' + label)
  const parsed = validators[kind]?.safeParse(raw)
  if (!parsed?.success)
    throw new RecordError('Invalid ' + kind + ' value for ' + label + '.')
  return parsed.data as Value
}
export function checkField(
  f: Rule & { unique: boolean; visible: boolean; defaultValue: unknown },
) {
  if (
    choice(f.kind) !== Boolean(f.options.length) ||
    new Set(f.options.map((x) => x.toLowerCase())).size !== f.options.length
  )
    throw new RecordError(
      'Choose distinct, nonempty options for picklists only.',
    )
  if (f.unique && !canUnique(f.kind))
    throw new RecordError('This field type cannot be unique.')
  if (f.kind === 'Auto Number' && f.defaultValue != null)
    throw new RecordError('Auto numbers are generated by the server.')
  const initial = normalize({ ...f, required: false }, f.defaultValue)
  if (!f.visible && f.required && initial === null && f.kind !== 'Auto Number')
    throw new RecordError('A hidden required field needs a default.')
  if (!f.visible && f.unique && initial !== null)
    throw new RecordError('A hidden default cannot be unique.')
  return initial ?? Prisma.DbNull
}
