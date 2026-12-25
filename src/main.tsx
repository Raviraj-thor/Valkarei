import { Analytics } from './Analytics'
import { Flows, Inbox } from './Flows'
import { Builder } from './Builder'
import { PageRenderer, Published } from './PageRenderer'
import type { Live } from './builderModel'
import { PageLayouts } from './PageLayouts'
import { SearchResults, WorkspaceFeed } from './WorkspaceFeed'
import { ObjectManager, Directory } from './ObjectManager'
import { CustomRecords } from './CustomRecords'
import { Box } from 'lucide-react'
import type { Definition } from './customTypes'
import { Records } from './Records'
import { kinds, type Module } from './crmFields'
import { Admin } from './Admin'
import { request } from './api'
import { useState, useEffect, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Link,
  NavLink,
  useLocation,
  Navigate,
  useNavigate,
} from 'react-router-dom'
import {
  Grip,
  Search,
  Bell,
  CircleHelp,
  Settings,
  Menu,
  PanelLeft,
  ChevronDown,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import { Login, type Profile } from './Login'
import { Home } from './Home'
import { modules } from './modules'
import { Empty, Toast, Modal, Breadcrumb } from './UI'
function Workspace({
  user,
  logout,
  signedIn,
}: {
  signedIn: boolean
  user: Profile
  logout: () => void
}) {
  const { pathname } = useLocation()
  const [mini, collapse] = useState(false)
  const [panel, open] = useState('')
  const [query, search] = useState('')
  const [toast, show] = useState(signedIn)
  const dismiss = useCallback(() => show(false), [])
  const admin = user.role === 'ADMIN'
  const [catalog, load] = useState<Definition[]>([])
  const [ready, setReady] = useState(false)
  const [live, publish] = useState<Live[]>([])
  const [loaded, complete] = useState(false)
  const home =
    live.find((l) => l.slot === 'HOME:' + (admin ? 'Admin' : 'Users')) ||
    live.find((l) => l.slot === 'HOME:All')
  const app = live.find(
    (l) => l.page.kind === 'APP' && pathname === '/apps/' + l.id,
  )
  const refresh = useCallback(() => {
    request<Live[]>('builder/live')
      .then(publish)
      .catch(() => publish([]))
      .finally(() => complete(true))
    request<Definition[]>('custom')
      .then(load)
      .catch(() => load([]))
      .finally(() => setReady(true))
  }, [])
  useEffect(() => {
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('catalogchanged', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('catalogchanged', refresh)
    }
  }, [refresh])
  const dynamic = [
    ...live
      .filter((l) => l.page.kind === 'APP')
      .map((l) => ({
        name: l.page.name,
        path: '/apps/' + l.id,
        Icon: Box,
        adminOnly: false,
        navigation: true,
      })),
    ...catalog.map((o) => ({
      name: o.plural,
      path: '/custom/' + o.id,
      Icon: Box,
      adminOnly: false,
      navigation: o.navigation,
    })),
  ]
  const allowed = modules.filter(
    (m) =>
      admin ||
      !m.adminOnly ||
      (user.role === 'EDITOR' && m.path === '/flow-builder'),
  )
  const pages = [...allowed, ...dynamic]
  const current = pages.find((m) => m.path === pathname)
  const [tabs, setTabs] = useState(['/home'])
  useEffect(() => {
    open('')
    search('')
    if (current)
      setTabs((old) =>
        [
          ...old.filter((p) => p !== pathname && p !== '/home').slice(-3),
          ...(pathname === '/home' ? ['/home'] : ['/home', pathname]),
        ].sort((a, b) => Number(b === '/home') - Number(a === '/home')),
      )
  }, [pathname, current?.path])
  if (!current && modules.some((m) => m.path === pathname))
    return (
      <main className="card m-8">
        <h2>Access denied</h2>
        <Link to="/home">Return home</Link>
      </main>
    )
  if (!current && pathname.startsWith('/custom/'))
    return (
      <main className="card m-8">
        {ready ? (
          <>
            <h2>Object unavailable</h2>
            <Link to="/home">Return home</Link>
          </>
        ) : (
          'Loading workspace…'
        )}
      </main>
    )
  if (!loaded && pathname.startsWith('/apps/')) return <p>Loading workspace…</p>
  if (!current) return <Navigate to="/home" replace />
  const links = [...allowed, ...dynamic.filter((o) => o.navigation)]
    .filter((m) => m.name.toLowerCase().includes(query.trim().toLowerCase()))
    .map(({ name, path, Icon }) => (
      <NavLink
        key={path}
        title={name}
        to={path}
        onClick={() => {
          open('')
          search('')
        }}
      >
        <Icon />
        <span>
          {name}
          {['Calendar', 'Campaigns', 'Cases', 'Form Builder'].includes(
            name,
          ) && <small className="ml-2 opacity-80 !text-current">Planned</small>}
        </span>
      </NavLink>
    ))
  return (
    <div className={'shell ' + (mini ? 'mini' : '')}>
      <aside>
        <img src={mini ? '/v.svg' : '/logo.svg'} alt="Valkarei CRM" />
        <nav>{links}</nav>
      </aside>
      <div className="min-w-0">
        <header>
          <button
            className="hidden md:block"
            aria-label="Toggle sidebar"
            onClick={() => collapse(!mini)}
          >
            <PanelLeft />
          </button>
          <button
            aria-label="App launcher"
            onClick={() => open('App launcher')}
          >
            <Grip className="hidden md:block" />
            <Menu className="md:hidden" />
          </button>
          <Link to="/home">
            <img width="33" src="/v.svg" alt="Valkarei" />
          </Link>
          <button
            className="search"
            aria-label="Search workspace"
            onClick={() => open('Search workspace')}
          >
            <Search />
            <span className="hidden sm:inline">Search workspace…</span>
          </button>
          <button
            aria-label="Notifications"
            onClick={() => open('Notifications')}
          >
            <Bell />
          </button>
          <button aria-label="Help" onClick={() => open('Help')}>
            <CircleHelp />
          </button>
          {admin && (
            <Link aria-label="Settings" to="/setup">
              <Settings />
            </Link>
          )}
          <button
            aria-label="Profile"
            className="flex items-center"
            onClick={() => open('Profile')}
          >
            <b>{user.name[0].toUpperCase()}</b>
            <ChevronDown className="hidden sm:block" />
          </button>
        </header>
        <nav className="tabs" aria-label="Workspace tabs">
          {tabs
            .filter((path) => pages.some((m) => m.path === path))
            .map((path) => (
              <NavLink key={path} to={path}>
                {pages.find((m) => m.path === path)?.name}
              </NavLink>
            ))}
        </nav>
        <main className="p-4 sm:p-7">
          <Published.Provider value={live}>
            <Breadcrumb name={current.name} />
            {pathname === '/reports' || pathname === '/dashboards' ? (
              <Analytics key={pathname} boards={pathname === '/dashboards'} />
            ) : pathname === '/flow-builder' ? (
              <Flows admin={admin} />
            ) : pathname === '/tasks' ? (
              <Inbox />
            ) : pathname === '/app-builder' ? (
              <Builder />
            ) : app ? (
              <>
                <h2 className="mb-4">{app.page.name}</h2>
                <PageRenderer
                  key={app.id + JSON.stringify(app.page)}
                  page={app.page}
                />
              </>
            ) : pathname === '/home' && home ? (
              <>
                <h2 className="mb-4">{home.page.name}</h2>
                <PageRenderer
                  key={JSON.stringify(home.page)}
                  page={home.page}
                />
              </>
            ) : pathname === '/home' ? (
              <Home
                admin={admin}
                name={user.name}
                canWrite={user.permissions.includes('records.create')}
              />
            ) : pathname === '/page-layouts' ? (
              <PageLayouts catalog={catalog} />
            ) : pathname === '/object-manager' ? (
              <ObjectManager refresh={refresh} />
            ) : pathname === '/custom-objects' ? (
              <Directory />
            ) : pathname.startsWith('/custom/') ? (
              <CustomRecords
                key={pathname}
                objectId={pathname.slice(8)}
                role={user.role}
                permissions={user.permissions}
              />
            ) : kinds.includes(pathname.slice(1) as Module) ? (
              <Records
                key={pathname}
                m={pathname.slice(1) as Module}
                user={user}
              />
            ) : ['/setup', '/users', '/audit-logs'].includes(pathname) ? (
              <Admin key={pathname} path={pathname} />
            ) : (
              <Empty {...current}>
                This module is planned for a future phase.
                <Link className="text-blue-600" to="/home">
                  Return home
                </Link>
              </Empty>
            )}
          </Published.Provider>
        </main>
      </div>
      {toast && <Toast dismiss={dismiss} />}
      {panel && (
        <Modal
          title={panel}
          close={() => {
            open('')
            search('')
          }}
        >
          {panel === 'Profile' ? (
            <>
              <h3>{user.name}</h3>
              <p>{user.email}</p>
              <p>
                {user.role}
                {user.role !== 'ADMIN' && ' · Demo mode'}
              </p>
              <button className="primary" onClick={logout}>
                Sign out
              </button>
            </>
          ) : panel === 'Help' ? (
            'Use the launcher to browse modules. Workspace tabs keep your recently visited pages. Open your profile to sign out.'
          ) : panel === 'Notifications' ? (
            <>
              <Inbox compact />
              <WorkspaceFeed close={() => open('')} />
            </>
          ) : (
            <>
              <input
                autoFocus
                maxLength={120}
                aria-label="Filter modules"
                placeholder={
                  panel === 'Search workspace'
                    ? 'Find records or modules'
                    : 'Find a module'
                }
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {panel === 'Search workspace' && (
                <SearchResults
                  query={query}
                  close={() => {
                    open('')
                    search('')
                  }}
                />
              )}
              <nav>{links.length ? links : 'No modules found.'}</nav>
            </>
          )}
        </Modal>
      )}
    </div>
  )
}
function App() {
  const [signedIn, announce] = useState(false)
  const [user, setUser] = useState<Profile | null>()
  const [error, fail] = useState('')
  const { pathname } = useLocation()
  const go = useNavigate()
  useEffect(() => {
    const clear = () => setUser(null)
    window.addEventListener('signedout', clear)
    request<Profile>('auth/me')
      .then(setUser)
      .catch((e) => {
        if (e.message !== 'Sign in required.')
          fail('Could not restore your session.')
      })
    return () => window.removeEventListener('signedout', clear)
  }, [])
  useEffect(() => {
    if (!user) return
    const update = () => {
      request<Profile>('auth/me')
        .then(setUser)
        .catch(() => {})
    }
    window.addEventListener('focus', update)
    return () => window.removeEventListener('focus', update)
  }, [user])
  if (error)
    return (
      <main className="card m-8">
        <p role="alert">{error}</p>
        <button onClick={() => location.reload()}>Retry</button>
      </main>
    )
  if (user === undefined)
    return (
      <p role="status" className="p-8">
        Restoring session…
      </p>
    )
  if (user)
    return (
      <Workspace
        signedIn={signedIn}
        user={user}
        logout={async () => {
          try {
            await request('auth/logout', {})
            setUser(null)
            go('/', { replace: true })
          } catch {
            fail('Sign-out could not be confirmed. Reload and try again.')
          }
        }}
      />
    )
  if (pathname !== '/')
    return (
      <main className="card m-8">
        <h2>Unauthorized</h2>
        <p>Please sign in to continue.</p>
        <Link to="/">Sign in</Link>
      </main>
    )
  return (
    <Login
      enter={(p) => {
        announce(true)
        setUser(p)
        go('/home', { replace: true })
      }}
    />
  )
}
createRoot(document.getElementById('root')!).render(
  // Commit navigation immediately so stale record actions cannot be clicked.
  <BrowserRouter useTransitions={false}>
    <App />
  </BrowserRouter>,
)
