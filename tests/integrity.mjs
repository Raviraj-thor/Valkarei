import 'dotenv/config'
import { PrismaClient, Prisma } from '@prisma/client'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
export async function integrity(db) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`
      const migrations =
        await tx.$queryRaw`SELECT migration_name, checksum, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`
      for (const m of migrations) {
        assert.ok(m.finished_at)
        const sql = readFileSync(
          'prisma/migrations/' + m.migration_name + '/migration.sql',
          'utf8',
        )
        assert.ok(
          [
            sql,
            sql.replaceAll('\r\n', '\n'),
            sql.replace(/\r?\n/g, '\r\n'),
          ].some(
            (s) => createHash('sha256').update(s).digest('hex') === m.checksum,
          ),
          m.migration_name,
        )
      }
      const [stats] =
        await tx.$queryRaw`SELECT count(*)::int AS keys,count(*) FILTER(WHERE NOT convalidated)::int AS invalid FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='f'`
      assert.equal(stats.invalid, 0)
      // Identifiers come exclusively from the generated Prisma model definitions.
      const ident = (name) => {
        assert.match(name, /^[A-Za-z_][A-Za-z0-9_]*$/)
        return Prisma.raw('"' + name + '"')
      }
      let checks = 0
      for (const m of Prisma.dmmf.datamodel.models)
        for (const f of m.fields) {
          if (!f.relationFromFields?.length) continue
          const matches = Prisma.join(
            f.relationFromFields.map(
              (key, i) =>
                Prisma.sql`a.${ident(key)}=b.${ident(f.relationToFields[i])}`,
            ),
            ' AND ',
          )
          const present = Prisma.join(
            f.relationFromFields.map(
              (key) => Prisma.sql`a.${ident(key)} IS NOT NULL`,
            ),
            ' AND ',
          )
          const missing =
            await tx.$queryRaw`SELECT 1 FROM ${ident(m.name)} a WHERE ${present} AND NOT EXISTS (SELECT 1 FROM ${ident(f.type)} b WHERE ${matches}) LIMIT 1`
          assert.equal(missing.length, 0, m.name + '.' + f.name)
          checks++
        }
      const broken =
        await tx.$queryRaw`SELECT 1 FROM "RecordLink" l JOIN "Relationship" r ON l."relationshipId"=r.id JOIN "CrmRecord" c ON l."childId"=c.id LEFT JOIN "CrmRecord" p ON p.id=l."parentId" WHERE c."objectId"<>r."sourceId" OR num_nonnulls(l."leadId",l."accountId",l."contactId",l."opportunityId",l."parentId")<>1 OR r.target IS DISTINCT FROM CASE WHEN l."leadId" IS NOT NULL THEN 'leads' WHEN l."contactId" IS NOT NULL THEN 'contacts' WHEN l."accountId" IS NOT NULL THEN 'accounts' WHEN l."opportunityId" IS NOT NULL THEN 'opportunities' ELSE p."objectId" END LIMIT 1`
      assert.equal(broken.length, 0)
      const converted =
        await tx.$queryRaw`SELECT 1 FROM "Lead" WHERE status='Converted' AND ("convertedAccountId" IS NULL OR "convertedContactId" IS NULL) LIMIT 1`
      assert.equal(converted.length, 0)
      const snapshots =
        await tx.$queryRaw`SELECT conname FROM pg_constraint WHERE connamespace='public'::regnamespace AND conname IN ('active_flow_version','active_snapshot')`
      assert.equal(snapshots.length, 2)
      console.log(
        'Migration checksums',
        migrations.length,
        'FK status',
        stats,
        'Prisma relation checks',
        checks,
        'invalid record links and incomplete conversions 0',
      )
    },
    { timeout: 20000, isolationLevel: 'RepeatableRead' },
  )
}
if (process.argv[1]?.endsWith('integrity.mjs')) {
  const db = new PrismaClient()
  try {
    await integrity(db)
  } finally {
    await db.$disconnect()
  }
}
