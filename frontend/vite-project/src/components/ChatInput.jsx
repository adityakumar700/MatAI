import React, { useState, useRef, useEffect } from 'react'
import { Mic, Paperclip, Send, Loader2, Sparkles, Code2, Image as ImageIcon, FileText, Search, X, MicOff, AlertTriangle, RefreshCw, PlusCircle } from 'lucide-react'
import { sendStreamingMessage } from '../features/sendMessage'
import { createConversation } from '../features/createConversation'
import { updateConversation } from '../features/updateConversation'
import { useDispatch, useSelector } from 'react-redux'
import { addMessage, appendLastMessageChunk, setLastMessageError, setLastMessageMeta, removeLastMessage, setMessages } from '../redux/messageSlice'
import { addConversation, setselectedConversation, updateConversationTitle } from '../redux/conversationSlice'
import { setActiveAgent as setUiActiveAgent, setActiveArtifactTab, setQuickPrompt } from '../redux/uiSlice'

const agents = [
  { id: 'chat', name: 'Auto Chat', icon: Sparkles, placeholder: 'Ask anything or speak...' },
  { id: 'coding', name: 'Coding', icon: Code2, placeholder: 'Ask for code, upload code/scripts, or debug...' },
  { id: 'vision', name: 'Image', icon: ImageIcon, placeholder: 'Describe an image or upload an image to analyze...' },
  { id: 'pdf', name: 'PDF & Docs', icon: FileText, placeholder: 'Upload a document or ask for summaries...' },
  { id: 'search', name: 'Search', icon: Search, placeholder: 'Search research, recent events, or web topics...' }
]

function optimizeImageDataUrl(dataUrl, maxDim = 1400) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const { width, height } = img
      if (width <= maxDim && height <= maxDim && dataUrl.length <= 1400000) {
        resolve(dataUrl)
        return
      }
      const scale = Math.min(1, maxDim / Math.max(width, height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(dataUrl)
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.86))
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

