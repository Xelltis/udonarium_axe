import { expect, type Page, test } from '@playwright/test';

import { becomeGm, closePanels, waitAppReady } from './helpers';

/** A PDF of one line a page, written out by hand. */
function pdfOf(lines: readonly string[]): string {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${lines.length} /Kids [${lines.map((_, at) => `${4 + at * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  lines.forEach((line, at) => {
    const drawn = `BT /F1 24 Tf 40 300 Td (${line}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents ${5 + at * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
      `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`
    );
  });
  let written = '%PDF-1.7\n';
  const starts = objects.map((object, at) => {
    const start = written.length;
    written += `${at + 1} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const table = written.length;
  const rows = starts.map((start) => `${`${start}`.padStart(10, '0')} 00000 n \n`).join('');
  return (
    `${written}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows}` +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`
  );
}

/** Drops a PDF on the table, where a person would let go of it. */
async function dropPdf(page: Page, name: string, lines: readonly string[]): Promise<void> {
  await page.evaluate(
    ([written, called]) => {
      const carried = new DataTransfer();
      carried.items.add(new File([written], called, { type: 'application/pdf' }));
      const drop = { bubbles: true, cancelable: true, clientX: 640, clientY: 420, dataTransfer: carried };
      document.body.dispatchEvent(new DragEvent('drop', drop));
    },
    [pdfOf(lines), name] as const
  );
}

test.describe('a PDF read beside the table', () => {
  test('is turned through and searched, shows one page to everyone, and opens again where it was left', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGm(page);
    await closePanels(page);
    await dropPdf(page, 'Sluice.pdf', ['The old gate', 'Say the word MOON', 'The tunnel']);

    const reader = page.locator('document-reader');
    await expect(reader.getByTestId('document-words')).toContainText('The old gate', { timeout: 15000 });
    await page.keyboard.press('ArrowRight');
    await expect(reader.getByTestId('document-words')).toContainText('Say the word MOON');

    await reader.getByTestId('document-search').click();
    await reader.getByTestId('document-search-box').fill('tunnel');
    await reader.getByTestId('document-search-box').press('Enter');
    await reader.getByTestId('document-hit').click();
    await expect(reader.getByTestId('document-words')).toContainText('The tunnel');

    await reader.getByTestId('document-previous').click();
    await reader.getByTestId('document-show').click();
    const shown = page.locator('cut-in-window');
    await expect(shown.locator('img').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('ui-panel').filter({ has: shown })).toContainText('Sluice 2ページ');

    await reader.getByTestId('document-list').click();
    await expect(page.getByTestId('documents-entry')).toContainText('3ページ中2ページ');
    await page.getByTestId('documents-open').click();
    await expect(reader.getByTestId('document-words')).toContainText('Say the word MOON');
  });
});
