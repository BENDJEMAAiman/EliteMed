import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '../../i18n/useT'
import './ActionDialog.css'

interface Props {
  open: boolean
  title: string
  /** Texte d'explication sous le titre (déjà traduit). */
  children?: ReactNode
  confirmLabel: string
  tone?: 'primary' | 'danger'
  /** Champ de motif : absent = simple confirmation. */
  reason?: { label: string; required: boolean; placeholder?: string; suggestions?: string[] }
  onConfirm: (reason: string) => void
  onClose: () => void
}

/** Boîte de dialogue intégrée au site (remplace window.prompt / window.confirm), traduite et lisible en arabe. */
export default function ActionDialog({ open, title, children, confirmLabel, tone = 'primary', reason, onConfirm, onClose }: Props) {
  const t = useT()
  const ref = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) { setText(''); dialog.showModal() }
    if (!open && dialog.open) dialog.close()
  }, [open])

  const missing = !!reason?.required && text.trim().length < 3
  return (
    <dialog ref={ref} className="adialog" onClose={onClose} onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <form method="dialog" className="adialog__box" onSubmit={(e) => {
        e.preventDefault()
        if (missing) return
        onConfirm(text.trim())
      }}>
        <h2 className="adialog__title">{title}</h2>
        {children && <div className="adialog__body">{children}</div>}
        {reason && <>
          <label className="adialog__label" htmlFor="adialog-reason">
            {reason.label}{!reason.required && <span> ({t('facultatif')})</span>}
          </label>
          {reason.suggestions && reason.suggestions.length > 0 && (
            <div className="adialog__chips">
              {reason.suggestions.map((s) => (
                <button key={s} type="button" className={'adialog__chip' + (text === s ? ' is-on' : '')} onClick={() => setText(s)}>{s}</button>
              ))}
            </div>
          )}
          <textarea id="adialog-reason" rows={3} maxLength={500} value={text} placeholder={reason.placeholder}
            onChange={(e) => setText(e.target.value)} autoFocus />
        </>}
        <div className="adialog__actions">
          <button type="button" className="abtn abtn--outline" onClick={onClose}>{t('Annuler')}</button>
          <button type="submit" className={'abtn ' + (tone === 'danger' ? 'abtn--danger-solid' : 'abtn--solid')} disabled={missing}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
