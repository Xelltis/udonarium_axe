import { TestBed } from '@angular/core/testing';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';

describe('PieceOverlayPreferenceService', () => {
  const STORAGE_KEY = 'ui-piece-overlay';

  function service(): PieceOverlayPreferenceService {
    TestBed.resetTestingModule();
    return TestBed.inject(PieceOverlayPreferenceService);
  }

  beforeEach(() => localStorage.removeItem(STORAGE_KEY));
  afterEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    vi.restoreAllMocks();
  });

  it('starts with the resource bars and the buffs shown', () => {
    const overlay = service();

    expect(overlay.resourceBars()).toBe(true);
    expect(overlay.buffs()).toBe(true);
  });

  it('hides one without the other, and shows it again', () => {
    const overlay = service();

    overlay.toggleResourceBars();
    expect(overlay.resourceBars()).toBe(false);
    expect(overlay.buffs()).toBe(true);

    overlay.toggleBuffs();
    overlay.toggleResourceBars();
    expect(overlay.resourceBars()).toBe(true);
    expect(overlay.buffs()).toBe(false);
  });

  it('keeps the choice for the next session', () => {
    service().toggleBuffs();

    expect(service().buffs()).toBe(false);
    expect(service().resourceBars()).toBe(true);
  });

  it('hides what the characters say apart from the rest, and keeps that for the next session too', () => {
    service().toggleSpeech();

    const overlay = service();
    expect(overlay.speech()).toBe(false);
    expect(overlay.resourceBars()).toBe(true);
    expect(overlay.buffs()).toBe(true);
  });

  it('shows what the characters say where a choice was kept before it could be hidden', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ resourceBars: false, buffs: true }));

    expect(service().speech()).toBe(true);
  });

  it('hides the names apart from the rest, and keeps that for the next session too', () => {
    service().toggleNames();

    const overlay = service();
    expect(overlay.names()).toBe(false);
    expect(overlay.resourceBars()).toBe(true);
    expect(overlay.buffs()).toBe(true);
    expect(overlay.speech()).toBe(true);
  });

  it('shows the names where a choice was kept before they could be hidden', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ resourceBars: false, buffs: true, speech: false }));

    expect(service().names()).toBe(true);
  });

  it.each([
    ['nothing JSON can read', 'hidden'],
    ['something that is not an object', '7'],
    ['switches that are not false', JSON.stringify({ resourceBars: 'false', buffs: 0 })],
  ])('shows both when it finds %s', (_what, stored) => {
    localStorage.setItem(STORAGE_KEY, stored);
    const overlay = service();

    expect(overlay.resourceBars()).toBe(true);
    expect(overlay.buffs()).toBe(true);
  });

  it('shows the row of things to do on a piece’s detail until it is hidden, and to a seat saved before there was one', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ names: true, resourceBars: false, buffs: true, speech: true }));
    const overlay = service();
    expect(overlay.actions()).toBe(true);

    overlay.toggleActions();

    expect(overlay.actions()).toBe(false);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toMatchObject({ actions: false, resourceBars: false });
  });

  it('shows the marks over what carries a switch until they are hidden, and to a seat saved before there were any', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ names: false, resourceBars: true, buffs: true, speech: true }));
    const overlay = service();
    expect(overlay.switchMarks()).toBe(true);

    overlay.toggleSwitchMarks();

    expect(overlay.switchMarks()).toBe(false);
    expect(overlay.names()).toBe(false);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toMatchObject({ switchMarks: false, names: false });
    expect(service().switchMarks()).toBe(false);
  });

  it('draws what is out of sight faint until it is hidden, and for a seat saved before it was drawn, keeping it hidden after a reload', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ names: true, switchMarks: false }));
    const overlay = service();
    expect(overlay.faintConcealed()).toBe(true);

    overlay.toggleFaintConcealed();

    expect(overlay.faintConcealed()).toBe(false);
    expect(overlay.switchMarks()).toBe(false);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toMatchObject({ faintConcealed: false, switchMarks: false });
    expect(service().faintConcealed()).toBe(false);
  });

  it('still switches for this session in a browser that will not keep it', () => {
    const overlay = service();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });

    expect(() => overlay.toggleResourceBars()).not.toThrow();
    expect(overlay.resourceBars()).toBe(false);
  });
});
