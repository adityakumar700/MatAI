import api from '../../utils/axios.js'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:8000'

function normalizeErrorPayload(err, httpStatus = null) {
  if (err && typeof err === 'object' && err.title && err.message) {
    return err
  }

  const rawText = typeof err === 'string'
    ? err
    : (err?.message || 'An unexpected error occurred.')
  const lower = rawText.toLowerCase()

  if (httpStatus === 413 || lower.includes('context') || lower.includes('too large') || lower.includes('token limit')) {
    return {
      code: 'CONTEXT_WINDOW_FULL',
      status: 413,
      title: 'Context Window Full',
      message: rawText,
      suggestion: 'Start a New Chat to clear history, or send a shorter prompt/file.',
      retryAfterSeconds: null,
    }
  }

  if (httpStatus === 429 || lower.includes('rate limit') || lower.includes('quota') || lower.includes('too many requests')) {
    return {
      code: 'RATE_LIMIT_EXCEEDED',
      status: 429,
      title: 'API Rate Limit Reached',
      message: rawText,
      suggestion: 'Free-tier limit reached. Please wait a few seconds and try again.',
      retryAfterSeconds: 10,
    }
  }

  if (httpStatus === 401 || httpStatus === 403 || lower.includes('api key') || lower.includes('unauthorized')) {
    return {
      code: 'INVALID_API_KEY',
      status: httpStatus || 401,
      title: 'Authentication / API Key Error',
      message: rawText,
      suggestion: 'Please check that you are logged in and your backend API key is valid.',
      retryAfterSeconds: null,
    }
  }

  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('econnrefused')) {
    return {
      code: 'NETWORK_ERROR',
      status: 503,
      title: 'Connection Error',
      message: 'Unable to reach the AI server. Check that your backend services are running.',
      suggestion: 'Verify the gateway and agent services are active, then click Retry.',
      retryAfterSeconds: 5,
    }
  }

  return {
    code: 'INTERNAL_ERROR',
    status: httpStatus || 500,
    title: 'Request Failed',
    message: rawText,
    suggestion: 'Please try again or start a new chat.',
    retryAfterSeconds: null,
  }
}

export async function sendStreamingMessage(payload, onChunk, onDone, onError, onMeta) {
  try {
    const response = await fetch(`${SERVER_URL}/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream'
      },
      credentials: 'include',
      body: JSON.stringify(payload)
    })

    if (!response.ok) {
      let parsedBody = null
      try {
        parsedBody = await response.json()
      } catch (_) {
        const errText = await response.text().catch(() => '')
        parsedBody = { message: errText || `HTTP ${response.status}` }
      }
      const normalized = normalizeErrorPayload(
        parsedBody?.error || parsedBody?.message || `HTTP ${response.status}`,
        response.status
      )
      if (onError) onError(normalized)
      return
    }

    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('text/event-stream')) {
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || !trimmed.startsWith('data:')) continue

          const dataStr = trimmed.slice(5).trim()
          if (dataStr === '[DONE]') {
            if (onDone) onDone()
            return
          }

          try {
            const parsed = JSON.parse(dataStr)
            if (parsed.meta && onMeta) {
              onMeta(parsed.meta)
            } else if (parsed.chunk) {
              onChunk(parsed.chunk)
            } else if (parsed.error) {
              const normalized = normalizeErrorPayload(parsed.error)
              if (onError) onError(normalized)
              return
            }
          } catch (e) {
            if (dataStr) onChunk(dataStr)
          }
        }
      }
      if (onDone) onDone()
    } else {
      const data = await response.json()
      if (data?.error) {
        if (onError) onError(normalizeErrorPayload(data.error, response.status))
        return
      }
      const content = typeof data === 'string' ? data : (data.content || data.message || JSON.stringify(data))
      if (content) onChunk(content)
      if (onDone) onDone()
    }
  } catch (error) {
    console.error("Streaming message error:", error)
    if (onError) onError(normalizeErrorPayload(error))
  }
}

async function sendMessage(payload) {
  try {
    const { data } = await api.post("/agent/chat", payload)
    return data
  } catch (error) {
    console.log(error)
    return null
  }
}

export default sendMessage


