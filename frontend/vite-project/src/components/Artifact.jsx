import React, { useMemo, useState, useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import {
  Code2,
  Image as ImageIcon,
  FileText,
  Gauge,
  X,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Download,
  Eye,
  ExternalLink,
  PlusCircle,
  Sparkles,
  Link2,
  Paperclip,
  ZoomIn
} from 'lucide-react'
import Prism from 'prismjs'
import 'prismjs/components/prism-javascript'
import 'prismjs/components/prism-python'
import 'prismjs/components/prism-jsx'
import 'prismjs/components/prism-typescript'
import 'prismjs/components/prism-css'
import 'prismjs/components/prism-markup'
import 'prismjs/components/prism-json'
import 'prismjs/components/prism-bash'
import { extractArtifacts } from '../utils/extractArtifacts'
import { setArtifactOpen, setActiveArtifactTab, setSelectedCodeId } from '../redux/uiSlice'
import { setselectedConversation } from '../redux/conversationSlice'
import { setMessages } from '../redux/messageSlice'

function downloadBlob(content, filename, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function buildCombinedHtmlPreview(selectedBlock, allBlocks) {
  if (!selectedBlock) return ''
  if (selectedBlock.language === 'svg') {
    return `<!DOCTYPE html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0f172a;">${selectedBlock.code}</body></html>`
  }

  let html = selectedBlock.code
  // Combine sibling CSS/JS blocks from the same assistant message if HTML doesn't already inline them
  const sameMsgCss = allBlocks
    .filter(b => b.msgIndex === selectedBlock.msgIndex && b.language === 'css')
    .map(b => b.code)
    .join('\n')
  const sameMsgJs = allBlocks
    .filter(b => b.msgIndex === selectedBlock.msgIndex && (b.language === 'javascript' || b.language === 'js'))
    .map(b => b.code)
    .join('\n')

  if (sameMsgCss && !html.includes(sameMsgCss)) {
    html = html.includes('</head>')
      ? html.replace('</head>', `<style>${sameMsgCss}</style></head>`)
      : `<style>${sameMsgCss}</style>\n${html}`
  }
  if (sameMsgJs && !html.includes(sameMsgJs)) {
    html = html.includes('</body>')
      ? html.replace('</body>', `<script>${sameMsgJs}</script></body>`)
      : `${html}\n<script>${sameMsgJs}</script>`
  }
  return html
}

function Artifact() {
  const dispatch = useDispatch()
  const { messages } = useSelector(state => state.message)
  const { selectedConversation } = useSelector(state => state.conversations)
  const { artifactOpen, activeArtifactTab, selectedCodeId, activeAgent } = useSelector(state => state.ui)

  const [expanded, setExpanded] = useState(false)
  const [codeViewMode, setCodeViewMode] = useState('code') // 'code' | 'preview'
  const [copiedCode, setCopiedCode] = useState(false)
  const [lightboxImage, setLightboxImage] = useState(null)

  const { codeBlocks, images, documents, links, stats } = useMemo(
    () => extractArtifacts(messages || []),
    [messages]
  )

  const ragIndexMap = useMemo(() => {
    const map = new Map()
    ;(messages || []).forEach(m => {
      if (Array.isArray(m?.meta?.ragFiles)) {
        m.meta.ragFiles.forEach(rf => {
          if (rf?.name) map.set(rf.name, rf)
        })
      }
    })
    return map
  }, [messages])

  // Keep selectedCodeId synced to newest snippet when code blocks change
  useEffect(() => {
    if (codeBlocks.length > 0) {
      const exists = codeBlocks.some(b => b.id === selectedCodeId)
      if (!exists) {
        dispatch(setSelectedCodeId(codeBlocks[codeBlocks.length - 1].id))
      }
    } else if (selectedCodeId !== null) {
      dispatch(setSelectedCodeId(null))
    }
  }, [codeBlocks, selectedCodeId, dispatch])

  // Switch code view back to 'code' if newly selected snippet is not HTML/SVG
  const activeCodeBlock = useMemo(() => {
    if (codeBlocks.length === 0) return null
    return codeBlocks.find(b => b.id === selectedCodeId) || codeBlocks[codeBlocks.length - 1]
  }, [codeBlocks, selectedCodeId])

  useEffect(() => {
    if (!activeCodeBlock?.isWebPreviewable && codeViewMode === 'preview') {
      setCodeViewMode('code')
    }
  }, [activeCodeBlock, codeViewMode])

  if (!artifactOpen) return null

  const handleCopyCode = async () => {
    if (!activeCodeBlock?.code) return
    try {
      await navigator.clipboard.writeText(activeCodeBlock.code)
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 1800)
    } catch (err) {
      console.error('Copy failed:', err)
    }
  }

  const handleExportMarkdown = () => {
    const title = selectedConversation?.title || 'MatAi Conversation'
    const md = [
      `# ${title}`,
      `_Exported on ${new Date().toLocaleString()}_`,
      '',
      ...(messages || []).map(m => `### ${m.role === 'user' ? 'User' : 'MatAi'}\n\n${m.content || ''}\n`),
    ].join('\n---\n\n')
    downloadBlob(md, `${title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}.md`, 'text/markdown;charset=utf-8')
  }

  const handleExportJson = () => {
    const title = selectedConversation?.title || 'MatAi Conversation'
    const payload = {
      title,
      exportedAt: new Date().toISOString(),
      messages: (messages || []).map(m => ({ role: m.role, content: m.content })),
    }
    downloadBlob(JSON.stringify(payload, null, 2), `${title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}.json`, 'application/json')
  }

  const handleNewChat = () => {
    dispatch(setselectedConversation(null))
    dispatch(setMessages([]))
  }

  const tabs = [
    { id: 'code', label: 'Code', icon: Code2, count: codeBlocks.length },
    { id: 'media', label: 'Media', icon: ImageIcon, count: images.length },
    { id: 'docs', label: 'Docs', icon: FileText, count: documents.length + links.length },
    { id: 'context', label: 'Context', icon: Gauge, count: null },
  ]

  const tokenBarColor =
    stats.contextPercent >= 85
      ? 'bg-rose-500'
      : stats.contextPercent >= 60
      ? 'bg-amber-500'
      : 'bg-emerald-500'

  return (
    <>
      <div
        className={`hidden lg:flex h-full border-l border-white/[0.06] bg-[#0b0d12] flex-col overflow-hidden shrink-0 transition-all duration-200 ${
          expanded ? 'w-[520px]' : 'w-[340px] xl:w-[380px]'
        }`}
      >
        {/* Top Studio Header */}
        <div className='h-14 flex items-center justify-between px-4 border-b border-white/[0.06] bg-[#0d0f14] shrink-0'>
          <div className='flex items-center gap-2 min-w-0'>
            <div className='w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-400 shrink-0'>
              <Sparkles size={14} />
            </div>
            <div className='min-w-0'>
              <div className='text-[13.5px] font-semibold text-slate-100 leading-tight truncate'>
                Workspace Studio
              </div>
              <div className='text-[10.5px] text-slate-500 capitalize'>
                Mode: {activeAgent === 'chat' ? 'Auto Chat' : activeAgent}
              </div>
            </div>
          </div>

          <div className='flex items-center gap-1'>
            <button
              type='button'
              onClick={() => setExpanded(prev => !prev)}
              title={expanded ? 'Compact panel' : 'Expand panel'}
              className='flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors bg-transparent border-none cursor-pointer'
            >
              {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
            <button
              type='button'
              onClick={() => dispatch(setArtifactOpen(false))}
              title='Close studio'
              className='flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors bg-transparent border-none cursor-pointer'
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className='grid grid-cols-4 gap-1 p-2 border-b border-white/[0.06] bg-[#0d0f14]/70 shrink-0'>
          {tabs.map(tab => {
            const Icon = tab.icon
            const isActive = activeArtifactTab === tab.id
            return (
              <button
                key={tab.id}
                type='button'
                onClick={() => dispatch(setActiveArtifactTab(tab.id))}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11.5px] font-medium transition-all border cursor-pointer ${
                  isActive
                    ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
                    : 'bg-transparent text-slate-400 border-transparent hover:bg-white/[0.04] hover:text-slate-200'
                }`}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
                {tab.count !== null && tab.count > 0 && (
                  <span className={`text-[10px] px-1.5 py-0 rounded-full ${
                    isActive ? 'bg-indigo-500/30 text-indigo-200' : 'bg-white/[0.07] text-slate-400'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Tab Body */}
        <div className='flex-1 overflow-y-auto p-3.5 [scrollbar-width:thin]'>
          {/* TAB 1: CODE & LIVE PREVIEW */}
          {activeArtifactTab === 'code' && (
            <div className='flex flex-col h-full gap-3'>
              {codeBlocks.length === 0 ? (
                <div className='flex-1 flex flex-col items-center justify-center text-center px-4 py-10 text-slate-500 gap-2'>
                  <div className='w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-slate-400'>
                    <Code2 size={18} />
                  </div>
                  <p className='text-[13px] font-medium text-slate-300'>No code artifacts yet</p>
                  <p className='text-[11.5px] text-slate-500 leading-relaxed max-w-[230px]'>
                    Ask the Coding agent to build a component, HTML page, or script — snippets and live HTML previews will appear here.
                  </p>
                </div>
              ) : (
                <>
                  {/* Snippet Switcher */}
                  {codeBlocks.length > 1 && (
                    <div className='flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0'>
                      {codeBlocks.map(block => (
                        <button
                          key={block.id}
                          type='button'
                          onClick={() => dispatch(setSelectedCodeId(block.id))}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-mono border shrink-0 cursor-pointer transition-colors ${
                            activeCodeBlock?.id === block.id
                              ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                              : 'bg-white/[0.03] text-slate-400 border-white/[0.06] hover:text-slate-200'
                          }`}
                        >
                          {block.filename}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Code Toolbar */}
                  {activeCodeBlock && (
                    <div className='flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#121622] border border-white/[0.07] shrink-0'>
                      <div className='flex items-center gap-2 min-w-0'>
                        <span className='text-[11px] font-mono uppercase text-indigo-300 bg-indigo-500/15 px-2 py-0.5 rounded'>
                          {activeCodeBlock.language}
                        </span>
                        <span className='text-[11px] text-slate-500'>
                          {activeCodeBlock.lineCount} lines
                        </span>
                      </div>

                      <div className='flex items-center gap-1'>
                        {activeCodeBlock.isWebPreviewable && (
                          <button
                            type='button'
                            onClick={() => setCodeViewMode(m => (m === 'code' ? 'preview' : 'code'))}
                            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                              codeViewMode === 'preview'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-white/[0.05] text-slate-300 border-white/[0.08] hover:bg-white/[0.1]'
                            }`}
                          >
                            <Eye size={12} />
                            <span>{codeViewMode === 'preview' ? 'Code' : 'Preview'}</span>
                          </button>
                        )}
                        <button
                          type='button'
                          onClick={handleCopyCode}
                          title='Copy snippet'
                          className='flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-slate-300 bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.07] cursor-pointer'
                        >
                          {copiedCode ? <Check size={12} className='text-emerald-400' /> : <Copy size={12} />}
                        </button>
                        <button
                          type='button'
                          onClick={() => downloadBlob(activeCodeBlock.code, activeCodeBlock.filename)}
                          title='Download file'
                          className='flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-slate-300 bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.07] cursor-pointer'
                        >
                          <Download size={12} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Code Viewer OR Sandboxed HTML Preview */}
                  {activeCodeBlock && (
                    <div className='flex-1 min-h-0 rounded-xl overflow-hidden border border-white/[0.08] bg-[#0c0f17]'>
                      {codeViewMode === 'preview' && activeCodeBlock.isWebPreviewable ? (
                        <iframe
                          title='Live Artifact Preview'
                          sandbox='allow-scripts'
                          srcDoc={buildCombinedHtmlPreview(activeCodeBlock, codeBlocks)}
                          className='w-full h-full bg-white border-none'
                        />
                      ) : (
                        <div className='h-full overflow-auto p-3 text-[12px] font-mono [scrollbar-width:thin]'>
                          <table className='w-full border-collapse'>
                            <tbody>
                              {activeCodeBlock.code.split('\n').map((line, idx) => {
                                const langKey = activeCodeBlock.language || 'javascript'
                                const grammar = Prism.languages[langKey] || Prism.languages.javascript || Prism.languages.markup
                                const highlighted = grammar ? Prism.highlight(line || ' ', grammar, langKey) : line || ' '
                                return (
                                  <tr key={idx} className='leading-5 hover:bg-white/[0.02]'>
                                    <td className='select-none text-right pr-3 text-slate-600 w-8 text-[11px] align-top'>
                                      {idx + 1}
                                    </td>
                                    <td className='pl-1 text-slate-200 whitespace-pre font-mono'>
                                      <span dangerouslySetInnerHTML={{ __html: highlighted }} />
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 2: MEDIA GALLERY */}
          {activeArtifactTab === 'media' && (
            <div className='flex flex-col gap-3'>
              {images.length === 0 ? (
                <div className='flex flex-col items-center justify-center text-center px-4 py-12 text-slate-500 gap-2'>
                  <div className='w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-slate-400'>
                    <ImageIcon size={18} />
                  </div>
                  <p className='text-[13px] font-medium text-slate-300'>No media in this chat</p>
                  <p className='text-[11.5px] text-slate-500 leading-relaxed max-w-[230px]'>
                    Generate images with the Image agent or attach photos using the paperclip icon to inspect and download them here.
                  </p>
                </div>
              ) : (
                images.map(img => (
                  <div
                    key={img.id}
                    className='rounded-xl overflow-hidden border border-white/[0.08] bg-white/[0.02]'
                  >
                    <div className='relative group bg-[#090b10]'>
                      <img
                        src={img.url}
                        alt={img.alt}
                        className='w-full max-h-[220px] object-contain mx-auto'
                      />
                      <button
                        type='button'
                        onClick={() => setLightboxImage(img)}
                        className='absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity border border-white/15 cursor-pointer'
                        title='Zoom preview'
                      >
                        <ZoomIn size={14} />
                      </button>
                    </div>
                    <div className='flex items-center justify-between gap-2 px-3 py-2 border-t border-white/[0.06]'>
                      <div className='min-w-0'>
                        <p className='text-[12px] text-slate-200 font-medium truncate'>{img.alt}</p>
                        <p className='text-[10.5px] text-slate-500 capitalize'>{img.role === 'user' ? 'Uploaded' : 'AI Generated'}</p>
                      </div>
                      <a
                        href={img.url}
                        download={`${img.alt.replace(/[^a-z0-9-_]/gi, '_') || 'image'}.png`}
                        target='_blank'
                        rel='noreferrer'
                        className='flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 border border-white/[0.08] no-underline shrink-0'
                      >
                        <ExternalLink size={11} />
                        <span>Open</span>
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: DOCS & SEARCH SOURCES */}
          {activeArtifactTab === 'docs' && (
            <div className='flex flex-col gap-4'>
              {/* Attached Documents Section */}
              <div>
                <h4 className='text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5'>
                  <Paperclip size={12} />
                  <span>Attached Files ({documents.length})</span>
                </h4>
                {documents.length === 0 ? (
                  <p className='text-[12px] text-slate-500 bg-white/[0.02] border border-white/[0.05] rounded-xl p-3'>
                    No files or PDFs attached in this conversation yet.
                  </p>
                ) : (
                  <div className='flex flex-col gap-2'>
                    {documents.map(doc => {
                      const ragInfo = ragIndexMap.get(doc.name)
                      return (
                        <div
                          key={doc.id}
                          className='flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]'
                        >
                          <div className='w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-300 flex items-center justify-center shrink-0'>
                            <FileText size={15} />
                          </div>
                          <div className='min-w-0 flex-1'>
                            <p className='text-[12.5px] font-medium text-slate-200 truncate'>{doc.name}</p>
                            <p className='text-[10.5px] text-slate-500'>
                              {ragInfo
                                ? `RAG Indexed • ${ragInfo.totalPages} page${ragInfo.totalPages > 1 ? 's' : ''} • ${ragInfo.totalChunks} chunks`
                                : `Message #${doc.msgIndex + 1}`}
                            </p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Search Sources & Links Section */}
              <div>
                <h4 className='text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5'>
                  <Link2 size={12} />
                  <span>Web Sources & Links ({links.length})</span>
                </h4>
                {links.length === 0 ? (
                  <p className='text-[12px] text-slate-500 bg-white/[0.02] border border-white/[0.05] rounded-xl p-3'>
                    Links and news sources from Search responses will appear here.
                  </p>
                ) : (
                  <div className='flex flex-col gap-2'>
                    {links.map(link => (
                      <a
                        key={link.id}
                        href={link.url}
                        target='_blank'
                        rel='noreferrer'
                        className='flex items-start justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] transition-colors no-underline group'
                      >
                        <div className='min-w-0'>
                          <p className='text-[12.5px] font-medium text-slate-200 group-hover:text-indigo-300 line-clamp-2'>
                            {link.title}
                          </p>
                          <p className='text-[10.5px] text-slate-500 mt-0.5 truncate'>{link.domain}</p>
                        </div>
                        <ExternalLink size={13} className='text-slate-500 group-hover:text-indigo-300 shrink-0 mt-0.5' />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: CONTEXT METER & EXPORT */}
          {activeArtifactTab === 'context' && (
            <div className='flex flex-col gap-4'>
              {/* Free-Tier Context Meter */}
              <div className='p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07]'>
                <div className='flex items-center justify-between text-[12px] mb-2'>
                  <span className='font-semibold text-slate-200 flex items-center gap-1.5'>
                    <Gauge size={14} className='text-indigo-400' />
                    Free-Tier Context Window
                  </span>
                  <span className='font-mono text-[11px] text-slate-400'>
                    {stats.contextPercent}%
                  </span>
                </div>

                <div className='w-full h-2 rounded-full bg-white/[0.06] overflow-hidden'>
                  <div
                    className={`h-full transition-all duration-300 ${tokenBarColor}`}
                    style={{ width: `${stats.contextPercent}%` }}
                  />
                </div>

                <div className='flex items-center justify-between text-[11px] text-slate-400 mt-2'>
                  <span>~{stats.estimatedTokens.toLocaleString()} est. tokens</span>
                  <span>Limit: {stats.freeTierMaxTokens.toLocaleString()} TPM</span>
                </div>

                <p className='text-[11px] text-slate-500 mt-2.5 leading-relaxed'>
                  MatAi automatically trims older turns and large attachments when approaching free-tier token limits. Start a New Chat anytime for a fresh context.
                </p>

                <button
                  type='button'
                  onClick={handleNewChat}
                  className='mt-3 w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-[12px] font-medium bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 transition-colors cursor-pointer'
                >
                  <PlusCircle size={14} />
                  <span>Start Fresh New Chat</span>
                </button>
              </div>

              {/* Conversation Stats */}
              <div className='grid grid-cols-2 gap-2'>
                <div className='p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]'>
                  <div className='text-[11px] text-slate-500'>Messages</div>
                  <div className='text-[16px] font-semibold text-slate-200 mt-0.5'>{stats.messageCount}</div>
                </div>
                <div className='p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]'>
                  <div className='text-[11px] text-slate-500'>Code Snippets</div>
                  <div className='text-[16px] font-semibold text-slate-200 mt-0.5'>{codeBlocks.length}</div>
                </div>
                <div className='p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]'>
                  <div className='text-[11px] text-slate-500'>Media Assets</div>
                  <div className='text-[16px] font-semibold text-slate-200 mt-0.5'>{images.length}</div>
                </div>
                <div className='p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]'>
                  <div className='text-[11px] text-slate-500'>Files & Links</div>
                  <div className='text-[16px] font-semibold text-slate-200 mt-0.5'>{documents.length + links.length}</div>
                </div>
              </div>

              {/* Export Chat */}
              <div className='p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07]'>
                <h4 className='text-[12px] font-semibold text-slate-200 mb-2'>Export Conversation</h4>
                <div className='grid grid-cols-2 gap-2'>
                  <button
                    type='button'
                    disabled={!messages || messages.length === 0}
                    onClick={handleExportMarkdown}
                    className='flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-[11.5px] font-medium bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border border-white/[0.08] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed'
                  >
                    <Download size={13} />
                    <span>Markdown</span>
                  </button>
                  <button
                    type='button'
                    disabled={!messages || messages.length === 0}
                    onClick={handleExportJson}
                    className='flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-[11.5px] font-medium bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border border-white/[0.08] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed'
                  >
                    <Download size={13} />
                    <span>JSON</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className='fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6'
          onClick={() => setLightboxImage(null)}
        >
          <div className='relative max-w-4xl max-h-full' onClick={e => e.stopPropagation()}>
            <button
              type='button'
              onClick={() => setLightboxImage(null)}
              className='absolute -top-10 right-0 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer border-none'
            >
              <X size={18} />
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.alt}
              className='max-w-full max-h-[85vh] rounded-xl border border-white/15 shadow-2xl object-contain'
            />
          </div>
        </div>
      )}
    </>
  )
}

export default Artifact
