import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { requireAuth } from '../auth.js'
import { listAccounts } from './accounts.js'
import { listCategories } from './categories.js'
import { listTransactions } from './transactions.js'
import { getSummary } from './summary.js'
import { listBudgets } from './budgets.js'
import { listRecurring } from './recurring.js'
import { listCooling } from './cooling.js'
import { listDebts } from './debts.js'
import { listReceivables } from './receivables.js'

type RouteHandler = (c: Context, db: DbClient) => Promise<Response>

async function invokeJson<T>(
  c: Context,
  db: DbClient,
  handler: RouteHandler,
  queryOverrides?: Record<string, string>,
): Promise<T> {
  let captured: unknown = undefined
  const baseReq = c.req

  const subReq = {
    raw: baseReq.raw,
    url: baseReq.url,
    method: baseReq.method,
    header: (name?: string) => (name !== undefined ? baseReq.header(name) : baseReq.header()),
    query: (key?: string) => {
      if (key !== undefined) {
        if (queryOverrides && key in queryOverrides) {
          return queryOverrides[key]
        }
        return baseReq.query(key)
      }
      return {
        ...baseReq.query(),
        ...(queryOverrides || {}),
      }
    },
  }

  const subC = {
    req: subReq,
    json: (data: unknown) => {
      captured = data
      return new Response(null, { status: 200 })
    },
  }

  const res = await handler(subC as unknown as Context, db)
  if (captured !== undefined) {
    return captured as T
  }
  return (await res.json()) as T
}

export async function getBootstrap(c: Context, db: DbClient): Promise<Response> {
  // Authenticate once up front so authRequestCache serves all 9 sub-handlers
  // with zero duplicate `sessions JOIN users` database queries.
  await requireAuth(c, db)

  const month = c.req.query('month')
  const txLimit = c.req.query('limit') || '150'
  const monthQuery = month ? { month } : undefined

  // Run listAccounts first so daily interest accrual completes before summary
  // and transactions are read (avoids race conditions on newly accrued rows).
  const accounts = await invokeJson<unknown>(c, db, listAccounts)

  const [
    categories,
    transactions,
    summary,
    budgets,
    recurring,
    cooling,
    debts,
    receivables,
  ] = await Promise.all([
    invokeJson<unknown>(c, db, listCategories),
    invokeJson<unknown>(c, db, listTransactions, { limit: txLimit }),
    invokeJson<unknown>(c, db, getSummary, monthQuery),
    invokeJson<unknown>(c, db, listBudgets, monthQuery),
    invokeJson<unknown>(c, db, listRecurring),
    invokeJson<unknown>(c, db, listCooling),
    invokeJson<unknown>(c, db, listDebts),
    invokeJson<unknown>(c, db, listReceivables),
  ])

  return c.json({
    accounts,
    categories,
    transactions,
    summary,
    budgets,
    recurring,
    cooling,
    debts,
    receivables,
  })
}
