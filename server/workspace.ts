import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { db, requireAuth, requirePermission } from './security'
import { reference } from './links'
import { id } from './records'
import { native } from '../src/relations'
import { customErrors } from './objects'

// Only public identity columns are projected. Configuration and audit details
// never enter the workspace response.
const catalog = Prisma.sql`
 SELECT id, 'leads' AS module, 'Lead' AS label, concat_ws(' ',"firstName","lastName") AS name,
 concat_ws(' ',company,email,phone,mobile) AS extra,true AS searchable,'leads' AS scope FROM "Lead"
 UNION ALL SELECT id,'accounts','Account',name,concat_ws(' ',industry,phone,"accountNumber"),true,'accounts' FROM "Account"
 UNION ALL SELECT c.id,'contacts','Contact',concat_ws(' ',c."firstName",c."lastName"),concat_ws(' ',c.email,c.phone,c.mobile,a.name),true,'contacts' FROM "Contact" c LEFT JOIN "Account" a ON a.id=c."accountId"
 UNION ALL SELECT o.id,'opportunities','Opportunity',o.name,concat_ws(' ',a.name,c."firstName",c."lastName"),true,'opportunities' FROM "Opportunity" o LEFT JOIN "Account" a ON a.id=o."accountId" LEFT JOIN "Contact" c ON c.id=o."primaryContactId"
 UNION ALL SELECT r.id,d.id,d.label,r."values"->>'name',
 (SELECT string_agg(r."values"->>f.key,' ') FROM "CustomField" f WHERE f."objectId"=d.id AND f.visible AND f.enabled AND f.searchable AND f.key<>'name'),d.searchable,d.key
 FROM "CrmRecord" r JOIN "CustomObject" d ON r."objectId"=d.id WHERE d.enabled`
export const workspace = Router()
workspace.use(requireAuth, requirePermission('records.read'))
workspace.get('/search', async (req, res) => {
  const { q } = z
    .strictObject({ q: z.string().trim().min(1).max(120) })
    .parse(req.query)
  res.json(
    await db.$queryRaw`WITH records AS (${catalog})
 SELECT id,module,label,name FROM records WHERE searchable AND strpos(lower(concat_ws(' ',name,extra)),lower(${q}))>0
 ORDER BY (lower(name)=lower(${q})) DESC, name,id LIMIT 20`,
  )
})
workspace.post('/views', async (req, res) => {
  const { module, recordId } = z
    .strictObject({ module: z.string().max(50), recordId: id })
    .parse(req.body)
  if (!native(module)) id.parse(module)
  const key = { userId: res.locals.actor.id as string, module, recordId }
  await db.$transaction(async (tx) => {
    await reference(tx, module, recordId)
    await tx.recentView.upsert({
      where: { userId_module_recordId: key },
      create: key,
      update: { viewedAt: new Date() },
    })
  })
  res.sendStatus(204)
})
workspace.get('/recent', async (_, res) => {
  const [records, activity] = await db.$transaction([
    db.$queryRaw`WITH records AS (${catalog})
 SELECT r.id,r.module,r.label,r.name,v."viewedAt" AS time FROM "RecentView" v JOIN records r ON r.module=v.module AND r.id=v."recordId"
 WHERE v."userId"=${res.locals.actor.id} ORDER BY v."viewedAt" DESC LIMIT 6`,
    db.$queryRaw`WITH records AS (${catalog})
 SELECT r.id,r.module,r.label,r.name,a.action,a.timestamp AS time
 FROM "AuditLog" a JOIN records r ON a."recordId"=r.id AND (a.module=r.scope OR a.module=r.module)
 WHERE a.action IN ('CREATE','UPDATE','LEAD_CONVERSION') ORDER BY a.timestamp DESC,a.id DESC LIMIT 6`,
  ])
  res.json({ records, activity })
})
workspace.use(customErrors)
