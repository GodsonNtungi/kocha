import { NextResponse } from 'next/server'

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const fail = (status: number, error: string) => json({ error }, status)

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

// Reads a JSON body with a hard size limit, before parsing.
export async function readBody(req: Request, maxBytes = 16_000): Promise<Record<string, unknown> | null> {
  const text = await req.text()
  if (text.length > maxBytes) return null
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

export const todayUtc = () => new Date().toISOString().slice(0, 10)

export const daysAgoIso = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
