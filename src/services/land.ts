import { promises as fs } from 'fs'
import path from 'path'

export interface LandListing {
  id: string
  title: string
  summary?: string
  link: string
  category?: string
  price?: number | null
  acreage?: number | null
  location?: string
  source?: string
  listedAt?: string
  fetchedAt?: string
  updatedAt?: string
  createdAt?: string
  // bucket for anything else
  meta?: Record<string, unknown>
}

interface StoreShape {
  items: LandListing[]
  meta: {
    createdAt: string
    updatedAt: string
    lastCrawledAt?: string
  }
}

export interface CrawlStats {
  added: number
  updated: number
  removed: number
  total: number
}

export interface CrawlJobState {
  running: boolean
  startedAt?: string
  finishedAt?: string
  lastDurationMs?: number
  lastError?: string
  lastStats?: CrawlStats
}

const DATA_DIR = path.resolve(process.cwd(), '.data')
const STORE_FILE = path.join(DATA_DIR, 'land-listings.json')
const LOCK_FILE = path.join(DATA_DIR, 'land-crawl.lock')
const SEED_FILE = path.resolve(process.cwd(), 'src', 'seed', 'land-seed.json')

function nowISO() {
  return new Date().toISOString()
}

async function ensureDataDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true })
  } catch (_) {}
}

