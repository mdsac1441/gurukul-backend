import { Elysia } from 'elysia'
import cors from '@elysiajs/cors'
import swagger from '@elysiajs/swagger'
import initPayment from './initTransaction'
import { loadConfig } from '../../libs';

const config = await loadConfig('payment');

const PORT = config.service.port
const HOST = config.service.host

const app = new Elysia()
  .use(cors())
  .use(swagger(
    {
      path: '/swagger',
      documentation: {
        info: {
          title: "MetaflowX Payment Service of Gurukulcc API",
          version: "1.0.0",
          description: "MetaflowX Payment Service of Gurukulcc API Documentation"
        },
        servers: [
          {
            url: `${HOST === "localhost" ? `http://localhost:${PORT}` : `https://${HOST}`}`,
            description: "Payment Server Running",
          },
        ],
      }

    }
  ))
  .get("/health", ({ set }) => {
    set.status = 200
    return { success: true, message: "MetaflowX Payment Service of Gurukulcc API Server is Healthy" }
  }, {
    tags: ["Health"],
  })
  .use(initPayment)
  .listen(PORT)

console.log(`🦊 MetaflowX Payment Service of Gurukulcc API running at ${app.server?.hostname}:${app.server?.port}`)
