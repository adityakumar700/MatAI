import React, { useState } from 'react'
import { Check, Copy, Download, Eye, PanelRightOpen } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'
import Prism from 'prismjs'
import 'prismjs/components/prism-javascript'
import 'prismjs/components/prism-python'
import 'prismjs/components/prism-jsx'
import 'prismjs/components/prism-typescript'
import 'prismjs/components/prism-css'
import 'prismjs/components/prism-markup'
import 'prismjs/components/prism-json'
import 'prismjs/components/prism-bash'
import 'prismjs/themes/prism-tomorrow.css'
import { setArtifactOpen, setActiveArtifactTab, setSelectedCodeId } from '../redux/uiSlice'
import { getExtensionForLanguage } from '../utils/extractArtifacts'

function CodeBlock({ language = 'javascript', value = '' }) {
  const [copied, setCopied] = useState(false)
  const dispatch = useDispatch()
  const { messages } = useSelector(state => state.message)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy code:', err)
    }
  }

  const handleDownload = () => {
    const ext = getExtensionForLanguage(language)
    const blob = new Blob([value], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `code.${ext}`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleOpenInStudio = () => {
    // Match snippet id if present in current messages
    messages?.forEach((m, mIdx) => {
      if (m.role !== 'assistant' || !m.content) return
      const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g
      let match
      let bIdx = 0
      while ((match = regex.exec(m.content)) !== null) {
        if (match[2].replace(/\n$/, '') === value) {
          dispatch(setSelectedCodeId(`code-${mIdx}-${bIdx}`))
        }
        bIdx++
      }
    })
    dispatch(setActiveArtifactTab('code'))
    dispatch(setArtifactOpen(true))
  }

  const langKey = language?.toLowerCase() || 'javascript'
  const grammar = Prism.languages[langKey] || Prism.languages.javascript || Prism.languages.markup
  const isPreviewable = langKey === 'html' || langKey === 'htm' || langKey === 'svg'

  const lines = value.split('\n')

  return (
    <div className='my-4 rounded-xl overflow-hidden border border-white/[0.1] bg-[#0c0f17] shadow-xl text-[13px] font-mono'>
      {/* Top Bar */}
      <div className='flex items-center justify-between px-4 py-2 bg-[#121622] border-b border-white/[0.07]'>
        <div className='flex items-center gap-2'>
          <span className='w-2.5 h-2.5 rounded-full bg-indigo-500/80 inline-block' />
          <span className='text-xs font-medium text-slate-300 uppercase tracking-wider'>
            {language || 'code'}
          </span>
        </div>
        <div className='flex items-center gap-1'>
          <button
            type='button'
            onClick={handleOpenInStudio}
            className='hidden lg:flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md text-indigo-300 hover:text-indigo-200 hover:bg-indigo-500/15 transition-colors border-none bg-transparent cursor-pointer'
            title={isPreviewable ? 'Open live preview in Workspace Studio' : 'Inspect in Workspace Studio'}
          >
            {isPreviewable ? <Eye size={13} /> : <PanelRightOpen size={13} />}
            <span>{isPreviewable ? 'Preview' : 'Studio'}</span>
          </button>
          <button
            type='button'
            onClick={handleDownload}
            className='flex items-center gap-1 px-2 py-1 text-xs rounded-md text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors border-none bg-transparent cursor-pointer'
            title='Download file'
          >
            <Download size={13} />
          </button>
          <button
            type='button'
            onClick={handleCopy}
            className='flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors border-none bg-transparent cursor-pointer'
            title='Copy code to clipboard'
          >
            {copied ? (
              <>
                <Check size={13} className='text-emerald-400' />
                <span className='text-emerald-400'>Copied!</span>
              </>
            ) : (
              <>
                <Copy size={13} />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Code Table with Line Numbers */}
      <div className='overflow-x-auto p-3 [scrollbar-width:thin]'>
        <table className='w-full border-collapse'>
          <tbody>
            {lines.map((line, idx) => {
              const highlighted = grammar ? Prism.highlight(line || ' ', grammar, langKey) : line || ' '
              return (
                <tr key={idx} className='leading-6 hover:bg-white/[0.02]'>
                  <td className='select-none text-right pr-4 text-slate-600 w-10 text-[12px] align-top'>
                    {idx + 1}
                  </td>
                  <td className='pl-2 text-slate-200 whitespace-pre font-mono'>
                    <span dangerouslySetInnerHTML={{ __html: highlighted }} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default CodeBlock
