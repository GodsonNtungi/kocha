import { expect, type Page } from '@playwright/test'

const MAILPIT = 'http://127.0.0.1:54324'

export const uniqueEmail = (label: string) => `e2e-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@kocha.test`

async function latestCode(email: string, after: number): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    const { messages } = (await res.json()) as { messages: { ID: string; Created: string }[] }
    const fresh = messages.find((m) => Date.parse(m.Created) >= after - 2000)
    if (fresh) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${fresh.ID}`)).json()
      return (msg.Text as string).match(/\b(\d{6})\b/)![1]
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`no code email for ${email}`)
}

export async function signIn(page: Page, email: string) {
  await page.goto('/')
  await page.getByLabel('Email').fill(email)
  const sent = Date.now()
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await page.getByLabel('Code').fill(await latestCode(email, sent))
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
