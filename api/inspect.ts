import type { IncomingMessage, ServerResponse } from 'node:http'
import { inspect, InspectError } from './_lib/inspect.js'

// GET /api/inspect?url=example.com
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, body: unknown) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', status === 200 ? 'public, s-maxage=300' : 'no-store')
    res.end(JSON.stringify(body))
  }

  if (req.method !== 'GET') return send(405, { code: 'method', error: 'Use GET.' })

  const url = new URL(req.url ?? '', 'http://local').searchParams.get('url')
  try {
    send(200, await inspect(url))
  } catch (e) {
    if (e instanceof InspectError) return send(e.status, { code: e.code, error: e.message })
    console.error(e)
    send(500, { code: 'internal', error: 'Something broke on our side while reading that page. Try again in a moment.' })
  }
}
