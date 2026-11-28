import { TestBed } from '@angular/core/testing';
import { PlaceSpotlightService, SPOTLIGHT_MS } from '@axe/application/ui/place-spotlight.service';

describe('PlaceSpotlightService', () => {
  let service: PlaceSpotlightService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = TestBed.inject(PlaceSpotlightService);
  });

  afterEach(() => {
    service.clear();
    vi.useRealTimers();
  });

  it('lights nothing until a place is asked for', () => {
    expect(service.shown()).toBeNull();
  });

  it('lights the place asked for, and puts the light out after a while', () => {
    service.show({ surface: 'fab', item: 'jukebox', group: 'media' });
    expect(service.shown()).toEqual({ surface: 'fab', item: 'jukebox', group: 'media' });

    vi.advanceTimersByTime(SPOTLIGHT_MS - 1);
    expect(service.shown()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(service.shown()).toBeNull();
  });

  it('gives a place lit second the whole of its time', () => {
    service.show({ surface: 'fab', item: 'jukebox', group: null });
    vi.advanceTimersByTime(SPOTLIGHT_MS - 100);
    service.show({ surface: 'gmToolbar', item: 'darkness', group: null });

    vi.advanceTimersByTime(SPOTLIGHT_MS - 1);
    expect(service.shown()?.item).toBe('darkness');
    vi.advanceTimersByTime(1);
    expect(service.shown()).toBeNull();
  });

  it('puts the light out when told to, and the timer with it', () => {
    service.show({ surface: 'fab', item: 'jukebox', group: null });
    service.clear();
    expect(service.shown()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
