import { useSyncExternalStore } from 'react'

/**
 * Panier local : il sert à regrouper plusieurs formations dans une seule commande
 * (create_order accepte jusqu'à 20 formations). Il reste dans ce navigateur.
 */
export interface CartLine {
  id: string
  slug: string
  faculty: string
  title: string
  price: number
  accessDays: number
}

const KEY = 'elitemed.cart'
const listeners = new Set<() => void>()
let cache: CartLine[] | null = null

function read(): CartLine[] {
  if (cache) return cache
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartLine[]
    cache = Array.isArray(parsed) ? parsed.filter((l) => l && typeof l.id === 'string').slice(0, 20) : []
  } catch {
    cache = []
  }
  return cache
}

function write(lines: CartLine[]) {
  cache = lines
  try { localStorage.setItem(KEY, JSON.stringify(lines)) } catch { /* stockage plein ou privé */ }
  listeners.forEach((fn) => fn())
}

window.addEventListener('storage', (e) => {
  if (e.key === KEY) { cache = null; listeners.forEach((fn) => fn()) }
})

export const cart = {
  lines: read,
  has: (id: string) => read().some((l) => l.id === id),
  add: (line: CartLine) => { if (!cart.has(line.id) && read().length < 20) write([...read(), line]) },
  remove: (id: string) => write(read().filter((l) => l.id !== id)),
  clear: () => write([]),
}

export function useCart() {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    read,
  )
}

export const cartTotal = (lines: CartLine[]) => lines.reduce((sum, l) => sum + Math.round(l.price * 100), 0) / 100
