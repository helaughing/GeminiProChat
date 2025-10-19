import { getLandService } from '@/services/land'
import type { APIRoute } from 'astro'

export const get: APIRoute = async({ url }) => {
  const service = getLandService()
  await service.init()

  const page = Number(url.searchParams.get('page') || '1')
  const pageSize = Number(url.searchParams.get('pageSize') || url.searchParams.get('page_size') || '20')
  const q = url.searchParams.get('q') || ''
  const categoryParams = url.searchParams.getAll('category')
  const category = categoryParams.length ? categoryParams : (url.searchParams.get('category') || undefined)

  const data = await service.list({ page, pageSize, q, category: category as any })

  return new Response(JSON.stringify({
    code: 0,
    data,
  }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
