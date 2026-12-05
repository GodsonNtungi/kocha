const num = (v: string | undefined, fallback: number) => {
  const n = Number(v)
  return v && Number.isFinite(n) && n >= 0 ? n : fallback
}

export const limits = {
  messageChars: 4000,
  memoryChars: 500,
  historyMessages: 12,
  maxReplyTokens: 900,
  leanReplyTokens: 400,
  dailyMessages: num(process.env.USER_DAILY_MESSAGE_CAP, 40),
  guestDailyMessages: num(process.env.GUEST_DAILY_MESSAGE_CAP, 10),
  perMinute: num(process.env.USER_PER_MINUTE_CAP, 6),
  embedPerMinute: 20,
  embedDaily: 200,
  dailyBudgetUsd: num(process.env.GLOBAL_DAILY_BUDGET_USD, 0.1),
}

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

export function isAdmin(email: string | undefined | null) {
  return !!email && adminEmails().includes(email.toLowerCase())
}
