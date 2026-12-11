import React, { useState } from 'react'
import Nav from './Nav'
import MessageList from './MessageList'
import ChatInput from './ChatInput'

function ChatArea() {
  const [retryTrigger, setRetryTrigger] = useState(0)

  return (
    <div className='flex-1 flex flex-col'>
      <Nav/>
      <MessageList onRetry={() => setRetryTrigger(prev => prev + 1)} />
      <ChatInput retryTrigger={retryTrigger} />
    </div>
  )
}

export default ChatArea

