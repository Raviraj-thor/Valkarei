import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { app } from '../server/app.ts'
import { modules } from '../src/modules.ts'
import { blockTypes } from '../src/builderModel.ts'
import { elements, operators, inputs } from '../src/flowModel.ts'
import { widgets, formats, charts } from '../src/analyticsModel.ts'
import { types } from '../src/customTypes.ts'
const read = (f) => readFileSync(f, 'utf8')
const lines = [
  '# Valkarei implementation index',
  '',
  'Generate with `node --import tsx tests/inventory.mjs` from the project root. See [release review](RELEASE.md) for authorization and scope.',
]
const section = (name, list) =>
  lines.push(
    '',
    '## ' + name + ' (' + list.length + ')',
    '',
    ...list.map((x) => '- ' + x),
  )
const code = (x) => '`' + x + '`'
const paths = modules.map(
  (m) =>
    code(m.path) +
    ' ' +
    m.name +
    ' · ' +
    (m.path === '/flow-builder'
      ? 'Admin and Editor'
      : m.adminOnly
        ? 'Admin'
        : 'Signed in') +
    (['Calendar', 'Campaigns', 'Cases', 'Form Builder'].includes(m.name)
      ? ' · Planned'
      : ''),
)
section('Browser paths', [
  '`/` Sign in',
  ...paths,
  '`/custom/:objectId` Enabled object · Signed in',
  '`/apps/:pageId` Published app · Assigned audience',
])
const routes = []
function collect(stack, prefix) {
  for (const layer of stack)
    if (layer.route) {
      const r = layer.route
      for (const method of Object.keys(r.methods))
        for (const path of [r.path].flat())
          routes.push(
            method.toUpperCase() + ' ' + prefix + (path === '/' ? '' : path),
          )
    }
}
collect(app.router.stack, '')
const mounts = [
  ...read('server/app.ts').matchAll(/app\.use\('([^']+)', (\w+)\)/g),
]
const routers = app.router.stack.filter((l) => l.handle.stack)
assert.equal(routers.length, mounts.length)
routers.forEach((r, i) => collect(r.handle.stack, mounts[i][1]))
assert.equal(new Set(routes).size, routes.length)
section('Registered HTTP operations', routes.sort().map(code))
const schema = read('prisma/schema.prisma')
section(
  'Prisma models',
  [...schema.matchAll(/^model (\w+)/gm)].map((m) => code(m[1])),
)
section(
  'PostgreSQL migrations',
  readdirSync('prisma/migrations')
    .filter((s) => /^\d/.test(s))
    .map((m) => '[' + m + '](../prisma/migrations/' + m + '/migration.sql)'),
)
for (const [name, values] of Object.entries({
  'App Builder blocks': blockTypes,
  'Field types': types,
  'Flow nodes': elements,
  'Flow conditions': operators,
  'Screen inputs': inputs,
  'Report types': formats,
  'Report charts': charts,
  'Dashboard widgets': widgets,
}))
  section(name, values.map(code))
for (const dir of ['src', 'server', 'tests']) {
  const names = readdirSync(dir).filter((s) => /\.(ts|tsx|css|mjs)$/.test(s))
  section(
    dir + ' files',
    names.map((f) => '[' + f + '](../' + dir + '/' + f + ')'),
  )
  for (const file of names.filter((n) =>
    /Checks.ts$|\.test.ts$|\.spec.ts$/.test(n),
  )) {
    const cases = [
      ...read(dir + '/' + file).matchAll(
        /(?:^|\s)(?:it|test)\(\s*['"]([^'"]+)['"]/gm,
      ),
    ].map((m) => m[1])
    const objects = ['leads', 'accounts', 'contacts', 'opportunities']
    const expanded = cases.flatMap((label) =>
      label === 'queues and executes once for '
        ? objects.map((o) => label + o)
        : [label],
    )
    for (const [, variants, label] of read(dir + '/' + file).matchAll(
      /it\.each\((.+)\)\(\s*'([^']+)'/g,
    )) {
      for (const key of variants.includes('fixtures')
        ? objects
        : ['Editor', 'Viewer'])
        expanded.push(label.replace('%s', key))
    }
    section(file + ' cases', expanded)
  }
}
lines.push(
  '',
  'Includes current parameterized test cases. See the release review for executed totals and standalone checks.',
)
mkdirSync('docs', { recursive: true })
writeFileSync('docs/INVENTORY.md', lines.join('\n') + '\n')
console.log(routes.length, 'distinct registered operations')
