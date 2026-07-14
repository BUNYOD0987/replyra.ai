import Elysia from "elysia";
import { usersController } from "./users/controller";
import { adminController } from "./admin/controller";
import { postsController } from "./posts/controller";
import { checkoutController } from "./checkout/controller";

export const v1Controllers = new Elysia({
  name: "v1Controllers",
  prefix: "/api/v1",
})
  .use(usersController)
  .use(adminController)
  .use(postsController)
  .use(checkoutController);