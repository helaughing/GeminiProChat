import { tryParseArea, tryParsePrice, tryParsePublishTime } from '../utils'
import type { ListingRecord } from '../types'

function extractPhoneNumbers(text: string): string[] {
  const phones = new Set<string>()
  const re = /(?:\+?86[-\s]?)?(1[3-9]\d{9})/g // simple Mainland China mobile regex
  let m: RegExpExecArray | null
  // eslint-disable-next-line no-cond-assign
  while ((m = re.exec(text))) phones.add(m[1])
  return Array.from(phones)
}

export async function parseDouyinVideoPage(page: any, url: string): Promise<Partial<ListingRecord>> {
  const data = await page.evaluate(() => {
    const getMeta = (name: string) => document.querySelector(`meta[name="${name}"]`)?.getAttribute('content')
      || document.querySelector(`meta[property="${name}"]`)?.getAttribute('content')

    const title = document.querySelector('h1, h2')?.textContent
      || getMeta('og:title') || getMeta('twitter:title') || document.title
    const desc = document.querySelector('meta[name="description"]')?.getAttribute('content')
      || getMeta('og:description') || ''

    const timeEl = document.querySelector('time')
    const publishTime = timeEl?.getAttribute('datetime') || timeEl?.textContent || getMeta('article:published_time') || ''

    const allText = document.body?.innerText || ''

    let location = ''
    // try to find labels like 位置/地址
    const mLoc = allText.match(/(位置|定位|地址)[：:]?\s*([\u4E00-\u9FA5A-Za-z0-9\-#·\s]+)/)
    if (mLoc) location = (mLoc[2] || '').trim()

    return { title, desc, publishTime, allText, location }
  })

  const { price, priceText } = tryParsePrice(`${data.title} ${data.desc}`)
  const { area, areaUnit } = tryParseArea(`${data.title} ${data.desc}`)
  const publishTime = tryParsePublishTime(data.publishTime || null)
  const phones = extractPhoneNumbers(`${data.desc}\n${data.allText}`)
  const contact = phones.join(', ') || null

  return {
    sourceUrl: url,
    title: (data.title || '').trim(),
    description: (data.desc || '').trim(),
    price: price ?? null,
    priceText,
    area: area ?? null,
    areaUnit: areaUnit ?? null,
    publishTime: publishTime ?? null,
    location: data.location || null,
    contact,
  } as Partial<ListingRecord>
}

export async function parseDouyinAuthorPage(page: any): Promise<Pick<ListingRecord, 'contact' | 'location' | 'description'>> {
  const data = await page.evaluate(() => {
    const allText = document.body?.innerText || ''
    const bio = (document.querySelector('[data-e2e="user-bio"]')?.textContent || '').trim()
    let location = ''
    const locEl = Array.from(document.querySelectorAll('span, div')).find(el => /所在地|位置|地址/.test(el.textContent || ''))
    if (locEl) location = locEl.textContent || ''
    return { allText, bio, location }
  })
  const phones = extractPhoneNumbers(`${data.allText}\n${data.bio}`)
  return {
    contact: phones.join(', ') || null,
    location: data.location || null,
    description: data.bio || undefined,
  }
}
