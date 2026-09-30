import { API_URL, cleanupByEmail, expect, register, test, testEmail } from "./helpers"

// По этому ответу сайт решает, показывать ли форму регистрации и куда ведут
// кнопки «Начать» (apps/web/src/lib/signups.ts). Он обязан совпадать с тем, что
// на деле делает /sign-up/email: иначе посетитель снова заполнит форму, которая
// откажет только после отправки. Тест верен при любом SIGNUPS_CLOSED.
test("signup-status совпадает с тем, что пропускает /sign-up/email", async () => {
  const res = await fetch(`${API_URL}/auth/signup-status`)
  expect(res.status).toBe(200)
  const { open } = (await res.json()) as { open: unknown }
  expect(typeof open).toBe("boolean")

  const email = testEmail()
  try {
    const signup = await register(email)
    if (open) {
      expect(signup.status).toBe(200)
    } else {
      expect(signup.status).toBe(400)
      expect(signup.body?.code).toBe("EMAIL_PASSWORD_SIGN_UP_DISABLED")
    }
  } finally {
    await cleanupByEmail(email)
  }
})
