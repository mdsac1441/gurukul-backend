import { Elysia } from "elysia";
import { formatRouteError } from "../helpers";
import xAdminAuthHandlers from "../auth/handlers";
import xCourseAdminHandlers from "../../course/admin/handlers";
import xPaymentAdminHandlers from "../../payment/admin/handlers";
import xTestAdminHandlers from "../../test/admin/handlers";
import xAdminLiveHandlers from "../../live/admin/handlers";

const tag = "Admin";

const xAdminHandlers = new Elysia({
  prefix: "/admin",
  tags: [tag],
})
  .onError(({ code, error, set }) =>
    formatRouteError(set, code, error, "Admin request failed")
  )
  .use(xAdminAuthHandlers)
  .use(xCourseAdminHandlers)
  .use(xPaymentAdminHandlers)
  .use(xTestAdminHandlers)
  .use(xAdminLiveHandlers);

export default xAdminHandlers;
