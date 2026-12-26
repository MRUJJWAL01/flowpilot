import { randomUUID } from 'node:crypto'

export function requestId(req, res, next) {
  // Server-owned IDs prevent arbitrary user input entering correlation logs.
  req.id = randomUUID()
  res.setHeader('X-Request-ID', req.id)
  next()
}
