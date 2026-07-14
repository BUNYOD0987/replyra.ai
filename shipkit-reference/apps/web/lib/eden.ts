import { treaty } from '@elysiajs/eden'
import type { App } from '@workspace/api/src/app'

const app = treaty<App>(
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001',
  {
    fetch: {
      credentials: 'include',
    },
  }
)

export default app