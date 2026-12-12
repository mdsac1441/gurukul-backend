import Elysia from 'elysia'
import xAuthAdapter from './x/auth/adapter'
import xUserAdapter from './x/user/adpater'


const initX = new Elysia({ prefix: 'api/v1' })
    .get("/ping", () => {
        return {}
    }, {
        tags: ["Ping"],
        detail: {
            description: "Ping the server to check if it's running",
        }

    })
    .get("/time", () => {
        return { serverTime: Date.now() }
    }, {
        tags: ["Time"],
        detail: {
            description: "Get the current server time",
        }
    })
    .use(xAuthAdapter)
    .use(xUserAdapter)

export default initX
