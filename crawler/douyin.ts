import { chromium, devices } from 'playwright'
import { normalizeRecord, parseCookieString, randomDelay } from './utils'
import { parseDouyinAuthorPage, parseDouyinVideoPage } from './parsers/douyin'
import { openDB } from './db'
import type { CrawlOptions, CrawlResult, ListingRecord } from './types'

const iPhone13 = devices['iPhone 13']

async function injectCookies(context: any, cookiesString?: string, extraCookies?: CrawlOptions['cookies']) {
  const cookies = [
    ...(cookiesString ? parseCookieString(cookiesString) : []),
    ...(extraCookies || []),
  ].map(c => ({
    name: c.name,
    value: c.value,
    domain: c.domain || '.douyin.com',
    path: c.path || '/',
    httpOnly: Boolean((c as any).httpOnly),
    secure: (c as any).secure ?? true,
    sameSite: (c as any).sameSite || 'Lax',
  }))
  if (cookies.length) await context.addCookies(cookies as any)
}

async function collectVideoLinks(page: any, limit: number): Promise<string[]> {
  const urls = new Set<string>()
  for (let i = 0; i < 10 && urls.size < limit; i += 1) {
    const links: string[] = await page.$eval('a', as => as.map(a => (a as HTMLAnchorElement).href).filter(Boolean))
    links.forEach((href) => {
      if (/douyin\.com\/video\//.test(href)) urls.add(href.split('?')[0])
    })
    if (urls.size >= limit) break
    await page.mouse.wheel(0, 1200)
    await randomDelay([600, 1200])
  }
  return Array.from(urls).slice(0, limit)
}

async function parseVideoAndMaybeAuthor(context: any, videoUrl: string): Promise<Partial<ListingRecord> | null> {
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)
  try {
    await page.goto(videoUrl, { waitUntil: 'domcontentloaded' })
    await randomDelay([500, 1200])
    const partial = await parseDouyinVideoPage(page, videoUrl)

    // try to find author link
    let authorUrl: string | null = null
    try {
      authorUrl = await page.$eval('a[href*="/user/"]', a => (a as HTMLAnchorElement).href)
    } catch {}

    if (authorUrl) {
      const authorPage = await context.newPage()
      try {
        await authorPage.goto(authorUrl, { waitUntil: 'domcontentloaded' })
        await randomDelay([500, 1000])
        const authorInfo = await parseDouyinAuthorPage(authorPage)
        return { ...partial, ...authorInfo }
      } finally {
        await authorPage.close()
      }
    }

    return partial
  } catch {
    return null
  } finally {
    await page.close()
  }
}

export async function crawlDouyinListings(opts: CrawlOptions): Promise<CrawlResult> {
  const headless = opts.headless ?? true
  const maxPer = opts.maxResultsPerQuery ?? 20
  const timeoutMs = opts.timeoutMs ?? 30_000

  const browser = await chromium.launch({
    headless,
  })

  const context = await browser.newContext({
    ...iPhone13,
    userAgent: iPhone13.userAgent,
    viewport: iPhone13.viewport,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  })

  await injectCookies(context, opts.cookiesString, opts.cookies)

  const errors: CrawlResult['errors'] = []
  const listings: ListingRecord[] = []

  const queries = opts.queries.map(q => (typeof q === 'string' ? { query: q, maxResults: maxPer } : { query: q.query, maxResults: q.maxResults ?? maxPer }))

  const db = opts.persistToDB ? openDB(opts.dbPath) : null

  try {
    for (const { query, maxResults } of queries) {
      const page = await context.newPage()
      page.setDefaultTimeout(timeoutMs)
      try {
        const url = `https://www.douyin.com/search/${encodeURIComponent(query)}?type=general`
        await page.goto(url, { waitUntil: 'domcontentloaded' })
        await randomDelay(opts.randomDelayMs ?? [600, 1200])

        const videoUrls = await collectVideoLinks(page, maxResults!)
        for (const vUrl of videoUrls) {
          const partial = await parseVideoAndMaybeAuthor(context, vUrl)
          if (!partial) {
            errors.push({ url: vUrl, reason: 'parse-failed' })
            continue
          }
          const rec = normalizeRecord({ ...partial, source: 'douyin' })
          listings.push(rec)
          if (db) db.insert(rec)
          await randomDelay(opts.randomDelayMs ?? [400, 900])
        }
      } catch (e: any) {
        errors.push({ reason: e?.message || 'unknown-error' })
      } finally {
        await page.close()
      }
    }
  } finally {
    if (db) db.close()
    await context.close()
    await browser.close()
  }

  return { listings, errors }
}
