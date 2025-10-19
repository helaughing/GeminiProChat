import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import type { ListingRecord } from '../types'

export interface DB {
  db: any
  insert: (rec: ListingRecord) => number
  bulkInsert: (recs: ListingRecord[]) => number
  getAll: () => ListingRecord[]
  close: () => void
}

function ensureDir(p: string) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true })
}

export function openDB(dbFilePath?: string): DB {
  const baseDir = path.resolve(process.cwd(), 'crawler', 'db')
  ensureDir(baseDir)
  const file = path.resolve(dbFilePath || path.join(baseDir, 'listings.sqlite3'))
  const db = new Database(file)
  db.pragma('journal_mode = WAL')

  db.exec(`CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    source_url TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT,
    price REAL,
    price_text TEXT,
    area REAL,
    area_unit TEXT,
    publish_time TEXT,
    location TEXT,
    contact TEXT,
    captured_at TEXT NOT NULL
  );`)

  const insertStmt = db.prepare(`INSERT OR IGNORE INTO listings
    (source, source_url, title, description, price, price_text, area, area_unit, publish_time, location, contact, captured_at)
    VALUES (@source, @sourceUrl, @title, @description, @price, @priceText, @area, @areaUnit, @publishTime, @location, @contact, @capturedAt)`)
  const getAllStmt = db.prepare('SELECT * FROM listings ORDER BY id DESC')

  const insert = (rec: ListingRecord) => insertStmt.run(rec as any).lastInsertRowid as number
  const bulkInsert = (recs: ListingRecord[]) => {
    const tx = db.transaction((rows: ListingRecord[]) => rows.forEach(r => insertStmt.run(r as any)))
    tx(recs)
    // Not precise count; but OK
    return recs.length
  }

  return {
    db,
    insert,
    bulkInsert,
    getAll: () => getAllStmt.all() as ListingRecord[],
    close: () => db.close(),
  }
}
