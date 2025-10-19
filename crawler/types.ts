export type Source = 'douyin'

export interface ListingRecord {
  id?: number
  source: Source
  sourceUrl: string
  title: string
  description?: string
  price?: number | null
  priceText?: string
  area?: number | null
  areaUnit?: 'mu' | 'sqm' | null
  publishTime?: string | null
  location?: string | null
  contact?: string | null
  capturedAt: string
}

export interface CrawlQuery {
  query: string
  maxResults?: number
}

export interface CookieParam {
  name: string
  value: string
  domain?: string
  path?: string
  expires?: number
  httpOnly?: boolean
  secure?: boolean
  sameSite?: 'Lax' | 'None' | 'Strict'
}

export interface CrawlOptions {
  queries: Array<string | CrawlQuery>
  maxResultsPerQuery?: number
  headless?: boolean
  randomDelayMs?: [number, number]
  cookiesString?: string
  cookies?: CookieParam[]
  timeoutMs?: number
  persistToDB?: boolean
  dbPath?: string
}

export interface CrawlResult {
  listings: ListingRecord[]
  errors: Array<{ url?: string, reason: string }>
}
