import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WordSizeService } from '@axe/application/ui/word-size.service';

describe('PaletteLookService', () => {
  const read = (look: PaletteLookService) => [look.dense(), look.wraps(), look.sendMark(), look.wrapsTabs()];

  it('keeps how a palette is drawn for the next time, long lines apart for each way of listing them', () => {
    const look = TestBed.inject(PaletteLookService);
    expect(read(look)).toEqual([false, true, true, true]);

    look.setLayout('dense');
    expect(read(look)).toEqual([true, false, true, true]);
    look.setWraps(true);
    look.setLayout('named');
    look.setWraps(false);
    look.setSendMark(false);
    look.setWrapsTabs(false);
    expect(read(look)).toEqual([false, false, false, false]);

    TestBed.resetTestingModule();
    const later = TestBed.inject(PaletteLookService);
    expect(read(later)).toEqual([false, false, false, false]);
    later.setLayout('dense');
    expect(later.wraps()).toBe(true);
  });

  it('has tabs go on to the next row but on a phone, until the reader says which', () => {
    const isCompact = signal(true);
    TestBed.configureTestingModule({ providers: [{ provide: ViewportService, useValue: { isCompact } }] });
    const look = TestBed.inject(PaletteLookService);
    expect(look.wrapsTabs()).toBe(false);
    isCompact.set(false);
    expect(look.wrapsTabs()).toBe(true);

    look.setWrapsTabs(true);
    isCompact.set(true);
    expect(look.wrapsTabs()).toBe(true);
  });

  it('has the words of a palette go by those of the screen until the reader sets a size of their own', () => {
    const scale = signal(1.3);
    TestBed.configureTestingModule({ providers: [{ provide: WordSizeService, useValue: { scale } }] });
    const look = TestBed.inject(PaletteLookService);
    const words = () => [look.fontSize(), look.ownWords(), look.scale(), look.rowShare()];
    expect(words()).toEqual([null, null, 1.3, null]);

    look.setFontSize(26);
    expect(words()).toEqual([24, 24 / 13, 24 / 13, null]);
    look.setFontSize(10);
    scale.set(0.9);
    expect(words()).toEqual([10, 10 / 13, 10 / 13, 10 / 13]);

    look.setFontSize(null);
    expect(words()).toEqual([null, null, 0.9, null]);
  });

  it('keeps how wide the names and the tabs are drawn, each apart', () => {
    const look = TestBed.inject(PaletteLookService);
    expect([look.pieceWidth(), look.tabWidth()]).toEqual(['auto', 'auto']);
    look.setPieceWidth('large');
    look.setTabWidth('small');

    TestBed.resetTestingModule();
    const later = TestBed.inject(PaletteLookService);
    expect([later.pieceWidth(), later.tabWidth()]).toEqual(['large', 'small']);
  });
});
