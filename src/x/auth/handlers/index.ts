import { Elysia } from 'elysia'
import { loadConfig } from '../../../libs';
import xSignup from './signup';
import xLogin from './login';
import xVerify from './verify';
import { xReset } from './reset';
import { xResend } from './resend';
import { xChangePassword } from './change-password';
import { xRefresh } from './refresh';
import { xLogout } from './logout';
const config = await loadConfig('auth');

const xAuthHandlers = new Elysia(
    {
        prefix: '/auth',
        tags: [`${!config.service.enabled ? "Auth Module" : "Auth"}`],
    }
)
    .use(xSignup)
    .use(xLogin)
    .use(xVerify)
    .use(xReset)
    .use(xResend)
    .use(xChangePassword)
    .use(xRefresh)
    .use(xLogout)

export default xAuthHandlers