'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'

type Status = 'idle' | 'loading' | 'done' | 'error'

const REGIONS = [
  { value: 'americas', label: 'NA',  color: '#60a5fa' },
  { value: 'europe',   label: 'EU',  color: '#fb923c' },
  { value: 'asia',     label: 'KR',  color: '#f87171' },
  { value: 'sea',      label: 'SEA', color: '#34d399' },
]

export default function Home() {
  const router = useRouter()
  const [gameName,   setGameName]   = useState('')
  const [tagLine,    setTagLine]    = useState('')
  const [region,     setRegion]     = useState('americas')
  const [regionOpen, setRegionOpen] = useState(false)
  const [status,     setStatus]     = useState<Status>('idle')
  const [progress,   setProgress]   = useState({ msg: '', pct: 0 })
  const [error,      setError]      = useState('')
  const nameRef   = useRef<HTMLInputElement>(null)
  const tagRef    = useRef<HTMLInputElement>(null)
  const regionRef = useRef<HTMLDivElement>(null)
  const sseRef    = useRef<EventSource | null>(null)

  useEffect(() => () => { sseRef.current?.close() }, [])

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (regionRef.current && !regionRef.current.contains(e.target as Node)) {
        setRegionOpen(false)
      }
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [])

  function handleHashInput(value: string) {
    const idx = value.indexOf('#')
    if (idx !== -1) {
      setGameName(value.slice(0, idx))
      setTagLine(value.slice(idx + 1))
      tagRef.current?.focus()
    } else {
      setGameName(value)
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const name = gameName.trim()
    const tag  = tagLine.trim()
    if (!name || !tag) return

    setStatus('loading')
    setProgress({ msg: 'Connecting…', pct: 0 })
    setError('')

    const url = `/api/generate?gameName=${encodeURIComponent(name)}&tagLine=${encodeURIComponent(tag)}&region=${region}`
    const sse = new EventSource(url)
    sseRef.current = sse

    sse.addEventListener('message', (e) => {
      let data: { type: string; msg?: string; pct?: number; slug?: string }
      try { data = JSON.parse(e.data) } catch { return }

      if (data.type === 'progress') {
        setProgress({ msg: data.msg ?? '', pct: data.pct ?? 0 })
      } else if (data.type === 'done' && data.slug) {
        sse.close()
        setStatus('done')
        router.push(`/wrapped/${data.slug}`)
      } else if (data.type === 'error') {
        sse.close()
        setStatus('error')
        setError(data.msg ?? 'Something went wrong')
      }
    })

    sse.onerror = () => {
      sse.close()
      setStatus('error')
      setError('Connection lost. Check that your Riot ID is correct and try again.')
    }
  }

  const activeRegion = REGIONS.find(r => r.value === region)!

  return (
    <main className="relative min-h-screen bg-gradient-to-br from-violet-950 via-black to-indigo-950 flex flex-col items-center justify-center text-white px-6">
      <div
        className="absolute inset-0 bg-cover bg-center pointer-events-none"
        style={{ backgroundImage: 'url(/assets/default-bg.jpg)', opacity: 0.18 }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(100,80,255,0.15) 0%, transparent 70%)' }}
      />

      <div className="relative text-center space-y-8 w-full max-w-sm">
        <div className="space-y-2">
          <p className="text-violet-400 text-[11px] font-bold tracking-[0.4em] uppercase">2026</p>
          <h1 className="text-6xl font-black tracking-tight leading-none">
            TFT<br />Wrapped
          </h1>
          <p className="text-gray-400">Your year in Teamfight Tactics, by the numbers.</p>
        </div>

        {status === 'idle' && (
          <form onSubmit={submit} className="space-y-4">
            {/* Wrapper so dropdown can live outside the overflow-hidden pill */}
            <div className="relative" ref={regionRef}>
              <div
                className="flex items-stretch rounded-[6px] overflow-hidden"
                style={{ background: 'linear-gradient(227deg,#2a2a4a -134%,#18183a 100%)', boxShadow: '0 1px 0 0 #575792 inset,0 2px 12px rgba(0,0,0,0.5)' }}
              >
                {/* Name input: flex-1 so #TAG sits on the right with a sizeable gap */}
                <input
                  ref={nameRef}
                  type="text"
                  placeholder="Username"
                  value={gameName}
                  size={1}
                  onChange={e => handleHashInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  style={{ fontFamily: 'inherit', textAlign: 'left' }}
                  className="flex-1 min-w-0 bg-transparent px-4 py-3.5 text-white placeholder-white/25 font-semibold focus:outline-none text-base"
                />

                <div className="flex items-center text-white/50 font-black text-lg select-none">#</div>

                <input
                  ref={tagRef}
                  type="text"
                  placeholder="TAG"
                  value={tagLine}
                  onChange={e => setTagLine(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Backspace' && tagLine === '') {
                      e.preventDefault()
                      nameRef.current?.focus()
                    }
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={5}
                  style={{ fontFamily: 'inherit', textAlign: 'left' }}
                  className="w-24 bg-transparent pl-1 pr-7 py-3.5 text-white placeholder-white/25 font-semibold focus:outline-none text-base uppercase"
                />

                <div className="w-px bg-white/10 my-2.5 flex-shrink-0" />

                {/* Region trigger: fixed width so changing region doesn't move the divider */}
                <button
                  type="button"
                  onClick={() => setRegionOpen(v => !v)}
                  className="flex items-center justify-center gap-1.5 py-3.5 focus:outline-none flex-shrink-0"
                  style={{ width: '5rem' }}
                >
                  <span
                    className="inline-flex items-center justify-center whitespace-nowrap px-1.5 py-0.5 rounded-[4px] text-xs font-bold leading-none"
                    style={{
                      background: activeRegion.color + '22',
                      border: `1.5px solid ${activeRegion.color}`,
                      color: activeRegion.color,
                      minWidth: '2.25rem',
                    }}
                  >
                    {activeRegion.label}
                  </span>
                  <span className="text-white/40 text-[9px]">▾</span>
                </button>
              </div>

              {/* Dropdown panel (outside the overflow-hidden pill) */}
              {regionOpen && (
                <div
                  className="absolute top-full right-0 mt-1 rounded-[6px] overflow-hidden z-50 p-1.5 space-y-1"
                  style={{ background: '#18183a', boxShadow: '0 4px 20px rgba(0,0,0,0.6), 0 1px 0 0 #575792 inset' }}
                >
                  {REGIONS.map(r => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => { setRegion(r.value); setRegionOpen(false) }}
                      className="flex items-center justify-center px-2 py-1 rounded-[4px] hover:bg-white/5 transition-colors w-full"
                    >
                      <span
                        className="inline-flex items-center justify-center whitespace-nowrap px-1.5 py-0.5 rounded-[4px] text-xs font-bold leading-none"
                        style={{
                          background: r.color + '22',
                          border: `1.5px solid ${r.color}`,
                          color: r.color,
                          minWidth: '2.25rem',
                        }}
                      >
                        {r.label}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={!gameName.trim() || !tagLine.trim()}
              className="w-full bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 text-white font-bold py-4 rounded-full text-base transition-all"
            >
              Generate My Wrapped →
            </button>
          </form>
        )}

        {status === 'loading' && (
          <div className="space-y-5">
            <p className="text-violet-300 font-bold text-sm">Generating your TFT Wrapped…</p>

            <div
              className="rounded-[4px] overflow-hidden"
              style={{ background: 'rgba(255,255,255,0.05)', boxShadow: '0 1px 0 0 #575792 inset' }}
            >
              <div
                className="h-2 rounded-[4px] transition-all duration-500"
                style={{
                  width: `${Math.max(progress.pct, 2)}%`,
                  background: 'linear-gradient(90deg,#7c3aed,#a855f7)',
                }}
              />
            </div>

            <p className="text-white/50 text-sm">{progress.msg || 'Starting up…'}</p>

            <p className="text-white/25 text-xs">
              All your 2026 matches are fetched one by one — this may take several minutes for active players.
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-4">
            <div
              className="rounded-[4px] px-4 py-3 text-left"
              style={{ background: 'rgba(239,68,68,0.1)', boxShadow: '0 1px 0 0 rgba(239,68,68,0.3) inset' }}
            >
              <p className="text-red-400 text-sm font-semibold">Something went wrong</p>
              <p className="text-red-300/70 text-xs mt-1">{error}</p>
            </div>
            <button
              onClick={() => { setStatus('idle'); setError('') }}
              className="text-violet-400 hover:text-violet-300 text-sm underline"
            >
              Try again
            </button>
          </div>
        )}

      </div>
    </main>
  )
}
