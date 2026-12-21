import { Elysia } from 'elysia'
import xPaymentHandlers from './handlers'

const initPayment = new Elysia({ prefix: 'api/v1' })
  .use(xPaymentHandlers)

export default initPayment
