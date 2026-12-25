import { demoCustom } from './demoCustom'
import { db, audit, selection } from './security'
import { choices } from '../src/crmFields'
const industries = [
  'Logistics',
  'Energy',
  'Software',
  'Healthcare',
  'Manufacturing',
]
const firms = [
  'Aster Quay',
  'Beryl Orchard',
  'Copper Finch',
  'Delta Grove',
  'Ember Loom',
  'Fable Summit',
  'Grove Atlas',
  'Helix Meadow',
  'Ivory Harbour',
  'Juniper Relay',
]
const first = [
  'Nia',
  'Eli',
  'Mira',
  'Theo',
  'Zoe',
  'Ivo',
  'Rhea',
  'Kian',
  'Una',
  'Lena',
]
const last = ['Fenwood', 'Bellvale', 'Marshley', 'Lakewell', 'Rainford']
const series = (count: number) => Array.from({ length: count }, (_, i) => i)
const person = (i: number) => ({
  firstName: first[i % 10],
  lastName: last[Math.floor(i / 10)],
  email: 'sample' + i + '@example.org',
  phone: '+1 202 555 01' + String(i).padStart(2, '0'),
  title: ['Director', 'VP Sales', 'Operations Manager'][i % 3],
})
export async function seedDemo(
  ownerId: string,
  requestId: string,
  includeCustom = true,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`LOCK TABLE "CustomObject" IN SHARE ROW EXCLUSIVE MODE`
      const actor = await tx.user.findUniqueOrThrow({
        where: { id: ownerId },
        select: selection,
      })
      if (actor.role.name !== 'ADMIN' || !actor.isActive)
        throw Error('Admin required')
      const base = (demoKey: string) => ({ ownerId, demoKey, demoData: true })
      const accounts = await tx.account.createMany({
        skipDuplicates: true,
        data: firms.map((name, i) => ({
          ...base('account-' + i),
          name,
          industry: industries[i % 5],
          type: choices.accounts[i % 5],
          website: 'https://company' + i + '.example.org',
        })),
      })
      const companies = await tx.account.findMany({
        where: { demoData: true, demoKey: { startsWith: 'account-' } },
        orderBy: { demoKey: 'asc' },
      })
      const contacts = await tx.contact.createMany({
        skipDuplicates: true,
        data: series(20).map((i) => ({
          ...base('contact-' + i),
          ...person(i),
          accountId: companies[i % 10].id,
        })),
      })
      const people = await tx.contact.findMany({
        where: { demoData: true, demoKey: { startsWith: 'contact-' } },
        orderBy: { demoKey: 'asc' },
      })
      const opportunities = await tx.opportunity.createMany({
        skipDuplicates: true,
        data: series(12).map((i) => {
          const stage = i % 7,
            probability = [10, 25, 40, 60, 85, 100, 0][stage],
            amount = 7500 + 2250 * i,
            company = companies[i % 10]
          return {
            ...base('deal-' + i),
            name:
              company.name +
              ' · ' +
              ['Implementation', 'Expansion', 'Support'][i % 3],
            stage: choices.stage[stage],
            type: choices.opportunities[i % 3],
            amount,
            probability,
            expectedRevenue: (amount * probability) / 100,
            accountId: company.id,
            primaryContactId: people.find((p) => p.accountId === company.id)
              ?.id,
            closeDate: new Date(Date.now() + (i + 1) * 604800000),
          }
        }),
      })
      const leads = await tx.lead.createMany({
        skipDuplicates: true,
        data: series(25).map((i) => ({
          ...base('lead-' + i),
          ...person(i + 20),
          company:
            ['Azure', 'Willow', 'Coral', 'Summit', 'Lunar'][i % 5] +
            ' ' +
            ['Foundry', 'Cloud', 'Ventures', 'Studios', 'Systems'][
              Math.floor(i / 5)
            ],
          industry: industries[i % 5],
          rating: choices.rating[i % 3],
          leadSource: choices.leadSource[i % 7],
          status: choices.status[i % 5],
        })),
      })
      const custom = includeCustom
        ? await demoCustom(tx, actor, requestId, companies)
        : 0
      const counts = {
        ...(includeCustom ? { custom } : {}),
        leads: leads.count,
        accounts: accounts.count,
        contacts: contacts.count,
        opportunities: opportunities.count,
      }
      if (Object.values(counts).some(Boolean))
        await audit(tx, requestId, actor, {
          action: 'CREATE',
          module: 'Demo data',
          afterValues: counts,
          changeSummary: 'Loaded fictional CRM sample records',
        })
      return counts
    },
    { timeout: 15000 },
  )
}
