import React, { useEffect, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import MessageBubble from './MessageBubble'
import { setQuickPrompt } from '../redux/uiSlice'

function MessageList({ onRetry }) {
  const { selectedConversation } = useSelector(state => state.conversations)
  const { messages } = useSelector(state => state.message)
  const dispatch = useDispatch()
  const bottomRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  return (
    <div className='flex-1 overflow-y-auto px-6 py-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
      {(!messages || messages.length === 0 || !selectedConversation) ? (
        <div className='h-full flex flex-col items-center justify-center gap-4 text-center'>
          <div className='flex flex-col gap-1.5'>
            <h1 className='text-[20px] font-semibold text-slate-200 tracking-tight'>MatAI</h1>
            <p className='text-[15px] font-semibold text-slate-400 tracking-tight'>How can I help you?</p>
            <p className='text-[13px] text-slate-600 max-w-[260px] leading-relaxed'>
              Ask me anything-code, ideas, explanations, or just a quick question.
            </p>
          </div>
          <div className='flex flex-wrap justify-center gap-2 mt-1'>
            {["Write a Netflix clone", "Explain Redis", "Build a dashboard"].map((s, idx) => (
              <button
                key={idx}
                type='button'
                onClick={() => dispatch(setQuickPrompt(s))}
                className='text-[12px] text-slate-400 bg-white/[0.04] border border-white/[0.07] px-3 py-1.5 rounded-lg hover:bg-white/[0.08] hover:text-slate-200 transition-colors duration-150 cursor-pointer'
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className='flex flex-col gap-4 max-w-3xl mx-auto w-full'>
          {messages.map((msg, i) => (
            <MessageBubble
              key={msg._id || i}
              role={msg?.role}
              content={msg?.content}
              isError={msg?.isError}
              error={msg?.error}
              meta={msg?.meta}
              isLast={i === messages.length - 1}
              onRetry={onRetry}
            />
          ))}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  )
}

export default MessageList
