import React, { useState, useEffect } from 'react'
import { Bot, User, Volume2, VolumeX, Check, Copy, AlertTriangle, Layers, KeyRound, WifiOff, RefreshCw, PlusCircle, Info, FileText, ChevronDown, ChevronUp } from 'lucide-react'
import { useDispatch } from 'react-redux'
import { setselectedConversation } from '../redux/conversationSlice'
import { setMessages } from '../redux/messageSlice'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'

const allowDataImagesUrlTransform = (url) => {
  if (typeof url === 'string' && url.startsWith('data:image/')) {
    return url
  }
  return defaultUrlTransform(url)
}
import remarkGfm from 'remark-gfm'
import CodeBlock from './CodeBlock'

function stripMarkdown(text) {
  if (!text) return ''
  return text
    .replace(/!\[.*?\]\(.*?\)/g, '') // remove images
    .replace(/\[(.*?)\]\(.*?\)/g, '$1') // links -> text
    .replace(/```[\s\S]*?```/g, ' [Code Block] ') // code blocks
    .replace(/`([^`]+)`/g, '$1') // inline code
    .replace(/[*_~#]/g, '') // bold, italic, headings
    .replace(/[-*+]\s+/g, '') // bullets
    .trim()
}

function getErrorMeta(code) {
  switch (code) {
    case 'CONTEXT_WINDOW_FULL':
      return {
        Icon: Layers,
        borderClass: 'border-amber-500/40 bg-amber-500/10',
        titleClass: 'text-amber-300',
        iconClass: 'text-amber-400',
      }
    case 'RATE_LIMIT_EXCEEDED':
    case 'QUOTA_EXHAUSTED':
      return {
        Icon: AlertTriangle,
        borderClass: 'border-orange-500/40 bg-orange-500/10',
        titleClass: 'text-orange-300',
        iconClass: 'text-orange-400',
      }
    case 'INVALID_API_KEY':
    case 'MODEL_NOT_FOUND':
      return {
        Icon: KeyRound,
        borderClass: 'border-red-500/40 bg-red-500/10',
        titleClass: 'text-red-300',
        iconClass: 'text-red-400',
      }
    case 'NETWORK_ERROR':
    case 'SERVICE_UNAVAILABLE':
      return {
        Icon: WifiOff,
        borderClass: 'border-rose-500/40 bg-rose-500/10',
        titleClass: 'text-rose-300',
        iconClass: 'text-rose-400',
      }
    default:
      return {
        Icon: AlertTriangle,
        borderClass: 'border-red-500/40 bg-red-500/10',
        titleClass: 'text-red-300',
        iconClass: 'text-red-400',
      }
  }
}

function MessageBubble({ role, content, isError, error, meta, isLast, onRetry }) {
  const isUser = role === 'user'
  const dispatch = useDispatch()
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showRagSources, setShowRagSources] = useState(false)
  const [countdown, setCountdown] = useState(error?.retryAfterSeconds || 0)

  useEffect(() => {
    setCountdown(error?.retryAfterSeconds || 0)
  }, [error?.retryAfterSeconds])

  useEffect(() => {
    if (countdown <= 0) return
    const timer = setInterval(() => {
      setCountdown(prev => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [countdown])

  useEffect(() => {
    return () => {
      if (isSpeaking && window.speechSynthesis) {
        window.speechSynthesis.cancel()
      }
    }
  }, [isSpeaking])

  const handleNewChat = () => {
    dispatch(setselectedConversation(null))
    dispatch(setMessages([]))
  }

  const handleToggleSpeak = () => {
    if (!('speechSynthesis' in window)) {
      alert('Text-to-speech is not supported in this browser.')
      return
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
      return
    }

    window.speechSynthesis.cancel()
    const cleanText = stripMarkdown(content)
    if (!cleanText) return

    const utterance = new SpeechSynthesisUtterance(cleanText)
    utterance.rate = 1.0
    utterance.pitch = 1.0

    utterance.onend = () => {
      setIsSpeaking(false)
    }

    utterance.onerror = () => {
      setIsSpeaking(false)
    }

    setIsSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const markdownComponents = {
    h1: ({ node, ...props }) => <h1 className="text-xl font-bold text-slate-100 mt-4 mb-2" {...props} />,
    h2: ({ node, ...props }) => <h2 className="text-lg font-semibold text-slate-100 mt-3 mb-2 border-b border-white/[0.08] pb-1" {...props} />,
    h3: ({ node, ...props }) => <h3 className="text-base font-semibold text-slate-200 mt-2 mb-1" {...props} />,
    h4: ({ node, ...props }) => <h4 className="text-sm font-semibold text-slate-300 mt-2 mb-1" {...props} />,
    p: ({ node, ...props }) => <p className="mb-2.5 last:mb-0 leading-relaxed" {...props} />,
    ul: ({ node, ...props }) => <ul className="list-disc list-inside space-y-1 my-2 pl-1" {...props} />,
    ol: ({ node, ...props }) => <ol className="list-decimal list-inside space-y-1 my-2 pl-1" {...props} />,
    li: ({ node, ...props }) => <li className="leading-relaxed" {...props} />,
    blockquote: ({ node, ...props }) => <blockquote className="border-l-4 border-indigo-500/50 pl-3 my-2 text-slate-400 italic bg-white/[0.02] py-1 rounded-r" {...props} />,
    hr: ({ node, ...props }) => <hr className="my-4 border-white/[0.08]" {...props} />,
    strong: ({ node, ...props }) => <strong className="font-semibold text-slate-100" {...props} />,
    a: ({ node, ...props }) => <a className="text-indigo-400 hover:text-indigo-300 underline underline-offset-2" target="_blank" rel="noreferrer" {...props} />,
    img: ({ node, ...props }) => (
      <div className="my-3 rounded-xl overflow-hidden border border-white/[0.08] bg-[#0c0f17]">
        <img className="max-w-full max-h-[480px] w-auto h-auto rounded-lg mx-auto object-contain" {...props} alt={props.alt || "Image"} />
      </div>
    ),
    table: ({ node, ...props }) => (
      <div className="overflow-x-auto my-3 rounded-lg border border-white/[0.08]">
        <table className="min-w-full divide-y divide-white/[0.08] text-left text-[13px]" {...props} />
      </div>
    ),
    thead: ({ node, ...props }) => <thead className="bg-white/[0.04] text-slate-200 font-semibold" {...props} />,
    tbody: ({ node, ...props }) => <tbody className="divide-y divide-white/[0.05]" {...props} />,
    th: ({ node, ...props }) => <th className="px-3.5 py-2 font-medium" {...props} />,
    td: ({ node, ...props }) => <td className="px-3.5 py-2 text-slate-300" {...props} />,
    code({ node, inline, className, children, ...props }) {
      const match = /language-(\w+)/.exec(className || '')
      const codeString = String(children).replace(/\n$/, '')
      if (!inline && (match || codeString.includes('\n'))) {
        return <CodeBlock language={match ? match[1] : 'javascript'} value={codeString} />
      }
      return (
        <code className="bg-white/[0.08] text-indigo-300 px-1.5 py-0.5 rounded text-[13px] font-mono" {...props}>
          {children}
        </code>
      )
    }
  }

  const errStyle = isError && error ? getErrorMeta(error.code) : null
  const ErrIcon = errStyle?.Icon

  return (
    <div className={`flex gap-3 w-full group ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
          isError
            ? 'bg-red-500/15 border-red-500/30 text-red-400'
            : 'bg-indigo-500/15 border-indigo-500/20 text-indigo-400'
        }`}>
          <Bot size={15} />
        </div>
      )}

      <div className='flex flex-col max-w-[85%]'>
        {/* RAG Document Grounding Badge */}
        {!isUser && meta?.ragUsed && Array.isArray(meta?.ragRetrieved) && meta.ragRetrieved.length > 0 && (
          <div className='mb-1.5 flex flex-col gap-1'>
            <button
              type='button'
              onClick={() => setShowRagSources(s => !s)}
              className='self-start flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 text-indigo-300 text-[11px] font-medium transition-colors cursor-pointer'
            >
              <FileText size={12} className='text-indigo-400 shrink-0' />
              <span>
                RAG Grounded • {meta.ragRetrieved.length} excerpt{meta.ragRetrieved.length > 1 ? 's' : ''} (Pages{' '}
                {Array.from(new Set(meta.ragRetrieved.map(r => r.pageNumber))).join(', ')})
              </span>
              {showRagSources ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
            {showRagSources && (
              <div className='flex flex-wrap gap-1.5 px-2.5 py-2 rounded-lg bg-white/[0.03] border border-white/[0.07] text-[11px] text-slate-300'>
                {meta.ragRetrieved.map((chunk, idx) => (
                  <span
                    key={idx}
                    className='px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/25 text-indigo-200 font-mono text-[10.5px]'
                  >
                    {chunk.fileName} • p.{chunk.pageNumber} (#{chunk.chunkIndex + 1})
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Scanned / Image-Only PDF Warning */}
        {!isUser && meta?.ragEmptyPdf && (
          <div className='mb-1.5 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[11.5px]'>
            <AlertTriangle size={13} className='shrink-0 text-amber-400' />
            <span>No selectable text found in this PDF (it may be scanned images). Upload screenshots of pages for Vision analysis.</span>
          </div>
        )}

        {/* Rolling History Summarized Badge */}
        {!isUser && meta?.historySummarized && (
          <div className='mb-1.5 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-[11.5px]'>
            <Info size={13} className='shrink-0 text-indigo-400' />
            <span>
              Earlier messages were summarized ({meta.droppedCount || 'older'} turns) to preserve full context.
            </span>
          </div>
        )}

        {/* Context Trimmed Informational Notice */}
        {!isUser && (meta?.contextTrimmed || meta?.fileTruncated) && (
          <div className='mb-1.5 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[11.5px]'>
            <Info size={13} className='shrink-0 text-amber-400' />
            <span>
              {meta.fileTruncated && meta.contextTrimmed
                ? 'Large file & older messages were trimmed to stay within the free-tier context window.'
                : meta.fileTruncated
                ? 'Attached file content was trimmed to fit the free-tier context window.'
                : 'Older messages in this chat were trimmed to fit the free-tier context window.'}
            </span>
          </div>
        )}

        <div
          className={`text-[13.5px] leading-relaxed break-words ${
            isUser
              ? 'bg-indigo-600/25 border border-indigo-500/30 text-slate-100 px-4 py-2.5 rounded-2xl rounded-tr-sm'
              : isError && !content
              ? `border px-4 py-3.5 rounded-2xl rounded-tl-sm ${errStyle?.borderClass || 'border-red-500/40 bg-red-500/10'}`
              : 'bg-white/[0.04] border border-white/[0.07] text-slate-200 px-5 py-4 rounded-2xl rounded-tl-sm'
          }`}
        >
          {!isUser && !content && !isError ? (
            <div className="flex items-center gap-1.5 py-1 text-indigo-400">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" />
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce [animation-delay:0.15s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce [animation-delay:0.3s]" />
            </div>
          ) : (
            <>
              {content && (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  urlTransform={allowDataImagesUrlTransform}
                  components={markdownComponents}
                >
                  {content}
                </ReactMarkdown>
              )}

              {/* Structured Error Display */}
              {isError && error && (
                <div className={`${content ? `mt-3 p-3 rounded-xl border ${errStyle.borderClass}` : ''}`}>
                  <div className='flex items-start gap-2.5'>
                    {ErrIcon && <ErrIcon size={17} className={`${errStyle.iconClass} shrink-0 mt-0.5`} />}
                    <div className='flex-1 min-w-0'>
                      <div className='flex items-center justify-between gap-2 flex-wrap'>
                        <h4 className={`text-[13.5px] font-semibold ${errStyle.titleClass}`}>
                          {error.title || 'Request Error'}
                        </h4>
                        {countdown > 0 && (
                          <span className='text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-300 border border-white/10'>
                            Retry in {countdown}s
                          </span>
                        )}
                      </div>
                      <p className='text-[12.5px] text-slate-200 mt-1 leading-relaxed'>
                        {error.message}
                      </p>
                      {error.suggestion && (
                        <p className='text-[11.5px] text-slate-400 mt-1'>
                          {error.suggestion}
                        </p>
                      )}

                      <div className='flex items-center gap-2 mt-2.5 flex-wrap'>
                        {isLast && onRetry && error.code !== 'INVALID_API_KEY' && (
                          <button
                            type='button'
                            disabled={countdown > 0}
                            onClick={onRetry}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition-all cursor-pointer ${
                              countdown > 0
                                ? 'bg-white/[0.03] text-slate-500 border-white/[0.06] cursor-not-allowed'
                                : 'bg-white/[0.08] hover:bg-white/[0.14] text-slate-100 border-white/[0.12]'
                            }`}
                          >
                            <RefreshCw size={12} />
                            <span>{countdown > 0 ? `Wait ${countdown}s` : 'Retry'}</span>
                          </button>
                        )}

                        {error.code === 'CONTEXT_WINDOW_FULL' && (
                          <button
                            type='button'
                            onClick={handleNewChat}
                            className='flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-500/40 transition-all cursor-pointer'
                          >
                            <PlusCircle size={12} />
                            <span>Start New Chat</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Action Toolbar for AI message (Voice speak, Copy) */}
        {!isUser && content && (
          <div className='flex items-center gap-2 mt-1.5 px-1 opacity-70 group-hover:opacity-100 transition-opacity'>
            <button
              type='button'
              onClick={handleToggleSpeak}
              title={isSpeaking ? 'Stop speaking' : 'Read aloud'}
              className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
                isSpeaking
                  ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 animate-pulse'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] border-transparent'
              }`}
            >
              {isSpeaking ? <VolumeX size={13} /> : <Volume2 size={13} />}
              <span>{isSpeaking ? 'Speaking...' : 'Listen'}</span>
            </button>

            <button
              type='button'
              onClick={handleCopy}
              title='Copy message'
              className='flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 px-2 py-0.5 rounded-md hover:bg-white/[0.06] transition-all cursor-pointer'
            >
              {copied ? <Check size={13} className='text-emerald-400' /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        )}
      </div>

      {isUser && (
        <div className='w-7 h-7 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5 text-slate-400'>
          <User size={15} />
        </div>
      )}
    </div>
  )
}

export default MessageBubble







