import { PDFDocument, StandardFonts, degrees, rgb } from 'npm:pdf-lib@1.17.1'

/** Overlay the account ID and date on every visible page, including pages with a crop box. */
export async function watermarkPdf(bytes: Uint8Array, viewer: string): Promise<Uint8Array> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false })
  if (document.getPageCount() === 0) throw new Error('PDF contains no pages')
  const font = await document.embedFont(StandardFonts.Helvetica)
  // Account ID + download date: a leaked copy can be traced to an account and a day.
  const mark = 'EliteMed / ' + viewer + ' / ' + new Date().toISOString().slice(0, 10)
  for (const page of document.getPages()) {
    const { x, y, width, height } = page.getCropBox()
    if (!(width > 0 && height > 0)) throw new Error('Invalid PDF page bounds')
    const size = Math.min(22, (width * 0.8) / font.widthOfTextAtSize(mark, 1), height * 0.065)
    const angle = Math.min(23, Math.atan2(height * 0.35, width * 0.8) * 180 / Math.PI)
    page.drawText(mark, {
      x: x + width * 0.1, y: y + height * 0.42, font, size,
      color: rgb(0.17, 0.25, 0.35), opacity: 0.34, rotate: degrees(angle),
    })
  }
  return await document.save()
}
