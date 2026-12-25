import { z } from 'zod'
import { Prisma } from '@prisma/client'
import {
  fields,
  optionsFor,
  mandatory,
  label,
  type Module,
} from '../src/crmFields'
import { audit, type Actor } from './security'

export type Tx = Prisma.TransactionClient
export type Context = { actor: Actor; requestId: string }
export class RecordError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}
export const id = z.string().cuid()
const text = z.string().trim().min(1).max(200)
export const money = z
  .number()
  .min(0)
  .max(99999999999999.99)
  .refine((n) => new Prisma.Decimal(n).decimalPlaces() <= 2)
export const percent = z.number().int().min(0).max(100)
export const revenue = (amount: Prisma.Decimal.Value, probability: number) =>
  new Prisma.Decimal(amount).mul(probability).div(100).toDecimalPlaces(2)
const types: Record<string, z.ZodType> = {
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  website: z.url({ protocol: /^https?$/ }).max(512),
  amount: money,
  annualRevenue: money,
  probability: percent,
  numberOfEmployees: z.number().int().min(0).max(2147483647),
  closeDate: z.iso.date().transform((d) => new Date(d + 'T00:00:00Z')),
  accountId: id,
  primaryContactId: id,
  description: z.string().trim().max(3000),
}
export function bodySchema(m: Module, edit: boolean) {
  const shape: Record<string, z.ZodType> = { ownerId: id.optional() }
  for (const key of fields[m]) {
    const opts = optionsFor(m, key)
    let type = opts
      ? z.enum(opts.filter((v) => v !== 'Converted'))
      : types[key] || text
    if (!mandatory.includes(key)) type = type.nullish()
    else if (edit || !['name', 'lastName', 'company'].includes(key))
      type = type.optional()
    shape[key] = type
  }
  return z.strictObject(shape).refine((v) => !edit || Object.keys(v).length > 0)
}
export type Row = {
  id: string
  name?: string
  firstName?: string | null
  lastName?: string
  ownerId: string
  amount?: Prisma.Decimal
  probability?: number
  status?: string
  accountId?: string | null
  primaryContactId?: string | null
}
export const title = (r: Row) =>
  r.name || [r.firstName, r.lastName].filter(Boolean).join(' ')
