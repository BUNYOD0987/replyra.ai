import Elysia from "elysia";
import { ctx } from "../../../lib/context";

export const usersController = new Elysia({
  name: "usersController",
  prefix: "/users"
})
.use(ctx);