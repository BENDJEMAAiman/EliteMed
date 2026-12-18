import type { ItemKind, MediaType } from '../lib/admin'

/** Libellés (français, traduits à l'affichage) des types de supports et de formats. */
export const KIND_LABELS: Record<ItemKind, string> = {
  course: 'Cours', td: 'TD', tp: 'TP', exam: 'Examen', summary: 'Résumé', qcm: 'QCM', other: 'Autre',
}
export const MEDIA_LABELS: Record<MediaType, string> = {
  pdf: 'PDF', video: 'Vidéo', audio: 'Audio', image: 'Image', document: 'Document', other: 'Autre',
}
