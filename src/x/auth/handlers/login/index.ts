import { Elysia } from 'elysia'
import { withEmail } from './email'



const xLogin = new Elysia(
    {
        prefix: '/login',
    }
)
    .use(withEmail)

export default xLogin