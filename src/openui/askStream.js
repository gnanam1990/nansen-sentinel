/*
 * Reads POST /api/ask (server-sent events over a POST, so EventSource cannot be used) and hands each
 * facts, delta and done event to onEvent.
 */

export class AskError extends Error {
  constructor(status, body) {
    super(body?.hint || `ask failed with status ${status}`)
    this.status = status
  }
}

function parseBlock(block) {
  let event = 'message'
  const data = []
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
  }
  if (!data.length || !['facts', 'delta', 'done'].includes(event)) return null
  return { event, data: JSON.parse(data.join('\n')) }
}

export async function askStream(url, question, onEvent, signal) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question }),
    cache: 'no-store',
    signal,
  })
  if (!res.ok || !res.body) throw new AskError(res.status, await res.json().catch(() => ({})))
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, '\n')
    const blocks = buffer.split('\n\n')
    buffer = done ? '' : (blocks.pop() ?? '')
    for (const block of blocks) {
      const ev = parseBlock(block)
      if (ev) onEvent(ev)
    }
    if (done) return
  }
}
