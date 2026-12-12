import { Elysia } from 'elysia'
import { withEmail } from './email'



const xSignup = new Elysia(
    {
        prefix: '/signup',
    }
)
    .use(withEmail)

export default xSignup