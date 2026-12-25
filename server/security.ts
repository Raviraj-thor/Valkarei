import {
  PrismaClient,
  type RoleName,
  type Prisma,
  type Action,
} from '@prisma/client'
import type { RequestHandler } from 'express'
import { createHash } from 'node:crypto'
import { z } from 'zod'
export const db = new PrismaClient()
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254))
export const password = z
  .string()
  .min(8)
  .max(72)
  .refine((v) => Buffer.byteLength(v) <= 72)
export const grants = {
  ADMIN: [
    'records.read',
    'records.create',
    'records.update',
    'records.delete',
    'users.manage',
    'permissions.manage',
    'audit.read',
    'configuration.manage',
  ],
  EDITOR: ['records.read', 'records.create', 'records.update'],
  VIEWER: ['records.read'],
}
export const selection = {
  id: true,
  name: true,
  email: true,
  authenticationType: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  role: { select: { name: true, permissions: { select: { key: true } } } },
} as const
export type Actor = Prisma.UserGetPayload<{ select: typeof selection }>
export function profile({ role, ...user }: Actor) {
  return {
    ...user,
    role: role.name,
    permissions: role.permissions
      .map((p) => p.key)
      .filter((key) => grants[role.name].includes(key)),
  }
}
export const cookie =
  process.env.NODE_ENV === 'production' ? '__Host-valkarei' : 'valkarei'
export const options = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/',
} as const
export const digest = (s: string) =>
  createHash('sha256').update(s).digest('hex')
export const requireAuth: RequestHandler = async (req, res, next) => {
  const token = req.cookies[cookie]
  const session =
    typeof token === 'string'
      ? await db.session.findUnique({
          where: { tokenHash: digest(token) },
          include: { user: { select: selection } },
        })
      : null
  if (!session || session.expiresAt <= new Date() || !session.user.isActive)
    return res.status(401).json({ error: 'Sign in required.' })
  res.locals.actor = session.user
  res.locals.sid = session.id
  next()
}
export const requireRole =
  (role: RoleName): RequestHandler =>
  (_req, res, next) => {
    if (res.locals.actor.role.name !== role)
      return res.status(403).json({ error: 'Access denied.' })
    next()
  }
export const requirePermission =
  (key: string): RequestHandler =>
  (_req, res, next) => {
    if (!profile(res.locals.actor).permissions.includes(key))
      return res.status(403).json({ error: 'Access denied.' })
    next()
  }
type Entry = {
  action: Action
  module: string
  changeSummary: string
  recordId?: string
  recordName?: string
  beforeValues?: Prisma.InputJsonObject
  afterValues?: Prisma.InputJsonObject
}
export function audit(
  tx: Prisma.TransactionClient,
  requestId: string,
  user: Actor | null,
  entry: Entry,
) {
  return tx.auditLog.create({
    data: {
      ...entry,
      requestId,
      userId: user?.id,
      userNameSnapshot: user?.name,
      userEmailSnapshot: user?.email,
      roleSnapshot: user?.role.name,
    },
  })
}
