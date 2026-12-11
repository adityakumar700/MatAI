const EXT_MAP = {
  javascript: 'js',
  js: 'js',
  jsx: 'jsx',
  typescript: 'ts',
  ts: 'ts',
  tsx: 'tsx',
  python: 'py',
  py: 'py',
  html: 'html',
  htm: 'html',
  css: 'css',
  json: 'json',
  bash: 'sh',
  sh: 'sh',
  sql: 'sql',
  java: 'java',
  cpp: 'cpp',
  c: 'c',
  svg: 'svg',
  markdown: 'md',
  md: 'md',
}

export function getExtensionForLanguage(language = '') {
  const key = language.toLowerCase().trim()
  return EXT_MAP[key] || 'txt'
}

export function extractArtifacts(messages = []) {
  const codeBlocks = []
  const images = []
  const documents = []
  const links = []
  const seenLinks = new Set()
  const seenImages = new Set()

  let totalChars = 0

  messages.forEach((msg, msgIndex) => {
    const content = typeof msg?.content === 'string' ? msg.content : ''
    if (!content) return

    // Count non-base64 text length for context estimation
    const cleanForTokens = content.replace(/!\[[^\]]*\]\(data:image\/[^)]+\)/g, '[Image]')
    totalChars += cleanForTokens.length

    // 1. Extract fenced code blocks (primarily from assistant replies)
    if (msg.role === 'assistant') {
      const codeRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g
      let match
      let blockIdx = 0
      while ((match = codeRegex.exec(content)) !== null) {
        const language = (match[1] || 'javascript').toLowerCase()
        const code = match[2].replace(/\n$/, '')
        if (!code.trim()) continue

        const ext = getExtensionForLanguage(language)
        const isWebPreviewable = language === 'html' || language === 'htm' || language === 'svg'

        codeBlocks.push({
          id: `code-${msgIndex}-${blockIdx}`,
          msgIndex,
          language,
          ext,
          filename: `snippet-${codeBlocks.length + 1}.${ext}`,
          code,
          isWebPreviewable,
          lineCount: code.split('\n').length,
        })
        blockIdx++
      }
    }

    // 2. Extract markdown images
    const imgRegex = /!\[([^\]]*)\]\(([^)]+)\)/g
    let imgMatch
    let imgIdx = 0
    while ((imgMatch = imgRegex.exec(content)) !== null) {
      const alt = imgMatch[1] || (msg.role === 'user' ? 'Uploaded Image' : 'Generated Visual')
      const url = imgMatch[2].trim()
      if (url && !seenImages.has(url)) {
        seenImages.add(url)
        images.push({
          id: `img-${msgIndex}-${imgIdx}`,
          msgIndex,
          alt,
          url,
          role: msg.role,
        })
        imgIdx++
      }
    }

    // 3. Extract attached documents/files from user messages
    const docMatch = content.match(/📎 \*\*(?:Attached Document|Attached File):\*\* `([^`]+)`/)
    if (docMatch) {
      documents.push({
        id: `doc-${msgIndex}`,
        msgIndex,
        name: docMatch[1],
        role: msg.role,
      })
    }

    // 4. Extract web links (excluding images)
    const linkRegex = /(?<!!)\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g
    let linkMatch
    while ((linkMatch = linkRegex.exec(content)) !== null) {
      const title = linkMatch[1].trim()
      const url = linkMatch[2].trim()
      if (url && !seenLinks.has(url)) {
        seenLinks.add(url)
        let domain = ''
        try {
          domain = new URL(url).hostname.replace(/^www\./, '')
        } catch {
          domain = 'link'
        }
        links.push({
          id: `link-${links.length}`,
          title,
          url,
          domain,
          msgIndex,
        })
      }
    }
  })

  // Estimate tokens against ~8,000 TPM free-tier budget
  const estimatedTokens = Math.ceil(totalChars / 4)
  const freeTierMaxTokens = 8000
  const contextPercent = Math.min(100, Math.round((estimatedTokens / freeTierMaxTokens) * 100))

  return {
    codeBlocks,
    images,
    documents,
    links,
    stats: {
      messageCount: messages.length,
      estimatedTokens,
      freeTierMaxTokens,
      contextPercent,
    },
  }
}
