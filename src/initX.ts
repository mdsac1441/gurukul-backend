import Elysia from 'elysia'
import xAuthAdapter from './x/auth/adapter'
import xUserAdapter from './x/user/adpater'
import xCourseAdapter from './x/course/adapter'
import xPaymentAdapter from './x/payment/adapter'
import xTestAdapter from './x/test/adapter'
import xAdminAdapter from './x/admin/adapter'
import xLiveAdapter from './x/live/adapter'
import xUploadHandlers from './x/uploads/handlers'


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
    .use(xCourseAdapter)
    .use(xPaymentAdapter)
    .use(xTestAdapter)
    .use(xAdminAdapter)
    .use(xLiveAdapter)
    .use(xUploadHandlers)

export default initX
