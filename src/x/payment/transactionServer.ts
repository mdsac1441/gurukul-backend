
import { Elysia } from 'elysia'
import cors from '@elysiajs/cors'
import swagger from '@elysiajs/swagger'
import initTransaction from './initTransaction'
import { loadConfig } from '../../libs';

const config = await loadConfig('transaction');

const PORT = config.service.port 
const HOST = config.service.host 

const app = new Elysia()
  .use(cors())
  .use(swagger(
    {
      path: '/swagger',
      documentation: {
        info: {
          title: "MetaflowX Transaction Service of AizuEx API",
          version: "1.0.0",
          description: "MetaflowX Transaction Service of AizuEx API Documentation"
        },
        servers: [
          {
            url: `${HOST === "localhost" ? "http://localhost:${PORT}" : `https://${HOST}`}`,
            description: " Transaction Server Running",
          },
        ],
      }

    }
  ))
  .get("/health", ({ set }) => {
    set.status = 200
    return { success: true, message: "MetaflowX Transaction Service of AizuEx API Server is Healthy" }
  }, {
    tags: ["Health"],
  })
  .use(initTransaction)
  .listen(PORT)

console.log(`🦊 MetaflowX Transaction Service of AizuEx API running at ${app.server?.hostname}:${app.server?.port}`)
