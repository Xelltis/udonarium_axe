import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { ViewportService } from '@axe/application/ui/viewport.service';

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
});