function ChatInput({ retryTrigger = 0 }) {
  const [value, setValue] = useState("")
  const [loading, setLoading] = useState(false)
  const [attachedFile, setAttachedFile] = useState(null)
  const [isListening, setIsListening] = useState(false)
  const [chatError, setChatError] = useState(null)
  const [cooldown, setCooldown] = useState(0)
  
  const fileInputRef = useRef(null)
  const recognitionRef = useRef(null)
  const lastPayloadRef = useRef(null)

  const dispatch = useDispatch()
  const { selectedConversation } = useSelector(state => state.conversations)
  const { activeAgent, quickPrompt } = useSelector(state => state.ui)

  const setActiveAgent = (agentId) => {
    dispatch(setUiActiveAgent(agentId))
    if (agentId === 'coding') dispatch(setActiveArtifactTab('code'))
    else if (agentId === 'vision') dispatch(setActiveArtifactTab('media'))
    else if (agentId === 'pdf' || agentId === 'search') dispatch(setActiveArtifactTab('docs'))
  }

  const activeAgentConfig = agents.find(a => a.id === activeAgent) || agents[0]

  useEffect(() => {
    setChatError(null)
    setCooldown(0)
  }, [selectedConversation?._id])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => {
      setCooldown(prev => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  useEffect(() => {
    if (retryTrigger > 0 && lastPayloadRef.current && !loading) {
      executeStream(lastPayloadRef.current, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryTrigger])

  useEffect(() => {
    if (quickPrompt && !loading) {
      const promptToSend = quickPrompt
      dispatch(setQuickPrompt(null))
      sendPromptInternal(promptToSend, null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickPrompt])

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 15 * 1024 * 1024) {
      alert("File size exceeds 15MB limit.")
      return
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    const isImage = file.type.startsWith('image/')

    const reader = new FileReader()

    if (isImage) {
      reader.onload = async () => {
        const optimizedUrl = await optimizeImageDataUrl(reader.result)
        setAttachedFile({
          name: file.name,
          size: file.size,
          type: file.type,
          dataUrl: optimizedUrl
        })
        setActiveAgent('vision')
      }
      reader.readAsDataURL(file)
    } else if (isPdf) {
      reader.onload = () => {
        const result = reader.result
        const base64 = typeof result === 'string' ? result.split(',')[1] : ''
        setAttachedFile({
          name: file.name,
          size: file.size,
          type: 'application/pdf',
          base64
        })
        setActiveAgent('pdf')
      }
      reader.readAsDataURL(file)
    } else {
      reader.onload = () => {
        setAttachedFile({
          name: file.name,
          size: file.size,
          type: file.type || 'text/plain',
          text: reader.result
        })
        const codeExts = ['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.c', '.cpp', '.html', '.css', '.json', '.sql', '.sh']
        if (codeExts.some(ext => file.name.toLowerCase().endsWith(ext))) {
          setActiveAgent('coding')
        }
      }
      reader.readAsText(file)
    }

    e.target.value = ''
  }

  const toggleListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      alert("Voice speech recognition is not supported in this browser. Please use Google Chrome, Microsoft Edge, or Safari.")
      return
    }

    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop()
      }
      setIsListening(false)
      return
    }

    try {
      const recognition = new SpeechRecognition()
      recognitionRef.current = recognition
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = 'en-US'

      recognition.onstart = () => {
        setIsListening(true)
      }

      recognition.onresult = (event) => {
        let transcript = ''
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          transcript += event.results[i][0].transcript
        }
        if (transcript.trim()) {
          setValue(prev => {
            const trimmed = prev.trim()
            return trimmed ? `${trimmed} ${transcript.trim()}` : transcript.trim()
          })
        }
      }

      recognition.onerror = (event) => {
        console.warn("Speech recognition error:", event.error)
        setIsListening(false)
      }

      recognition.onend = () => {
        setIsListening(false)
      }

      recognition.start()
    } catch (err) {
      console.error("Failed to start speech recognition:", err)
      setIsListening(false)
    }
  }

  const executeStream = async (payload, isRetry = false) => {
    setChatError(null)
    setCooldown(0)
    setLoading(true)

    if (isRetry) {
      dispatch(removeLastMessage())
    }
    dispatch(addMessage({ role: 'assistant', content: '' }))

    try {
      await sendStreamingMessage(
        payload,
        (chunk) => {
          dispatch(appendLastMessageChunk(chunk))
        },
        () => {
          setLoading(false)
        },
        (errObj) => {
          console.error("Agent stream error:", errObj)
          dispatch(setLastMessageError(errObj))
          setChatError(errObj)
          if (errObj?.retryAfterSeconds) {
            setCooldown(errObj.retryAfterSeconds)
          }
          setLoading(false)
        },
        (meta) => {
          dispatch(setLastMessageMeta(meta))
        }
      )
    } catch (err) {
      console.error(err)
      const fallbackErr = {
        code: 'INTERNAL_ERROR',
        title: 'Request Failed',
        message: err?.message || 'Unable to complete the request.',
        suggestion: 'Please try again.',
      }
      dispatch(setLastMessageError(fallbackErr))
      setChatError(fallbackErr)
      setLoading(false)
    }
  }

  const handleStartNewChat = () => {
    setChatError(null)
    setCooldown(0)
    dispatch(setselectedConversation(null))
    dispatch(setMessages([]))
  }

  const sendPromptInternal = async (rawPrompt, currentFile) => {
    const prompt = (rawPrompt || "").trim()
    if ((!prompt && !currentFile) || loading) return

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop()
      setIsListening(false)
    }

    setValue("")
    setAttachedFile(null)
    setChatError(null)
    setLoading(true)

    let currentConv = selectedConversation
    if (!currentConv?._id) {
      currentConv = await createConversation()
      if (currentConv) {
        dispatch(addConversation(currentConv))
        dispatch(setselectedConversation(currentConv))
      }
    }

    // Determine user display message
    let displayMessage = prompt
    if (currentFile) {
      if (currentFile.dataUrl) {
        displayMessage = `![${currentFile.name}](${currentFile.dataUrl})${prompt ? `\n\n${prompt}` : ''}`
      } else if (currentFile.type === 'application/pdf') {
        displayMessage = `📎 **Attached Document:** \`${currentFile.name}\`${prompt ? `\n\n${prompt}` : ''}`
      } else {
        displayMessage = `📎 **Attached File:** \`${currentFile.name}\`${prompt ? `\n\n${prompt}` : ''}`
      }
    }

    // Add user message to UI immediately
    dispatch(addMessage({ role: 'user', content: displayMessage }))

    // Update conversation title if it's the first message or titled "New Chat"
    if (currentConv?._id && (!currentConv.title || currentConv.title === "New Chat")) {
      const titleBase = prompt || currentFile?.name || "New Chat"
      const generatedTitle = titleBase.length > 28 ? titleBase.slice(0, 28).trim() + "..." : titleBase
      dispatch(updateConversationTitle({ conversationId: currentConv._id, title: generatedTitle }))
      updateConversation(currentConv._id, generatedTitle)
    }

    const payload = {
      prompt: prompt || (currentFile ? "Analyze and summarize this file." : ""),
      conversationId: currentConv?._id,
      agent: activeAgent,
      stream: true,
      file: currentFile ? {
        name: currentFile.name,
        size: currentFile.size,
        type: currentFile.type,
        text: currentFile.text,
        base64: currentFile.base64,
        dataUrl: currentFile.dataUrl
      } : null
    }

    lastPayloadRef.current = payload
    await executeStream(payload, false)
  }

  const handleSendMessage = async () => {
    await sendPromptInternal(value, attachedFile)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  const getFileIcon = () => {
    if (!attachedFile) return FileText
    if (attachedFile.dataUrl) return ImageIcon
    if (attachedFile.type === 'application/pdf') return FileText
    return Code2
  }
  const AttachedIcon = getFileIcon()

  return (
    <div className='w-full overflow-hidden px-3 md:px-5 py-4 border-t border-white/[0.06] bg-[#0d0f14]'>
      {/* Hidden File Input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        className="hidden"
        accept=".txt,.md,.pdf,.js,.jsx,.ts,.tsx,.py,.html,.css,.json,.csv,.c,.cpp,.java,.png,.jpg,.jpeg,.webp"
      />

      <div className='flex flex-col gap-2 bg-white/[0.03] border border-white/[0.07] rounded-2xl px-4 pt-3 pb-3'>
        {/* Dismissible API Limit / Context Window Error Banner */}
        {chatError && (
          <div className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-xs border ${
            chatError.code === 'CONTEXT_WINDOW_FULL'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-red-500/10 border-red-500/30 text-red-200'
          }`}>
            <div className='flex items-center gap-2 min-w-0'>
              <AlertTriangle size={15} className={chatError.code === 'CONTEXT_WINDOW_FULL' ? 'text-amber-400 shrink-0' : 'text-red-400 shrink-0'} />
              <div className='min-w-0'>
                <span className='font-semibold mr-1.5'>{chatError.title}:</span>
                <span className='opacity-90'>{chatError.message}</span>
                {cooldown > 0 && (
                  <span className='ml-2 font-mono text-[11px] px-1.5 py-0.5 rounded bg-black/30'>
                    {cooldown}s
                  </span>
                )}
              </div>
            </div>
            <div className='flex items-center gap-1.5 shrink-0'>
              {lastPayloadRef.current && chatError.code !== 'INVALID_API_KEY' && (
                <button
                  type='button'
                  disabled={cooldown > 0 || loading}
                  onClick={() => executeStream(lastPayloadRef.current, true)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    cooldown > 0 || loading
                      ? 'opacity-50 cursor-not-allowed border-white/10'
                      : 'bg-white/10 hover:bg-white/20 border-white/15'
                  }`}
                >
                  <RefreshCw size={11} />
                  <span>{cooldown > 0 ? `${cooldown}s` : 'Retry'}</span>
                </button>
              )}
              {chatError.code === 'CONTEXT_WINDOW_FULL' && (
                <button
                  type='button'
                  onClick={handleStartNewChat}
                  className='flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-indigo-500/25 hover:bg-indigo-500/40 text-indigo-200 border border-indigo-400/30 cursor-pointer'
                >
                  <PlusCircle size={11} />
                  <span>New Chat</span>
                </button>
              )}
              <button
                type='button'
                onClick={() => setChatError(null)}
                className='p-1 rounded-md hover:bg-white/10 text-slate-300 cursor-pointer'
                title='Dismiss'
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Agent Mode Selector Pills */}
        <div className='flex items-center gap-1.5 pb-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-white/[0.05]'>
          {agents.map((ag) => {
            const isSelected = activeAgent === ag.id
            const Icon = ag.icon
            return (
              <button
                key={ag.id}
                type='button'
                onClick={() => setActiveAgent(ag.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all duration-150 border cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-sm'
                    : 'bg-white/[0.03] text-slate-400 border-transparent hover:bg-white/[0.06] hover:text-slate-200'
                }`}
              >
                <Icon size={12} className={isSelected ? 'text-indigo-400' : 'text-slate-500'} />
                <span>{ag.name}</span>
              </button>
            )
          })}
        </div>

        {/* Attached File Preview Card */}
        {attachedFile && (
          <div className='flex items-center justify-between bg-indigo-500/10 border border-indigo-500/25 rounded-xl px-3 py-2 text-xs'>
            <div className='flex items-center gap-2.5 overflow-hidden'>
              {attachedFile.dataUrl ? (
                <img
                  src={attachedFile.dataUrl}
                  alt={attachedFile.name}
                  className='w-8 h-8 rounded object-cover border border-white/10 shrink-0'
                />
              ) : (
                <div className='w-8 h-8 rounded-lg bg-indigo-500/20 flex items-center justify-center shrink-0 text-indigo-300'>
                  <AttachedIcon size={16} />
                </div>
              )}
              <div className='flex flex-col min-w-0'>
                <span className='font-medium text-slate-200 truncate max-w-[240px] md:max-w-[400px]'>
                  {attachedFile.name}
                </span>
                <span className='text-[10px] text-slate-400'>
                  {formatFileSize(attachedFile.size)} • {attachedFile.type || 'Document'}
                </span>
              </div>
            </div>
            <button
              type='button'
              onClick={() => setAttachedFile(null)}
              className='p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer'
              title='Remove attachment'
            >
              <X size={14} />
            </button>
          </div>
        )}

        <textarea
          placeholder={isListening ? "Listening... speak now" : activeAgentConfig.placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          className={`w-full bg-transparent outline-none resize-none text-[14px] text-slate-200 placeholder:text-slate-600 leading-relaxed [scrollbar-width:none] [&::-webkit-scrollbar]:hidden disabled:opacity-50 ${
            isListening ? 'placeholder:text-red-400' : ''
          }`}
          rows={3}
          disabled={loading}
        />

        <div className='flex items-center justify-between'>
          <div className='flex items-center gap-1.5'>
            {/* Paperclip File Import Button */}
            <button
              type='button'
              onClick={() => fileInputRef.current?.click()}
              title='Attach file, PDF, code, or image'
              className='flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/[0.08] border border-transparent hover:border-white/[0.08] transition-all duration-150 bg-transparent cursor-pointer'
            >
              <Paperclip size={16} />
            </button>

            {/* Microphone Voice Chat Button */}
            <button
              type='button'
              onClick={toggleListening}
              title={isListening ? 'Stop listening' : 'Start voice input'}
              className={`flex items-center justify-center w-8 h-8 rounded-lg border transition-all duration-150 cursor-pointer ${
                isListening
                  ? 'bg-red-500/20 text-red-400 border-red-500/40 animate-pulse'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.08] border-transparent hover:border-white/[0.08] bg-transparent'
              }`}
            >
              {isListening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>

            {/* Listening Indicator Pill */}
            {isListening && (
              <span className='flex items-center gap-1.5 text-xs text-red-400 font-medium px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20'>
                <span className='w-1.5 h-1.5 rounded-full bg-red-400 animate-ping' />
                Listening...
              </span>
            )}

            {/* Free-tier large prompt indicator */}
            {value.length > 14000 && (
              <span className='text-[11px] text-amber-400/90 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20'>
                Large input (~{Math.ceil(value.length / 4).toLocaleString()} tokens)
              </span>
            )}
          </div>

          <button
            type='button'
            disabled={(!value.trim() && !attachedFile) || loading}
            onClick={handleSendMessage}
            className={`flex items-center justify-center w-8 h-8 rounded-lg border-none cursor-pointer transition-all duration-150 ${
              (value.trim() || attachedFile) && !loading
                ? 'bg-linear-to-br from-indigo-500 to-violet-700 hover:opacity-90 text-white shadow-sm shadow-indigo-500/25'
                : 'bg-white/[0.05] text-slate-600 cursor-not-allowed'
            }`}
          >
            {loading ? <Loader2 size={14} className='animate-spin' /> : <Send size={14} />}
          </button>
        </div>
      </div>
    </div>
  )
}

export default ChatInput

