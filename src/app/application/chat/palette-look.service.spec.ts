import { TestBed } from '@angular/core/testing';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';

describe('PaletteLookService', () => {
  const read = (look: PaletteLookService) => [look.dense(), look.wraps(), look.sendMark()];

  it('keeps how a palette is drawn for the next time, long lines apart for each way of listing them', () => {
    const look = TestBed.inject(PaletteLookService);
    expect(read(look)).toEqual([false, true, true]);

    look.setLayout('dense');
    expect(read(look)).toEqual([true, false, true]);
    look.setWraps(true);
    look.setLayout('named');
    look.setWraps(false);
    look.setSendMark(false);
    expect(read(look)).toEqual([false, false, false]);

    TestBed.resetTestingModule();
    const later = TestBed.inject(PaletteLookService);
    expect(read(later)).toEqual([false, false, false]);
    later.setLayout('dense');
    expect(later.wraps()).toBe(true);
  });
});
