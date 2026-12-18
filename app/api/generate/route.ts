import { NextRequest } from 'next/server'
import { runRecapPipeline, makeSlug } from '@/lib/recap-pipeline'
import { hasRecap } from '@/lib/recap-storage'

export const maxDuration = 300

export async function GET(request: NextRequest) {
  const gameName = request.nextUrl.searchParams.get('gameName')?.trim()
  const tagLine  = request.nextUrl.searchParams.get('tagLine')?.trim()
  const region   = request.nextUrl.searchParams.get('region')?.trim() || 'americas'

  if (!gameName || !tagLine) {
    return Response.json({ error: 'gameName and tagLine are required' }, { status: 400 })
  }

  const encoder = new TextEncoder()
  const send = (controller: ReadableStreamDefaultController, data: object) => {
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
  }

  const slug = makeSlug(gameName, tagLine)
  const existing = await hasRecap(slug)

  const stream = new ReadableStream({
    async start(controller) {
      if (existing) {
        send(controller, { type: 'done', slug })
        controller.close()
        return
      }

      try {
        await runRecapPipeline(gameName, tagLine, region, (msg, pct) => {
          send(controller, { type: 'progress', msg, pct })
        })
        send(controller, { type: 'done', slug })
      } catch (err) {
        send(controller, { type: 'error', msg: (err as Error).message })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      'Connection': 'keep-alive',
    },
  })
}
