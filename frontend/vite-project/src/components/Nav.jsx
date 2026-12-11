import { MessageSquare, PanelRightClose, PanelRightOpen, Trash2 } from 'lucide-react'
import React, { useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { deleteConversation } from '../features/deleteConversation'
import { removeConversation, setselectedConversation } from '../redux/conversationSlice'
import { setMessages } from '../redux/messageSlice'
import { toggleArtifactOpen } from '../redux/uiSlice'
import { extractArtifacts } from '../utils/extractArtifacts'

function Nav() {
  const { selectedConversation } = useSelector(state => state.conversations)
  const { messages } = useSelector(state => state.message)
  const { artifactOpen } = useSelector(state => state.ui)
  const dispatch = useDispatch()

  const artifactCount = useMemo(() => {
    const { codeBlocks, images, documents, links } = extractArtifacts(messages || [])
    return codeBlocks.length + images.length + documents.length + links.length
  }, [messages])

  const handleDeleteCurrent = async () => {
    if (!selectedConversation?._id) return
    const id = selectedConversation._id
    await deleteConversation(id)
    dispatch(removeConversation(id))
    dispatch(setselectedConversation(null))
    dispatch(setMessages([]))
  }

  return (
    <div className='h-14 flex items-center justify-between px-5 border-b border-white/[0.06] bg-[#0d0f14] shrink-0'>
      {selectedConversation ? (
        <div className='flex items-center gap-2.5 min-w-0'>
          <div className='flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-500/10 border border-indigo-500/20 shrink-0'>
            <MessageSquare size={13} className='text-indigo-400' />
          </div>
          <div className='text-[14px] font-semibold text-slate-100 tracking-tight truncate max-w-[340px]'>
            {selectedConversation?.title || "New Chat"}
          </div>
          <div className='text-[10px] font-medium text-slate-500 bg-white/[0.04] border border-white/[0.06] px-2 py-0.5 rounded-full shrink-0'>
            {messages?.length || 0} Messages
          </div>
        </div>
      ) : (
        <div className='flex items-center gap-2 text-[13px] font-medium text-slate-400'>
          <span>New Conversation</span>
        </div>
      )}

      <div className='flex items-center gap-2'>
        <button
          type='button'
          onClick={() => dispatch(toggleArtifactOpen())}
          title={artifactOpen ? 'Hide Workspace Studio' : 'Open Workspace Studio'}
          className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors duration-150 cursor-pointer ${
            artifactOpen
              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
              : 'bg-white/[0.04] text-slate-300 border-white/[0.07] hover:bg-white/[0.08]'
          }`}
        >
          {artifactOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          <span>Studio</span>
          {artifactCount > 0 && (
            <span className='text-[10px] px-1.5 py-0 rounded-full bg-indigo-500/25 text-indigo-200'>
              {artifactCount}
            </span>
          )}
        </button>

        {selectedConversation && (
          <button
            onClick={handleDeleteCurrent}
            title="Delete this chat"
            className='flex items-center justify-center w-7 h-7 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 border border-transparent transition-colors duration-150 bg-transparent cursor-pointer'
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </div>
  )
}

export default Nav

