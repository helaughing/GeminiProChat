import type { ListingRecord } from './types'

export async function randomDelay([min, max]: [number, number] = [400, 1200]) {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min
  return new Promise(resolve => setTimeout(resolve, ms))
}

export function nowISO() {
  return new Date().toISOString()
}

export function parseCookieString(cookieString: string, domain = '.douyin.com') {
  return cookieString
    .split(';')
    .map(s => s.trim())
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf('=')
      if (eq === -1) return null
      const name = pair.slice(0, eq).trim()
      const value = pair.slice(eq + 1).trim()
      return {
        name,
        value,
        domain,
        path: '/',
      } as const
    })
    .filter(Boolean) as { name: string, value: string, domain: string, path: string }[]
}

export function normalizeRecord(partial: Omit<ListingRecord, 'capturedAt' | 'source'> & { source?: ListingRecord['source'] }): ListingRecord {
  return {
    source: partial.source ?? 'douyin',
    sourceUrl: partial.sourceUrl,
    title: partial.title || '',
    description: partial.description ?? undefined,
    price: partial.price ?? null,
    priceText: partial.priceText,
    area: partial.area ?? null,
    areaUnit: partial.areaUnit ?? null,
    publishTime: partial.publishTime ?? null,
    location: partial.location ?? null,
    contact: partial.contact ?? null,
    capturedAt: nowISO(),
  }
}

export function tryParsePrice(text?: string | null): { price?: number | null, priceText?: string } {
  if (!text) return { price: null, priceText: '' }
  const cleaned = text.replace(/[,，]/g, '')
  // Try to capture numbers possibly followed by 万/千/元
  const m = cleaned.match(/([0-9]+(?:\.[0-9]+)?)\s*(万|千|元|W)?/)
  if (!m) return { price: null, priceText: text }
  const num = parseFloat(m[1])
  const unit = m[2]
  let price = num
  if (unit === '万' || unit?.toLowerCase() === 'w') price = num * 10000
  if (unit === '千') price = num * 1000
  return { price, priceText: text }
}

export function tryParseArea(text?: string | null): { area?: number | null, areaUnit?: 'mu' | 'sqm' | null } {
  if (!text) return { area: null, areaUnit: null }
  const cleaned = text.replace(/[,，\s]/g, '')
  // prioritize 亩, fallback to 平方米/㎡
  const mu = cleaned.match(/([0-9]+(?:\.[0-9]+)?)\s*(亩)/)
  if (mu) return { area: parseFloat(mu[1]), areaUnit: 'mu' }
  const sqm = cleaned.match(/([0-9]+(?:\.[0-9]+)?)\s*(平米|平方米|㎡|m2|m\^2)/i)
  if (sqm) return { area: parseFloat(sqm[1]), areaUnit: 'sqm' }
  return { area: null, areaUnit: null }
}

export function tryParsePublishTime(text?: string | null): string | null {
  if (!text) return null
  const trimmed = text.trim()
  // If it's already ISO-like
  if (/\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed
  // Chinese relative times like "3天前"
  const rel = trimmed.match(/(\d+)\s*(分钟|小时|天|周|月|年)前/)
  if (rel) {
    const n = parseInt(rel[1], 10)
    const unit = rel[2]
    const d = new Date()
    const map: Record<string, number> = {
      分钟: 60 * 1000,
      小时: 60 * 60 * 1000,
      天: 24 * 60 * 60 * 1000,
      周: 7 * 24 * 60 * 60 * 1000,
      月: 30 * 24 * 60 * 60 * 1000,
      年: 365 * 24 * 60 * 60 * 1000,
    }
    const ms = map[unit] * n
    return new Date(d.getTime() - ms).toISOString()
  }
  return trimmed
}
