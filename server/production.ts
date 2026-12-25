import { validateHost } from './hostConfig'
async function main() {
  const init = process.argv[2] === '--bootstrap'
  const port = validateHost(process.env, init)
  const { bootstrap, checkMarker } = await import('./bootstrap')
  if (init) {
    await bootstrap()
    console.log('Portfolio database initialized')
    return
  }
  await checkMarker()
  const { app } = await import('./app')
  app.listen(port, '0.0.0.0', () => console.log('Portfolio listening on', port))
  const { startWorker } = await import('./flowEngine')
  startWorker(60000)
}
main().catch(() => {
  console.error(
    'Hosted startup failed. Verify configuration, connectivity and initialization.',
  )
  process.exit(1)
})
