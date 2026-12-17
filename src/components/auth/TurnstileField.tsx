import { useEffect, useRef, useState } from 'react'

type Turnstile = {
  render: (element: HTMLElement, options: {
    sitekey: string
    size: 'flexible'
    callback: (token: string) => void
    'expired-callback': () => void
    'error-callback': () => void
  }) => string
  remove: (widgetId: string) => void
}

declare global {
  interface Window { turnstile?: Turnstile }
}

let loading: Promise<Turnstile> | undefined

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!loading) {
    loading = new Promise<Turnstile>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.onload = () => window.turnstile ? resolve(window.turnstile) : script.onerror?.(new Event('error'))
      script.onerror = () => {
        script.remove()
        loading = undefined
        reject(new Error('Turnstile indisponible'))
      }
      document.head.appendChild(script)
    })
  }
  return loading
}

export default function TurnstileField({ siteKey, onToken }: { siteKey: string; onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    let widget: string | undefined
    const failed = () => {
      if (!active) return
      onToken('')
      setError(true)
    }
    loadTurnstile().then(api => {
      if (!active || !container.current) return
      widget = api.render(container.current, {
        sitekey: siteKey,
        size: 'flexible',
        callback: token => {
          if (active) { setError(false); onToken(token) }
        },
        'expired-callback': () => { if (active) onToken('') },
        'error-callback': failed,
      })
    }).catch(failed)
    return () => {
      active = false
      if (widget) window.turnstile?.remove(widget)
    }
  }, [siteKey, attempt, onToken])

  return (
    <div>
      <div ref={container} />
      {error && <button type="button" className="text-button" onClick={() => {
        setError(false)
        setAttempt(n => n + 1)
      }}>Relancer la vérification de sécurité</button>}
    </div>
  )
}
