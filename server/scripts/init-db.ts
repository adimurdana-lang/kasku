import 'dotenv/config'
import { createDbClient, initDatabase, resolveDbUrl } from '../db.js'

const url = resolveDbUrl()
const client = createDbClient(url)
await initDatabase(client, url)
console.log(`KasKu v1.2.1 database schema ready (${url.startsWith('file:') ? url : 'Turso Cloud'})`)
client.close()
