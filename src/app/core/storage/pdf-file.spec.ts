import { isPdfFile } from '@axe/core/storage/pdf-file';
import { describe, expect, it } from 'vitest';

describe('isPdfFile', () => {
  it('knows a PDF by its type, or by its name where the type is not told', () => {
    expect(isPdfFile({ name: 'rules', type: 'application/pdf' })).toBe(true);
    expect(isPdfFile({ name: 'Rules.PDF', type: '' })).toBe(true);
  });

  it('takes no other file for one', () => {
    expect(isPdfFile({ name: 'pdf.png', type: 'image/png' })).toBe(false);
    expect(isPdfFile({ name: 'about-pdf', type: '' })).toBe(false);
  });
});
