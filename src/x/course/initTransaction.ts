
import { Elysia } from 'elysia'
import xTransactionHandlers from './handlers'

const initTransaction = new Elysia({ prefix: 'api/v1' })
.use(xTransactionHandlers)

export default initTransaction
