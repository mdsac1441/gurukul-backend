import { Elysia } from 'elysia'
import xCourseHandlers from './handlers'

const initCourse = new Elysia({ prefix: 'api/v1' })
  .use(xCourseHandlers)

export default initCourse
