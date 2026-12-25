import { Router, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import {
  hosted,
  db,
  email,
  password,
  selection,
  audit,
  cookie,
  options,
  digest,
  profile,
  requireAuth,
  requireRole,
  type Actor,
} from './security'
const input = z.union([
  z.strictObject({
    role: z.literal('Admin'),
    email,
    password: z
      .string()
      .min(1)
      .refine((v) => Buffer.byteLength(v) <= 72),
  }),
  z.strictObject({
    role: z.enum(['Editor', 'Viewer']),
    email,
    name: z.string().trim().min(1).max(80),
  }),
])
export const auth = Router()
const limit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again later.' },
})
async function reject(res: Response, user: Actor | null, status = 401) {
  await audit(db, res.locals.requestId, user, {
    module: 'Authentication',
    action: 'LOGIN_FAILED',
    changeSummary: 'Sign-in rejected',
  })
  return res
    .status(status)
    .json({ error: 'Check your sign-in details and selected role.' })
}
const demoLimit = rateLimit({ windowMs: 900000, limit: 60 })
auth.post(
  '/login',
  (req, res, next) =>
    hosted || req.body?.role === 'Admin'
      ? limit(req, res, next)
      : demoLimit(req, res, next),
  async (req, res) => {
    const parsed = hosted
      ? input.options[0]
          .extend({ role: z.enum(['Admin', 'Viewer']) })
          .safeParse(req.body)
      : input.safeParse(req.body)
    if (!parsed.success) return reject(res, null, 400)
    const data = parsed.data
    const where = { email: data.email }
    const select = { ...selection, passwordHash: true }
    let user = await db.user.findUnique({ where, select })
    if ('password' in data) {
      const admin = data.role === 'Admin'
      if (
        !user?.isActive ||
        user.role.name !== (admin ? 'ADMIN' : 'VIEWER') ||
        (hosted &&
          user.email !==
            (admin ? process.env.ADMIN_EMAIL : process.env.RECRUITER_EMAIL)) ||
        user.authenticationType !== 'PASSWORD' ||
        !user.passwordHash ||
        !(await bcrypt.compare(data.password, user.passwordHash))
      )
        return reject(res, user)
    } else {
      const role = data.role === 'Editor' ? 'EDITOR' : 'VIEWER'
      if (data.email === process.env.ADMIN_EMAIL?.trim().toLowerCase())
        return reject(res, user)
      if (!user)
        user = await db.$transaction(async (tx) => {
          const grant = await tx.role.findUniqueOrThrow({
            where: { name: role },
          })
          const created = await tx.user.createMany({
            skipDuplicates: true,
            data: [
              {
                ...where,
                name: data.name,
                authenticationType: 'DEMO',
                roleId: grant.id,
              },
            ],
          })
          const account = await tx.user.findUniqueOrThrow({ where, select })
          if (created.count)
            await audit(tx, res.locals.requestId, account, {
              module: 'Users',
              recordId: account.id,
              recordName: account.name,
              action: 'CREATE',
              changeSummary: 'Registered demo user',
              afterValues: { role },
            })
          return account
        })
      if (
        !user.isActive ||
        user.authenticationType !== 'DEMO' ||
        user.role.name !== role
      )
        return reject(res, user)
    }
    const verified = user
    const token = randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 8 * 3600000)
    const result = await db.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: {
          id: verified.id,
          isActive: true,
          role: { name: verified.role.name },
          passwordHash: verified.passwordHash,
        },
        data: { lastLoginAt: new Date() },
      })
      if (!updated.count) return null
      const actor = await tx.user.findUniqueOrThrow({
        where,
        select: selection,
      })
      await tx.session.deleteMany({
        where: {
          OR: [
            { expiresAt: { lte: new Date() } },
            {
              tokenHash: digest(
                typeof req.cookies[cookie] === 'string'
                  ? req.cookies[cookie]
                  : '',
              ),
            },
          ],
        },
      })
      await tx.session.create({
        data: { tokenHash: digest(token), expiresAt, userId: actor.id },
      })
      await audit(tx, res.locals.requestId, actor, {
        module: 'Authentication',
        action: 'LOGIN',
        changeSummary: 'Signed in',
      })
      return profile(actor)
    })
    if (!result) return reject(res, verified)
    res.cookie(cookie, token, { ...options, expires: expiresAt }).json(result)
  },
)
auth.use(requireAuth)
auth.get('/me', (_, res) => res.json(profile(res.locals.actor)))
auth.post('/logout', async (_, res) => {
  await db.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { id: res.locals.sid } })
    await audit(tx, res.locals.requestId, res.locals.actor, {
      module: 'Authentication',
      action: 'LOGOUT',
      changeSummary: 'Signed out',
    })
  })
  res.clearCookie(cookie, options).sendStatus(204)
})
auth.post('/change-password', requireRole('ADMIN'), limit, async (req, res) => {
  const { currentPassword, newPassword } = z
    .strictObject({ currentPassword: password, newPassword: password })
    .refine((v) => v.newPassword !== v.currentPassword)
    .parse(req.body)
  const id = res.locals.actor.id
  const { passwordHash } = await db.user.findUniqueOrThrow({
    where: { id },
    select: { passwordHash: true },
  })
  if (!passwordHash || !(await bcrypt.compare(currentPassword, passwordHash)))
    return res.status(400).json({ error: 'Check your current password.' })
  const hash = await bcrypt.hash(newPassword, 12)
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id, passwordHash },
      data: { passwordHash: hash },
    })
    await tx.session.deleteMany({ where: { userId: id } })
    await audit(tx, res.locals.requestId, res.locals.actor, {
      module: 'Authentication',
      action: 'CONFIGURATION_CHANGE',
      changeSummary: 'Password changed. All sessions revoked.',
    })
  })
  res.clearCookie(cookie, options).sendStatus(204)
})
