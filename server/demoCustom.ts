import type { Tx } from './records'
import { audit, type Actor } from './security'
import { syncLinks } from './links'
export async function demoCustom(
  tx: Tx,
  actor: Actor,
  requestId: string,
  accounts: { id: string }[],
) {
  const key = 'demo_engagement',
    plural = 'Demo Engagements'
  // Create this sample collection once. Never retrofit a user's schema or
  // repopulate a collection whose rules may since have changed.
  if (
    await tx.customObject.findFirst({
      where: {
        OR: [{ key }, { plural: { equals: plural, mode: 'insensitive' } }],
      },
    })
  )
    return 0
  const obj = await tx.customObject.create({
    data: {
      key,
      label: 'Demo Engagement',
      plural,
      description:
        'Fictional implementation projects linked to sample accounts.',
      demoData: true,
      sequence: 3,
      fields: {
        create: [
          {
            key: 'name',
            label: 'Engagement name',
            kind: 'Text',
            required: true,
            searchable: true,
          },
          {
            key: 'phase',
            label: 'Phase',
            kind: 'Picklist',
            required: true,
            options: ['Discovery', 'Delivery', 'Review'],
            searchable: true,
          },
        ],
      },
      outgoing: {
        create: {
          key: 'client',
          label: 'Client',
          target: 'accounts',
          kind: 'LOOKUP',
          policy: 'SET_NULL',
        },
      },
    },
    include: { outgoing: true, fields: true },
  })
  const log = (recordId: string, changeSummary: string) =>
    audit(tx, requestId, actor, {
      module: key,
      recordId,
      action: 'CREATE',
      changeSummary,
    })
  await log(obj.id, 'Created demo object')
  for (const field of obj.fields)
    await log(field.id, 'Created demo field ' + field.key)
  await log(obj.outgoing[0].id, 'Created demo relationship client')
  const samples = [
    ['Warehouse rollout', 'Discovery'],
    ['Energy usage review', 'Review'],
    ['Platform onboarding', 'Delivery'],
  ]
  for (const [i, [name, phase]] of samples.entries()) {
    const row = await tx.crmRecord.create({
      data: {
        ownerId: actor.id,
        objectId: obj.id,
        values: { name: 'Demo · ' + name, phase },
        demoData: true,
        demoKey: 'engagement-' + i,
      },
    })
    await log(row.id, 'Created demo engagement')
    await syncLinks(tx, { actor, requestId }, obj.id, row.id, {
      client: accounts[i].id,
    })
  }
  return samples.length
}
