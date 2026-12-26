import { InjectionToken } from '@angular/core';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import type { PdfBook, PdfRefusal } from '@axe/infrastructure/pdf/pdf-book';

/** Opens a PDF file, with a password where it asks for one, or answers why it could not be. */
export type PdfOpener = (file: Blob, password?: string) => Promise<PdfBook | PdfRefusal | 'unfetched'>;

/** Opens a PDF with the library that reads them, which is large and so fetched only once one is opened. */
async function openWithLibrary(file: Blob, password?: string): Promise<PdfBook | PdfRefusal | 'unfetched'> {
  const library = await trackLazyLoad(import('@axe/infrastructure/pdf/pdf-book')).catch(() => null);
  return library ? library.openPdf(file, password) : 'unfetched';
}

/** How a PDF is opened, which a spec gives a stand-in for. */
export const PDF_OPENER = new InjectionToken<PdfOpener>('PDF_OPENER', {
  providedIn: 'root',
  factory: () => openWithLibrary,
});
