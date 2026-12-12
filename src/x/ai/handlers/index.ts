import { Elysia } from 'elysia'
import { loadConfig } from '../../../libs'

const config = await loadConfig('transaction')

const  xTransactionHandlers = new Elysia(
    {
        prefix: '/tx',
        tags: [`${!config.service.enabled?"Transaction Module":"Transaction"}`],
    }
)

export default xTransactionHandlers 
