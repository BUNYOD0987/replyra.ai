import { app } from './app'

app
.listen(3001)

console.log(
  `🦊 Elysia server is running at http://${app.server?.hostname}:${app.server?.port}`
)
