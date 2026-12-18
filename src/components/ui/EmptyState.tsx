import type { ReactNode } from 'react'
import './EmptyState.css'

export type StickerName = 'reviews' | 'resources' | 'courses' | 'search' | 'queue' | 'locked' | 'orders' | 'notFound'

const STICKERS: Record<StickerName, (size: number) => ReactNode> = {
  reviews: (size) => (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" stroke="#08336b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M20 30a10 10 0 0 1 10-10h60a10 10 0 0 1 10 10v36a10 10 0 0 1-10 10H50L32 92V76h-2a10 10 0 0 1-10-10z" fill="#dbe6fd"/><path d="M42 39l3.5 7 7.7 1.1-5.6 5.4 1.3 7.7L42 56.6l-6.9 3.6 1.3-7.7-5.6-5.4 7.7-1.1z" fill="#F5D650"/><path d="M78 39l3.5 7 7.7 1.1-5.6 5.4 1.3 7.7L78 56.6l-6.9 3.6 1.3-7.7-5.6-5.4 7.7-1.1z" fill="#fff" strokeDasharray="4 4"/><path d="M60 39l3.5 7 7.7 1.1-5.6 5.4 1.3 7.7L60 56.6l-6.9 3.6 1.3-7.7-5.6-5.4 7.7-1.1z" fill="#fff" strokeDasharray="4 4"/><path d="M100 14l3 6M108 24l-6 2" stroke="#0571CB"/></svg>
  ),
  resources: (size) => (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" stroke="#08336b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M18 52l42-16 42 16v38L60 106 18 90z" fill="#dbe6fd"/><path d="M60 68v38M18 52l42 16 42-16"/><path d="M18 52L8 66l42 16 10-14M102 52l10 14-42 16-10-14" fill="#fff"/><path d="M46 18c4 6 4 12 0 18M60 12v20M74 18c-4 6-4 12 0 18" stroke="#0571CB" strokeDasharray="1 7"/><circle cx="92" cy="22" r="5" fill="#F5D650"/></svg>
  ),
  courses: (size) => (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" stroke="#08336b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M22 80c14-6 26-6 38 2 12-8 24-8 38-2v18c-14-6-26-6-38 2-12-8-24-8-38-2z" fill="#dbe6fd"/><path d="M60 82v18"/><path d="M60 22L18 40l42 18 42-18z" fill="#08336b"/><path d="M36 48v14c0 6 11 10 24 10s24-4 24-10V48" fill="#fff"/><path d="M100 40v20" stroke="#0571CB"/><circle cx="100" cy="64" r="4.5" fill="#F5D650"/></svg>
  ),
  search: (size) => (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" stroke="#08336b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><circle cx="52" cy="52" r="28" fill="#dbe6fd"/><circle cx="52" cy="52" r="19" fill="#fff"/><path d="M73 73l24 24" strokeWidth="9"/><path d="M73 73l24 24" stroke="#F5D650" strokeWidth="3"/><path d="M46 46a6 6 0 1 1 8 5.7c-1.5.6-2 1.6-2 3V57"/><circle cx="52" cy="63" r="1.6" fill="#08336b"/></svg>
  ),
  queue: (size) => (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" stroke="#08336b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><rect x="28" y="22" width="64" height="80" rx="8" fill="#dbe6fd"/><path d="M46 16h28v14H46z" fill="#fff"/><circle cx="60" cy="64" r="20" fill="#fff"/><path d="M51 64l6 6 12-13" stroke="#0571CB" strokeWidth="4.5"/><path d="M98 26l4-4M104 36h6M18 40h-6" stroke="#F5D650" strokeWidth="4"/></svg>
  ),
  locked: (size) => (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" stroke="#08336b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M40 52V40a20 20 0 0 1 40 0v12"/><rect x="28" y="52" width="64" height="50" rx="10" fill="#dbe6fd"/><circle cx="60" cy="72" r="6" fill="#08336b"/><path d="M60 78v10"/><circle cx="92" cy="30" r="12" fill="#F5D650"/><path d="M92 24v6l4 3" strokeWidth="3"/></svg>
  ),
  orders: (size) => (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" stroke="#08336b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M32 18h44l16 16v68H32z" fill="#dbe6fd"/><path d="M76 18v16h16" fill="#fff"/><path d="M44 50h32M44 62h32M44 74h18"/><path d="M32 102l8-6 8 6 8-6 8 6 8-6 8 6 8-6 4 3" fill="none"/><circle cx="84" cy="82" r="13" fill="#F5D650"/><path d="M84 76v12M78 82h12" strokeWidth="3"/></svg>
  ),
  notFound: (size) => (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" stroke="#08336b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><rect x="16" y="26" width="88" height="62" rx="10" fill="#dbe6fd"/><path d="M48 100h24M60 88v12"/><path d="M24 58h16l6-12 8 24 6-12h6" stroke="#0571CB" strokeWidth="4"/><path d="M72 58h24" strokeDasharray="4 6"/><circle cx="96" cy="26" r="11" fill="#F5D650"/><path d="M96 20v7" strokeWidth="3"/><circle cx="96" cy="32" r="1.4" fill="#08336b"/></svg>
  ),
}

interface Props {
  sticker: StickerName
  title: string
  text?: string
  /** Bouton ou lien d'action facultatif. */
  action?: ReactNode
  compact?: boolean
}

/** État vide illustré : sticker rond, titre et phrase d'aide. */
export default function EmptyState({ sticker, title, text, action, compact }: Props) {
  return (
    <section className={'empty-state' + (compact ? ' empty-state--compact' : '')} role="status">
      <div className="empty-state__sticker">{STICKERS[sticker](compact ? 84 : 112)}</div>
      <h2 className="empty-state__title">{title}</h2>
      {text && <p className="empty-state__text">{text}</p>}
      {action && <div className="empty-state__action">{action}</div>}
    </section>
  )
}
