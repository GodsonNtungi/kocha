import { expect, type Page } from '@playwright/test'

const MAILPIT = 'http://127.0.0.1:54324'

export const uniqueEmail = (label: string) => `e2e-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@kocha.test`

async function ids(email: string): Promise<string[]> {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
  return ((await res.json()) as { messages: { ID: string }[] }).messages.map((m) => m.ID)
}

// Call before the action that sends mail; the returned function waits for the next new message.
export async function nextEmail(email: string): Promise<() => Promise<{ Text: string; HTML: string }>> {
  const seen = new Set(await ids(email))
  return async () => {
    for (let i = 0; i < 40; i++) {
      const fresh = (await ids(email)).find((id) => !seen.has(id))
      if (fresh) return (await fetch(`${MAILPIT}/api/v1/message/${fresh}`)).json()
      await new Promise((r) => setTimeout(r, 250))
    }
    throw new Error(`no new email for ${email}`)
  }
}

export const codeIn = (mail: { Text: string }) => mail.Text.match(/\b(\d{6,10})\b/)![1]

export async function signIn(page: Page, email: string) {
  await page.goto('/')
  await page.getByLabel('Email').fill(email)
  const mail = await nextEmail(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await page.getByLabel('Code').fill(codeIn(await mail()))
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/chat')
}

export async function say(page: Page, text: string) {
  const before = await page.getByTestId('coach-message').count()
  await page.getByLabel('Message to Kocha').fill(text)
  await page.getByRole('button', { name: 'Send' }).click()
  const reply = page.getByTestId('coach-message').nth(before)
  await expect(page.getByRole('status')).toHaveText('Kocha replied')
  return reply
}
