import { getLandService } from '@/services/land'
import type { APIRoute } from 'astro'

export const get: APIRoute = async() => {
  const service = getLandService()
  await service.init()
  const stream = await service.exportCSV()

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="listings.csv"',
      'Cache-Control': 'no-cache',
    },
  })
}
