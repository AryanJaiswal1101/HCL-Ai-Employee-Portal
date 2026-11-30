import { Bot, Mic, Send, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api } from '../api'
import { useToast } from '../components/Toast'
import type { ChatMessage, Health } from '../types'

const SUGGESTIONS = ['What is the leave policy?', 'What are the working hours?', 'Can I work from home?', 'Who do I contact for IT problems?']

type SpeechRecognitionCtor = new () => {
  lang: string; interimResults: boolean; maxAlternatives: number
  onstart: () => void; onend: () => void; onerror: () => void
  onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void
  start: () => void; stop: () => void
}

const plain = (s: string) => s.replace(/\*\*|__|`|^#+\s*/gm, '')

export default function Assistant() {
  const toast = useToast()
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [voice, setVoice] = useState(true)
  const [listening, setListening] = useState(false)
  const [health, setHealth] = useState<Health | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => { api.health().then(setHealth).catch(() => {}) }, [])
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }) }, [chat, busy])
  useEffect(() => () => window.speechSynthesis?.cancel(), [])

  function speak(text: string) {
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(plain(text)))
  }

  function startVoice() {
    const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor }
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!Rec) return toast('Voice input is not supported in this browser. Try Chrome or Edge.', 'error')
    const r = new Rec()
    r.lang = 'en-IN'
    r.interimResults = false
    r.maxAlternatives = 1
    r.onstart = () => setListening(true)
    r.onend = () => setListening(false)
    r.onerror = () => { setListening(false); toast('Could not hear you. Check microphone permission.', 'error') }
    r.onresult = (e) => setQ(e.results[0][0].transcript)
    r.start()
  }

  async function ask(e?: FormEvent, text?: string) {
    e?.preventDefault()
    const question = (text ?? q).trim()
    if (!question || busy) return
    const history = chat
    setChat((c) => [...c, { role: 'user', text: question }])
    setQ('')
    setBusy(true)
    try {
      const r = await api.chat(question, history)
      setChat((c) => [...c, { role: 'assistant', text: r.answer, sources: r.sources, provider: r.provider, fallback: r.fallback }])
      if (voice && !r.fallback) speak(r.answer)
    } catch (err) {
      setChat((c) => [...c, { role: 'assistant', text: err instanceof Error ? err.message : 'Unable to reach the assistant.', fallback: true }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="assistant panel">
      <div className="assistant-head">
        <div className="bot-icon"><Bot /></div>
        <div>
          <h3>Employee Handbook Assistant</h3>
          <p className="muted">Answers are grounded in the latest uploaded handbook documents.</p>
        </div>
        <div className="head-right">
          {health && <span className={`pill ${health.ai_configured ? 'ok' : 'warn'}`} title={health.ai_model ?? ''}>
            {health.ai_configured ? `AI · ${health.ai_provider}` : 'NO AI KEY · SEARCH ONLY'}
          </span>}
          <button type="button" className={`btn small ${voice ? 'on' : ''}`} onClick={() => { if (voice) window.speechSynthesis?.cancel(); setVoice(!voice) }} title="Toggle spoken answers">
            {voice ? <Volume2 size={15} /> : <VolumeX size={15} />}<span>{voice ? 'Voice on' : 'Voice off'}</span>
          </button>
        </div>
      </div>

      <div className="messages" aria-live="polite" aria-busy={busy}>
        {chat.length === 0 && <div className="empty">
          <Bot size={35} />
          <h3>How can I help you?</h3>
          <p>Try asking about leave, attendance, benefits or workplace policies.</p>
          <div className="suggestions">{SUGGESTIONS.map((s) => <button key={s} onClick={() => ask(undefined, s)}>{s}</button>)}</div>
        </div>}
        {chat.map((m, i) => <div className={`bubble ${m.role}`} key={i}>
          <b>{m.role === 'user' ? 'You' : 'Handbook Assistant'}</b>
          <p>{plain(m.text)}</p>
          {!!m.sources?.length && <div className="source-list">
            <small className="source-heading">HANDBOOK REFERENCES</small>
            {m.sources.map((s, n) => <small className="source-item" key={`${s.title}-${s.section}-${n}`}>
              <FileTextIcon /> <span>{s.title} · {s.section} · Version {s.version}</span>
            </small>)}
          </div>}
          {m.fallback && <small className="answer-note">Search-only response · verify important details with HR</small>}
        </div>)}
        {busy && <div className="bubble assistant typing" role="status">
          <b>Handbook Assistant</b>
          <p>Searching relevant handbook sections <span className="typing-dots"><i /><i /><i /></span></p>
        </div>}
        <div ref={bottom} />
      </div>

      <form className="ask" onSubmit={ask}>
        <button type="button" className={`mic ${listening ? 'listening' : ''}`} onClick={startVoice} title="Ask by voice" aria-label="Ask by voice"><Mic size={18} /></button>
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={1000} placeholder={listening ? 'Listening…' : 'Ask or speak a question about the handbook…'} />
        <button className="btn primary" disabled={busy || !q.trim()} aria-label="Send"><Send size={17} /></button>
      </form>
      <p className="disclaimer">AI answers are based on uploaded handbook content, not personal employment records. Confirm important matters with HR.</p>
    </div>
  )
}

function FileTextIcon() {
  return <span className="source-mark" aria-hidden="true">§</span>
}
