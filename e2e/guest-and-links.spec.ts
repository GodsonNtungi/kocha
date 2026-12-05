import { createClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'
import { codeIn, nextEmail, say, signIn, uniqueEmail } from './helpers'

test.beforeAll(async () => {
  // the hourly guest limit is covered by the database tests; lift it so repeated local runs do not hit it
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } })
  await admin.from('app_limits').update({ value: 100000 }).eq('key', 'guest_signups_per_hour')
})

async function startGuest(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try as a guest' }).click()
  await page.waitForURL('**/chat')
  await expect(page.getByRole('region', { name: 'Guest session' })).toContainText('deleted after 24 hours')
}

test('starting a guest session labels only the guest button, and loads the chat once @phone', async ({ page }) => {
  await page.goto('/')
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/auth/v1/signup', async (route) => {
    await held
    await route.continue()
  })
  const chatLoads: string[] = []
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/chat') chatLoads.push(r.url())
  })

  await page.getByRole('button', { name: 'Try as a guest' }).click()
  await expect(page.getByRole('button', { name: 'Starting your guest session...' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Email me a code' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Sending...' })).toHaveCount(0)

  release()
  await page.waitForURL('**/chat')
  await expect(page.getByRole('heading', { name: 'What are you working on?' })).toBeVisible()
  expect(chatLoads).toHaveLength(1)
})

test('guests can coach without an email, with a lower daily cap @phone', async ({ page }) => {
  await startGuest(page)
  const reply = await say(page, 'Everyone will definitely buy my solar lamps.')
  await expect(reply).toContainText('push back')
  for (let i = 0; i < 2; i++) await page.request.post('/api/chat', { data: { message: `ping ${i}` } })
  const blocked = await page.request.post('/api/chat', { data: { message: 'one more' } })
  expect(blocked.status()).toBe(429)
  expect((await blocked.json()).error).toContain('Guest sessions get 3 messages a day')
  await page.goto('/memory')
  await expect(page.getByText('Deletes this guest session')).toBeVisible()
})

test('a guest can keep their data by adding an email', async ({ page }) => {
  await startGuest(page)
  await say(page, 'My startup is a bus ticketing app for Dodoma.')
  await page.getByTestId('proposal').first().getByRole('button', { name: 'Remember' }).click()
  await expect(page.getByText('You approved 1.')).toBeVisible()

  const email = uniqueEmail('convert')
  await page.getByRole('button', { name: 'Keep it: add email' }).click()
  await page.getByLabel('Email').fill(email)
  const change = await nextEmail(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByLabel('Code from the email').fill(codeIn(await change()))
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByRole('region', { name: 'Guest session' })).toHaveCount(0)

  // signing in again with that email finds the same memory
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.waitForURL('/')
  await page.getByLabel('Email').fill(email)
  const signin = await nextEmail(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await page.getByLabel('Code').fill(codeIn(await signin()))
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/chat')
  await page.goto('/memory')
  await expect(page.getByText('Bus ticketing app for Dodoma', { exact: false })).toBeVisible()
})

async function requestLink(page: import('@playwright/test').Page, email: string) {
  await page.goto('/')
  await page.getByLabel('Email').fill(email)
  const next = await nextEmail(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  const mail = await next()
  return new URL(mail.HTML.match(/href="([^"]+)"/)![1].replace(/&amp;/g, '&'))
}

test('the link in the email signs you in, even in another browser', async ({ page, browser }) => {
  const link = await requestLink(page, uniqueEmail('link'))
  const other = await browser.newPage()
  await other.goto(`/auth/callback${link.search}`)
  await expect(other).toHaveURL(/\/chat$/)
})

// a new user's first email is a sign-up confirmation, so the verify type is signup
test('a PKCE link (?code=) signs you in in the same browser, also when it lands on the home page', async ({ page }) => {
  const link = await requestLink(page, uniqueEmail('pkce'))
  const tokenHash = link.searchParams.get('token_hash')!
  const verify = new URL(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/verify`)
  verify.search = new URLSearchParams({ token: tokenHash, type: 'signup', redirect_to: 'http://localhost:3100/' }).toString()
  await page.goto(verify.toString())
  await expect(page).toHaveURL(/\/chat$/)
})

test('a broken or expired link explains what to do instead', async ({ page }) => {
  await page.goto('/?code=not-a-real-code')
  await expect(page).toHaveURL(/link=failed/)
  await expect(page.getByText('Enter the code from the email instead', { exact: false })).toBeVisible()
  await page.goto('/?error=access_denied&error_code=otp_expired')
  await expect(page.getByText('Enter the code from the email instead', { exact: false })).toBeVisible()
})

test('offline page only when the device is offline', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.goto('/memory').catch(() => {})
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible()
  await context.setOffline(false)

  // online, but the page request fails: the browser's own error, not "You are offline"
  await context.route('**/chat', (route) => route.abort('connectionfailed'))
  await page.goto('/chat').catch(() => {})
  await expect(page.getByRole('heading', { name: 'You are offline' })).toHaveCount(0)
})

test('a user created earlier but never confirmed can ask for a new code and sign in', async ({ page }) => {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } })
  const email = uniqueEmail('unconfirmed')
  const { error } = await admin.auth.admin.createUser({ email, email_confirm: false })
  expect(error).toBeNull()
  await signIn(page, email)
  await expect(page.getByText('What are you working on?')).toBeVisible()
})

test('a code pasted with spaces still works', async ({ page }) => {
  const email = uniqueEmail('spaces')
  await page.goto('/')
  await page.getByLabel('Email').fill(email)
  const mail = await nextEmail(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  const code = codeIn(await mail())
  await page.getByLabel('Code').fill(`${code.slice(0, 3)} ${code.slice(3)}`)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/chat')
})
