import { Elysia, t } from "elysia"
import { SEARCH_MAX, searchWorkspace } from "../../services/search"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/** Поиск по кабинету для палитры ⌘K. Короче двух символов — пустой ответ. */
export const searchModule = new Elysia({ prefix: "/search", tags: ["search"] }).use(authPlugin).get(
  "/",
  async ({ user, query }) => {
    const ws = await requireUserWorkspace(user.id)
    return searchWorkspace(ws.id, query.q ?? "")
  },
  {
    auth: true,
    // Запас по длине — на пробелы по краям; обрезает сам сервис.
    query: t.Object({ q: t.Optional(t.String({ maxLength: SEARCH_MAX * 2 })) }),
  },
)
