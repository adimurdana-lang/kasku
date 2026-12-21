import { handle } from 'hono/vercel'
import { createApp } from '../server/app.js'

const app = createApp()
const vercelHandler = handle(app)

export const GET = vercelHandler
export const POST = vercelHandler
export const PUT = vercelHandler
export const PATCH = vercelHandler
export const DELETE = vercelHandler
export const OPTIONS = vercelHandler
export const HEAD = vercelHandler
