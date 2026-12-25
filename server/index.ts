import { startWorker } from './flowEngine'
import 'dotenv/config'
import { app } from './app'
if (process.env.RENDER || process.env.NODE_ENV === 'production')
  throw Error('Use npm start for hosted mode')
const port = Number(process.env.API_PORT || 3001)
app.listen(port, '127.0.0.1', () => console.log('API ready on', port))

startWorker()
