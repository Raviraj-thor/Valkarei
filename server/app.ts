import { analytics } from './analytics'
import { flows } from './flows'
import { builder } from './builder'
import { layouts } from './layouts'
import { workspace } from './workspace'
import { permissions } from './permissions'
import { relationships } from './relationships'
import { objects } from './objects'
import { custom } from './custom'
import { crm } from './crm'
import express, { type ErrorRequestHandler } from 'express'
import { randomUUID } from 'node:crypto'
import cookieParser from 'cookie-parser'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { db, hosted } from './security'
import { auth } from './auth'
import { admin } from './admin'
export const app = express()
app.disable('x-powered-by')
if (hosted) {
  app.set('trust proxy', 1)
  app.use((req, res, next) => {
    if (req.path === '/api/health' && req.method === 'GET') return next()
    if (
      !req.secure ||
      req.get('host') !== new URL(process.env.APP_ORIGIN!).host
    )
      return res.sendStatus(403)
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Strict-Transport-Security': 'max-age=31536000',
    })
    next()
  })
}
app.use((req, res, next) => {
  res.locals.requestId = randomUUID()
  res.set({ 'Cache-Control': 'no-store', 'X-Request-Id': res.locals.requestId })
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (
      !process.env.APP_ORIGIN ||
      req.get('origin') !== process.env.APP_ORIGIN ||
      req.get('X-Valkarei') !== '1'
    )
      return res.status(403).json({ error: 'Invalid request origin.' })
  }
  next()
})
app.use(
  [
    '/api/analytics',
    '/api/flows',
    '/api/builder',
    '/api/layouts',
    '/api/objects',
    '/api/custom',
  ],
  express.json({ limit: '256kb' }),
)
app.use(cookieParser(), express.json({ limit: '8kb' }))
app.get('/api/health', async (_, res) => {
  await db.$queryRaw`SELECT 1`
  res.json({ status: 'ok', database: 'connected' })
})
app.use('/api/auth', auth)
app.use('/api/admin/permissions', permissions)
app.use('/api/admin', admin)
app.use('/api/relationships', relationships)
app.use('/api/objects', objects)
app.use('/api/custom', custom)
app.use('/api/workspace', workspace)
app.use('/api/layouts', layouts)
app.use('/api/builder', builder)
app.use('/api/analytics', analytics)
app.use('/api/flows', flows)
app.use('/api', crm)
if (hosted) {
  app.use('/api', (_req, res) =>
    res.status(404).json({ error: 'Unknown API route.' }),
  )
  const root = resolve('dist')
  const html = readFileSync(resolve(root, 'index.html'), 'utf8').replace(
    '<html ',
    '<html data-hosted ',
  )
  app.get(['/', '/index.html'], (_, res) => res.send(html))
  app.use(express.static(root, { index: false, redirect: false }))
  app.get('/{*path}', (req, res) => {
    if (req.path.startsWith('/assets/') || !req.accepts('html'))
      return res.sendStatus(404)
    res.send(html)
  })
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof z.ZodError || err.status === 400 || err.status === 413)
    return res.status(400).json({ error: 'Invalid request.' })
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2025'
  )
    return res.status(404).json({ error: 'User unavailable.' })
  console.error('Request failed', res.locals.requestId, err.code || err.name)
  res.status(503).json({ error: 'Service temporarily unavailable.' })
}
app.use(errors)
