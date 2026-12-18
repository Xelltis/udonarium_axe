import { TestBed } from '@angular/core/testing';
import { ViewModePreferenceService } from '@axe/application/ui/view-mode-preference.service';

describe('ViewModePreferenceService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [ViewModePreferenceService] });
  });

  afterEach(() => localStorage.clear());

  it('follows the table until somebody asks otherwise', () => {
    expect(TestBed.inject(ViewModePreferenceService).mode()).toBe('auto');
  });

  it('remembers the choice for the next window', () => {
    TestBed.inject(ViewModePreferenceService).choose('flat');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [ViewModePreferenceService] });

    expect(TestBed.inject(ViewModePreferenceService).mode()).toBe('flat');
  });

  it('reads a way of looking it does not know as the one it starts on', () => {
    localStorage.setItem('ui-view-mode', 'sideways');

    expect(TestBed.inject(ViewModePreferenceService).mode()).toBe('auto');
  });

  it('takes a way of looking suggested for as long as it is, writing nothing of it down', () => {
    const preference = TestBed.inject(ViewModePreferenceService);
    preference.suggest('isometric');
    expect(preference.mode()).toBe('isometric');
    expect(localStorage.getItem('ui-view-mode')).toBeNull();

    preference.suggest(null);
    expect(preference.mode()).toBe('auto');
  });

  it('keeps to the way somebody chose, whatever is suggested', () => {
    const preference = TestBed.inject(ViewModePreferenceService);
    preference.choose('auto');
    preference.suggest('isometric');
    expect(preference.mode()).toBe('auto');
  });
});
