import { supabase } from './supabase'

const DEVICE_KEY = 'em_device_id'
let memoryDeviceId: string | null = null

/** Identifiant stable de cet appareil/navigateur (créé à la première visite). */
export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(DEVICE_KEY, id)
    }
    return id
  } catch {
    // Stockage indisponible (navigation privée stricte) : identifiant valable pour cette page.
    memoryDeviceId ??= crypto.randomUUID()
    return memoryDeviceId
  }
}

/** Libellé lisible, ex. « Chrome · Windows ». */
export function deviceLabel(): string {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Navigateur'
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad|iPod/.test(ua)
        ? 'iOS'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Système inconnu'
  return `${browser} · ${os}`
}

export type ClaimResult = { status: 'ok' } | { status: 'device_limit'; max: number } | { status: 'error' }

/** Enregistre cet appareil et en fait la seule session active. */
export async function claimSession(): Promise<ClaimResult> {
  const { data, error } = await supabase.rpc('claim_session', {
    p_device_id: getDeviceId(),
    p_device_label: deviceLabel(),
  })
  if (error || !data) return { status: 'error' }

  const r = data as { status?: string; max?: number }
  if (r.status === 'device_limit') return { status: 'device_limit', max: r.max ?? 2 }
  return { status: 'ok' }
}

export type SessionStatus = 'ok' | 'replaced' | 'unclaimed' | 'anonymous' | 'error'

export async function fetchSessionStatus(): Promise<SessionStatus> {
  const { data, error } = await supabase.rpc('session_status')
  if (error || typeof data !== 'string') return 'error'
  if (data === 'ok' || data === 'replaced' || data === 'unclaimed' || data === 'anonymous') {
    return data
  }
  return 'error'
}