function associationIds(row: Row) {
  const values: Record<string, string | null> = {}
  for (const k of [
    'accountId',
    'primaryContactId',
    'convertedAccountId',
    'convertedContactId',
    'convertedOpportunityId',
  ]) {
    if (Object.hasOwn(row, k)) values[k] = Reflect.get(row, k) ?? null
  }
  return Object.keys(values).length ? values : undefined
}
export async function log(
  tx: Tx,
  ctx: Context,
  module: Module,
  row: Row,
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'LEAD_CONVERSION',
  summary: string,
  prior?: Row | null,
) {
  await audit(tx, ctx.requestId, ctx.actor, {
    module,
    action,
    recordId: row.id,
    recordName: title(row),
    changeSummary: summary,
    beforeValues: prior
      ? associationIds(prior)
      : action === 'DELETE'
        ? associationIds(row)
        : undefined,
    afterValues: action !== 'DELETE' ? associationIds(row) : undefined,
  })
}
// Only internal, validated field names and data reach these shared delegate methods.
type Delegate = {
  findMany(args: object): Promise<Row[]>
  count(args: object): Promise<number>
  findUniqueOrThrow(args: object): Promise<Row>
  create(args: object): Promise<Row>
  update(args: object): Promise<Row>
  delete(args: object): Promise<Row>
}
export function table(tx: Tx, m: Module): Delegate {
  return {
    leads: tx.lead,
    accounts: tx.account,
    contacts: tx.contact,
    opportunities: tx.opportunity,
  }[m] as unknown as Delegate
}
export const owner = { select: { id: true, name: true } }
export const details = {
  leads: {
    convertedAccount: true,
    convertedContact: true,
    convertedOpportunity: true,
  },
  contacts: { account: true, opportunities: { take: 10 } },
  accounts: { contacts: { take: 10 }, opportunities: { take: 10 } },
  opportunities: { account: true, primaryContact: true },
}
export async function save(
  tx: Tx,
  ctx: Context,
  m: Module,
  data: Record<string, unknown>,
  key?: string,
) {
  const model = table(tx, m)
  const old = key ? await model.findUniqueOrThrow({ where: { id: key } }) : null
  if (old?.status === 'Converted')
    throw new RecordError('Converted leads are read-only.', 409)
  if (data.ownerId !== undefined) {
    if (ctx.actor.role.name !== 'ADMIN')
      throw new RecordError('Only administrators can assign owners.', 403)
    if (
      !(await tx.user.count({
        where: { id: id.parse(data.ownerId), isActive: true },
      }))
    )
      throw new RecordError('Choose an active owner.')
  } else if (!key) data.ownerId = ctx.actor.id
  const accountId =
    data.accountId === undefined ? old?.accountId : data.accountId
  if (
    accountId &&
    !(await tx.account.count({ where: { id: id.parse(accountId) } }))
  )
    throw new RecordError('Account unavailable.')
  if (
    m === 'contacts' &&
    key &&
    data.accountId !== undefined &&
    data.accountId !== old?.accountId
  ) {
    if (
      (await tx.lead.count({ where: { convertedContactId: key } })) ||
      (await tx.opportunity.count({
        where: {
          primaryContactId: key,
          accountId: { not: null },
          NOT: { accountId: data.accountId as string | null },
        },
      }))
    )
      throw new RecordError(
        'This contact is linked to a conversion or deal at another account.',
        409,
      )
  }
  if (m === 'opportunities') {
    const contactId =
      data.primaryContactId === undefined
        ? old?.primaryContactId
        : data.primaryContactId
    if (contactId) {
      const contact = await tx.contact.findUnique({
        where: { id: id.parse(contactId) },
      })
      if (
        !contact ||
        (accountId && contact.accountId && contact.accountId !== accountId)
      )
        throw new RecordError('Choose a contact belonging to this account.')
    }
    if (
      key &&
      (accountId !== old?.accountId || contactId !== old?.primaryContactId) &&
      (await tx.lead.count({ where: { convertedOpportunityId: key } }))
    )
      throw new RecordError(
        'A converted opportunity must keep its original relationships.',
        409,
      )
    data.expectedRevenue = revenue(
      (data.amount as number) ?? old?.amount ?? 0,
      (data.probability as number) ?? old?.probability ?? 0,
    )
  }
  const row = key
    ? await model.update({ where: { id: key }, data })
    : await model.create({ data })
  await log(
    tx,
    ctx,
    m,
    row,
    key ? 'UPDATE' : 'CREATE',
    key
      ? 'Updated ' + Object.keys(data).map(label).join(', ')
      : 'Created record',
    old,
  )
  return row
}
export const conversion = z.strictObject({
  accountId: id.optional(),
  contactId: id.optional(),
  opportunity: z
    .strictObject({ name: text, amount: money, probability: percent })
    .optional(),
})
export async function convert(
  tx: Tx,
  ctx: Context,
  key: string,
  input: z.infer<typeof conversion>,
) {
  const lead = await tx.lead.findUniqueOrThrow({ where: { id: key } })
  if (lead.status !== 'Qualified')
    throw new RecordError(
      'Only qualified, unconverted leads can be converted.',
      409,
    )
  const {
    ownerId,
    firstName,
    lastName,
    email,
    phone,
    mobile,
    title,
    website,
    industry,
    numberOfEmployees,
    annualRevenue,
    leadSource,
    demoData,
  } = lead
  const common = { ownerId, demoData }
  const account = input.accountId
    ? await tx.account.findUniqueOrThrow({ where: { id: input.accountId } })
    : await tx.account.create({
        data: {
          ...common,
          name: lead.company,
          phone,
          website,
          industry,
          numberOfEmployees,
          annualRevenue,
          type: 'Prospect',
        },
      })
  if (!input.accountId)
    await log(tx, ctx, 'accounts', account, 'CREATE', 'Created from lead')
  let contact = input.contactId
    ? await tx.contact.findUniqueOrThrow({ where: { id: input.contactId } })
    : await tx.contact.create({
        data: {
          ...common,
          firstName,
          lastName,
          email,
          phone,
          mobile,
          title,
          accountId: account.id,
        },
      })
  if (!input.contactId)
    await log(tx, ctx, 'contacts', contact, 'CREATE', 'Created from lead')
  if (contact.accountId && contact.accountId !== account.id)
    throw new RecordError('This contact belongs to another account.', 409)
  if (!contact.accountId) {
    if (
      await tx.opportunity.count({
        where: { primaryContactId: contact.id, accountId: { not: account.id } },
      })
    )
      throw new RecordError('Contact has deals at another account.', 409)
    contact = await tx.contact.update({
      where: { id: contact.id },
      data: { accountId: account.id },
    })
    await log(
      tx,
      ctx,
      'contacts',
      contact,
      'UPDATE',
      'Linked to account during lead conversion',
    )
  }
  const deal = input.opportunity
  const opportunity = deal
    ? await tx.opportunity.create({
        data: {
          ...common,
          ...deal,
          accountId: account.id,
          primaryContactId: contact.id,
          leadSource,
          expectedRevenue: revenue(deal.amount, deal.probability),
        },
      })
    : null
  if (opportunity)
    await log(
      tx,
      ctx,
      'opportunities',
      opportunity,
      'CREATE',
      'Created from lead',
    )
  const result = await tx.lead.update({
    where: { id: key, status: 'Qualified' },
    data: {
      status: 'Converted',
      convertedAccountId: account.id,
      convertedContactId: contact.id,
      convertedOpportunityId: opportunity?.id,
    },
  })
  await log(
    tx,
    ctx,
    'leads',
    result,
    'LEAD_CONVERSION',
    opportunity
      ? 'Converted to account, contact and opportunity'
      : 'Converted to account and contact',
  )
  return result
}
