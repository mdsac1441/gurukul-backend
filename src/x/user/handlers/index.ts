import { Elysia } from 'elysia'
import { loadConfig } from '../../../libs'
import { formatRouteError } from '../../course/helpers'
import xProfile from './profile'
import { referrals } from './referrals'

const config = await loadConfig('user')

const  xUserHandlers = new Elysia(
    {
        prefix: '/user',
        tags: [`${!config.service.enabled?"User Module":"User"}`],
    }
)
.onError(({ code, error, set }) => formatRouteError(set, code, error, "User request failed"))
.use(xProfile)
.use(referrals)

export default xUserHandlers
