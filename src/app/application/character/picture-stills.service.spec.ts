import { TestBed } from '@angular/core/testing';
import { PICTURE_STILL_MAKER, PictureStillsService } from '@axe/application/character/picture-stills.service';

describe('PictureStillsService', () => {
  let asked: { url: string; code: string }[];
  let answer: (copy: string | null) => void;
  let stills: PictureStillsService;

  beforeEach(() => {
    asked = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PICTURE_STILL_MAKER,
          useValue: (url: string, code: string) => {
            asked.push({ url, code });
            return new Promise<string | null>((resolve) => (answer = resolve));
          },
        },
      ],
    });
    stills = TestBed.inject(PictureStillsService);
  });

  it('gives the picture itself where the effects change nothing a still picture shows, and makes no copy', () => {
    expect(stills.urlOf('blob:hero', '')).toBe('blob:hero');
    expect(stills.urlOf('blob:hero', 'glow:yellow motion:tremble')).toBe('blob:hero');
    expect(stills.urlOf('blob:hero', 'aura:spin')).toBe('blob:hero');
    expect(stills.urlOf('', 'color:silhouette/black')).toBe('');
    expect(asked).toEqual([]);
  });

  it('gives nothing until the copy is made, so the picture is never shown without the effects, then the copy', async () => {
    expect(stills.urlOf('blob:hero', 'color:silhouette/black')).toBe('');

    answer('blob:hero-shadow');
    await Promise.resolve();

    expect(stills.urlOf('blob:hero', 'color:silhouette/black')).toBe('blob:hero-shadow');
  });

  it('makes each copy once for its picture and its effects, however they are written', async () => {
    stills.urlOf('blob:hero', ' color:silhouette/black ');
    stills.urlOf('blob:hero', 'color:silhouette/black');
    answer('blob:hero-shadow');
    await Promise.resolve();
    stills.urlOf('blob:hero', 'color:silhouette/black motion:hop');

    expect(asked).toEqual([{ url: 'blob:hero', code: 'color:silhouette/black' }]);
  });

  it('keeps giving nothing for a picture no copy could be made of', async () => {
    stills.urlOf('blob:broken', 'fade:ghost');
    answer(null);
    await Promise.resolve();

    expect(stills.urlOf('blob:broken', 'fade:ghost')).toBe('');
    expect(asked).toHaveLength(1);
  });
});
