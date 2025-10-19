import { getLandService } from '@/services/land'
import type { APIRoute } from 'astro'

function isCrawlEnabled() {
  const enabledEnv = (import.meta.env.LISTINGS_CRAWL_ENABLED || import.meta.env.LAND_CRAWL_ENABLED || '').toString().toLowerCase()
  const explicitlyEnabled = enabledEnv === '1' || enabledEnv === 'true' || enabledEnv === 'yes'
  // If running on serverless (Vercel/Netlify), require explicit enable flag
  const isServerless = !!(import.meta.env.VERCEL || import.meta.env.NETLIFY)
  if (isServerless) return explicitlyEnabled
  // For other adapters, allow by default unless explicitly disabled
  const disabledEnv = (import.meta.env.LISTINGS_CRAWL_DISABLED || '').toString().toLowerCase()
  const explicitlyDisabled = disabledEnv === '1' || disabledEnv === 'true' || disabledEnv === 'yes'
  return !explicitlyDisabled || explicitlyEnabled
}

export const post: APIRoute = async() => {
  if (!isCrawlEnabled()) {
    return new Response(JSON.stringify({
      code: -1,
      message: 'Crawl is disabled in this deployment. Set LISTINGS_CRAWL_ENABLED=true to allow running the crawler.',
    }), { status: 403 })
  }

  const service = getLandService()
  await service.init()

  const job = service.getJob()
  if (job.running) {
    return new Response(JSON.stringify({
      code: 1,
      message: 'A crawl is already running',
      job,
    }), { status: 409 })
  }

  try {
    const stats = await service.crawl()
    const currentJob = service.getJob()
    return new Response(JSON.stringify({
      code: 0,
      message: 'Crawl completed successfully',
      stats,
      job: currentJob,
    }), { status: 200 })
  } catch (err: any) {
    const currentJob = service.getJob()
    return new Response(JSON.stringify({
      code: -1,
      message: err?.message || 'Failed to start or complete crawl',
      job: currentJob,
    }), { status: 500 })
  }
}
