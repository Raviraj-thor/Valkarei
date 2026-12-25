import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Mail,
  UserRound,
  LockKeyhole,
  ShieldCheck,
  LoaderCircle,
} from 'lucide-react'
export type Profile = {
  permissions: string[]
  name: string
  email: string
  role: 'ADMIN' | 'EDITOR' | 'VIEWER'
}
export function Login({ enter }: { enter: (p: Profile) => void }) {
  const hosted = document.documentElement.hasAttribute('data-hosted')
  const [role, setRole] = useState<'Admin' | 'Viewer' | 'Editor'>('Viewer')
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const body = JSON.stringify({
      ...Object.fromEntries(new FormData(e.currentTarget)),
      role,
    })
    fail('')
    setBusy(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'X-Valkarei': '1', 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(10000),
      })
      if (res.status === 429) return fail('Too many attempts. Try again later.')
      if (res.status === 401 || res.status === 400)
        return fail('Check your sign-in details and try again.')
      if (!res.ok) throw Error()
      enter(await res.json())
    } catch {
      fail('Unable to reach the sign-in service. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <section className="intro">
        <img width="235" src="/logo.svg" alt="Valkarei CRM" />
        <div className="pitch">
          <h1>
            Power Your Business.
            <br />
            <span>Control Everything.</span>
          </h1>
          <p>
            One workspace for your customers, sales pipeline
            <br className="hidden xl:block" /> and team activity.
          </p>
        </div>
        <img className="core" src="/core.svg" alt="" />
      </section>
      <section className="flex items-center justify-center p-5">
        <form onSubmit={submit} className="card sign">
          <h2>Welcome back</h2>
          <p>Sign in to your Valkarei workspace.</p>
          <fieldset disabled={busy}>
            <legend>Choose your role</legend>
            <div className="roles">
              {(['Admin', 'Editor', 'Viewer'] as const)
                .filter((r) => !hosted || r !== 'Editor')
                .map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={role === r}
                    onClick={() => {
                      setRole(r)
                      fail('')
                    }}
                  >
                    {r}
                  </button>
                ))}
            </div>
            {!hosted && role !== 'Admin' && (
              <label>
                Full name
                <div>
                  <UserRound />
                  <input
                    name="name"
                    required
                    pattern=".*\S.*"
                    maxLength={80}
                    placeholder="Your full name"
                    autoComplete="name"
                  />
                </div>
              </label>
            )}
            <label>
              Email address
              <div>
                <Mail />
                <input
                  name="email"
                  required
                  type="email"
                  placeholder="you@company.com"
                  autoComplete="email"
                />
              </div>
            </label>
            {(hosted || role === 'Admin') && (
              <label>
                Password
                <div>
                  <LockKeyhole />
                  <input
                    type="password"
                    name="password"
                    required
                    autoComplete="current-password"
                    placeholder="Enter password"
                  />
                </div>
              </label>
            )}
            {error && (
              <p role="alert" className="text-red-700 mt-3">
                {error}
              </p>
            )}
            <button className="primary">
              {busy ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <>
                  Sign in <ArrowRight />
                </>
              )}
            </button>
          </fieldset>
          <small>
            <ShieldCheck />
            {hosted
              ? 'Fictional data · Use your assigned sign-in details.'
              : role === 'Admin'
                ? 'Administrator access requires a password.'
                : 'Demo mode · Identity is not verified.'}
          </small>
        </form>
      </section>
    </main>
  )
}
