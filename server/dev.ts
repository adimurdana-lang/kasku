import 'dotenv/config'
import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { createDbClient, ensureDbReady, resolveDbUrl } from './db.js'

const port = Number(process.env.PORT || 3001)
const hostname = process.env.BIND_ADDR?.trim() || '127.0.0.1'
const dbUrl = resolveDbUrl()
const db = createDbClient(dbUrl)

await ensureDbReady(db, dbUrl)

const app = createApp({ db })

serve(
  {
    fetch: app.fetch,
    port,
    hostname,
  },
  (info) => {
    console.log(
      `KasKu v1.2.1 API running on http://${info.address}:${info.port} (DB: ${dbUrl.startsWith('file:') ? dbUrl : 'Turso Cloud'})`,
    )
  },
)
