import { z } from 'zod'
const email = z
  .email()
  .max(254)
  .refine((v) => v === v.toLowerCase())
const password = z
  .string()
  .min(16)
  .refine(
    (v) =>
      Buffer.byteLength(v) <= 72 &&
      v === v.trim() &&
      !/change.me|placeholder/i.test(v),
  )
export function validateHost(env: NodeJS.ProcessEnv, init: boolean) {
  try {
    const u = new URL(env.DATABASE_URL!)
    if (
      env.NODE_ENV !== 'production' ||
      !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(env.APP_ORIGIN!) ||
      u.protocol !== 'postgresql:' ||
      !u.username ||
      !u.password ||
      u.hostname !== env.NEON_HOST ||
      !/^ep-[a-z0-9-]+\.([a-z0-9-]+\.)?ap-southeast-1\.aws\.neon\.tech$/.test(
        u.hostname,
      ) ||
      u.hostname.split('.')[0].endsWith('-pooler') ||
      u.pathname !== '/valkarei_demo' ||
      (u.port && u.port !== '5432') ||
      u.hash ||
      u.searchParams.get('sslmode') !== 'require' ||
      u.searchParams.get('sslaccept') !== 'strict' ||
      [...u.searchParams.keys()].some(
        (k) =>
          ![
            'sslmode',
            'sslaccept',
            'channel_binding',
            'connection_limit',
            'connect_timeout',
            'pool_timeout',
          ].includes(k) || u.searchParams.getAll(k).length !== 1,
      ) ||
      Object.keys(env).some((k) => k.startsWith('FLOW_') && env[k]) ||
      email.parse(env.ADMIN_EMAIL) === email.parse(env.RECRUITER_EMAIL)
    )
      throw Error()
    if (
      init &&
      (env.CONFIRM_DEMO_BOOTSTRAP !== env.NEON_HOST ||
        password.parse(env.ADMIN_INITIAL_PASSWORD) ===
          password.parse(env.RECRUITER_INITIAL_PASSWORD))
    )
      throw Error()
    return z.coerce
      .number()
      .int()
      .min(1)
      .max(65535)
      .parse(env.PORT ?? 10000)
  } catch {
    throw Error('Invalid hosted configuration. See docs/HOSTING.md.')
  }
}
