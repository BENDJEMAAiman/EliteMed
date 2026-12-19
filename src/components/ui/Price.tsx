import { formatPrice } from '../../lib/enrollments'

/** Montant en dinars, protégé de la traduction automatique du navigateur (qui changeait « DA » en « YES »). */
export default function Price({ value }: { value: number }) {
  return <span translate="no" className="notranslate">{formatPrice(value)}</span>
}