async function fileExists(p: string) {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

class LandService {
  private store: StoreShape | null = null
  private job: CrawlJobState = { running: false }

  async init() {
    await ensureDataDir()
    if (!(await fileExists(STORE_FILE))) {
      // Attempt to load seed
      await this.loadSeed()
    } else {
      await this.load()
      if (!this.store || this.store.items.length === 0)
        await this.loadSeed()
    }
  }

  getJob(): CrawlJobState {
    return this.job
  }

  private async load() {
    try {
      const content = await fs.readFile(STORE_FILE, 'utf8')
      this.store = JSON.parse(content) as StoreShape
    } catch (e) {
      this.store = { items: [], meta: { createdAt: nowISO(), updatedAt: nowISO() } }
    }
  }

  private async save() {
    if (!this.store) return
    await ensureDataDir()
    this.store.meta.updatedAt = nowISO()
    try {
      await fs.writeFile(STORE_FILE, JSON.stringify(this.store, null, 2))
    } catch (_) {
      // ignore write failures (e.g., read-only FS in serverless) and keep in-memory state
    }
  }

  private async loadSeed() {
    try {
      const seedExists = await fileExists(SEED_FILE)
      let items: LandListing[] = []
      if (seedExists) {
        const raw = await fs.readFile(SEED_FILE, 'utf8')
        const parsed = JSON.parse(raw) as LandListing[]
        items = parsed.map(it => ({
          ...it,
          id: it.id || this.generateId(it),
          fetchedAt: it.fetchedAt || nowISO(),
          createdAt: it.createdAt || nowISO(),
          updatedAt: it.updatedAt || nowISO(),
        }))
      }
      this.store = {
        items,
        meta: { createdAt: nowISO(), updatedAt: nowISO() },
      }
      await this.save()
    } catch (e) {
      // initialize empty store
      this.store = { items: [], meta: { createdAt: nowISO(), updatedAt: nowISO() } }
      await this.save()
    }
  }

  private generateId(it: Partial<LandListing>): string {
    return Buffer.from(`${it.source || 'seed'}:${it.link || it.title || Math.random()}`)
      .toString('base64')
      .replace(/=/g, '')
      .slice(0, 22)
  }

  async list(params: { page?: number, pageSize?: number, q?: string, category?: string | string[] }) {
    if (!this.store) await this.init()
    const page = Math.max(1, Math.floor(params.page || 1))
    const pageSize = Math.min(100, Math.max(1, Math.floor(params.pageSize || 20)))
    const q = (params.q || '').toLowerCase().trim()
    const cats = Array.isArray(params.category) ? params.category : (params.category ? [params.category] : [])

    let items = this.store!.items

    if (cats.length) {
      const s = new Set(cats.map(c => c.toLowerCase()))
      items = items.filter(x => (x.category ? s.has(x.category.toLowerCase()) : false))
    }

    if (q) {
      const fields = ['title', 'summary', 'location', 'source', 'category'] as const
      items = items.filter(x => fields.some(f => (x[f] || '')?.toString().toLowerCase().includes(q)))
    }

    const total = items.length
    const start = (page - 1) * pageSize
    const end = start + pageSize
    const pageItems = items.slice(start, end)

    const categories = this.getCategoryFacets(items)

    return {
      items: pageItems,
      page,
      pageSize,
      total,
      pages: Math.ceil(total / pageSize),
      hasNext: end < total,
      hasPrev: start > 0,
      categories,
      job: this.job,
      dataset: {
        updatedAt: this.store!.meta.updatedAt,
        lastCrawledAt: this.store!.meta.lastCrawledAt || null,
      },
    }
  }

  private getCategoryFacets(items: LandListing[]) {
    const map = new Map<string, number>()
    for (const it of items) {
      if (!it.category) continue
      const key = it.category
      map.set(key, (map.get(key) || 0) + 1)
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }))
  }

  async exportCSV() {
    if (!this.store) await this.init()
    const header = [
      'id', 'title', 'summary', 'link', 'category', 'price', 'acreage', 'location', 'source', 'listedAt', 'fetchedAt', 'updatedAt', 'createdAt',
    ]

    const lines: string[] = []
    lines.push(header.join(','))

    for (const it of this.store!.items) {
      const row = [
        it.id,
        it.title,
        it.summary || '',
        it.link,
        it.category || '',
        it.price ?? '',
        it.acreage ?? '',
        it.location || '',
        it.source || '',
        it.listedAt || '',
        it.fetchedAt || '',
        it.updatedAt || '',
        it.createdAt || '',
      ]
        .map(v => this.csvEscape(String(v)))
        .join(',')

      lines.push(row)
    }

    const csv = lines.join('\n')

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder()
        controller.enqueue(enc.encode(csv))
        controller.close()
      },
    })

    return stream
  }

  private csvEscape(value: string) {
    if (value.includes('"') || value.includes(',') || value.includes('\n')) return `"${value.replace(/"/g, '""')}"`
    return value
  }

  async crawl(): Promise<CrawlStats> {
    // Basic in-process and file-based lock
    if (this.job.running) throw new Error('Crawl already running')
    await ensureDataDir()
    if (await fileExists(LOCK_FILE)) {
      // stale lock guard: if older than 30 minutes, ignore
      try {
        const stat = await fs.stat(LOCK_FILE)
        const ageMs = Date.now() - stat.mtimeMs
        if (ageMs < 30 * 60 * 1000) throw new Error('Crawl lock exists')
      } catch (_) {
        // ignore
      }
    }

    this.job = { running: true, startedAt: nowISO() }
    try {
      await fs.writeFile(LOCK_FILE, String(Date.now()))
    } catch (_) {}

    const start = Date.now()
    try {
      if (!this.store) await this.init()

      const fetched = await this.runCrawler()

      const index = new Map<string, LandListing>()
      for (const it of this.store!.items) index.set(it.id, it)

      let added = 0
      let updated = 0

      for (const it of fetched) {
        const id = it.id || this.generateId(it)
        const existing = index.get(id)
        if (!existing) {
          const item: LandListing = { ...it, id, fetchedAt: nowISO(), createdAt: nowISO(), updatedAt: nowISO() }
          this.store!.items.push(item)
          added++
        } else {
          // simple update: overwrite basic fields
          existing.title = it.title || existing.title
          existing.summary = it.summary || existing.summary
          existing.link = it.link || existing.link
          existing.category = it.category || existing.category
          existing.price = it.price ?? existing.price
          existing.acreage = it.acreage ?? existing.acreage
          existing.location = it.location || existing.location
          existing.source = it.source || existing.source
          existing.listedAt = it.listedAt || existing.listedAt
          existing.meta = { ...(existing.meta || {}), ...(it.meta || {}) }
          existing.updatedAt = nowISO()
          updated++
        }
      }

      // In this stub we don't remove items; could add retention logic here
      const removed = 0

      this.store!.meta.lastCrawledAt = nowISO()
      await this.save()

      const stats: CrawlStats = { added, updated, removed, total: this.store!.items.length }

      this.job.running = false
      this.job.finishedAt = nowISO()
      this.job.lastDurationMs = Date.now() - start
      this.job.lastError = undefined
      this.job.lastStats = stats

      // remove lock
      try { await fs.unlink(LOCK_FILE) } catch (_) {}

      return stats
    } catch (err: any) {
      this.job.running = false
      this.job.finishedAt = nowISO()
      this.job.lastDurationMs = Date.now() - start
      this.job.lastError = err?.message || String(err)
      try { await fs.unlink(LOCK_FILE) } catch (_) {}
      throw err
    }
  }

  private async runCrawler(): Promise<Partial<LandListing>[]> {
    // This is a placeholder crawler that just re-reads the seed and pretends it's new data.
    // In a real implementation, you would crawl target websites and normalize the results.
    try {
      const raw = await fs.readFile(SEED_FILE, 'utf8')
      const parsed = JSON.parse(raw) as LandListing[]
      // Simulate that some items may have changed timestamps
      return parsed.map(it => ({ ...it, fetchedAt: nowISO() }))
    } catch {
      return []
    }
  }
}

let instance: LandService | null = null

export function getLandService() {
  if (!instance) instance = new LandService()
  return instance
}
