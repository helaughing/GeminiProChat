/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly GEMINI_API_KEY: string
  readonly HTTPS_PROXY: string
  readonly API_BASE_URL: string
  readonly HEAD_SCRIPTS: string
  readonly PUBLIC_SECRET_KEY: string
  readonly SITE_PASSWORD: string
  readonly OPENAI_API_MODEL: string
  readonly PUBLIC_MAX_HISTORY_MESSAGES: string
  readonly LISTINGS_CRAWL_ENABLED?: string
  readonly LISTINGS_CRAWL_DISABLED?: string
  readonly LAND_CRAWL_ENABLED?: string
  readonly VERCEL?: string
  readonly NETLIFY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
