import { TestBed } from '@angular/core/testing';
import { TurnFocusPreferenceService } from '@axe/application/ui/turn-focus-preference.service';
import { afterEach, describe, expect, it } from 'vitest';

describe('TurnFocusPreferenceService', () => {
  afterEach(() => {
    localStorage.removeItem('ui-turn-focus');
    localStorage.removeItem('ui-view-gather');
  });

  function service(): TurnFocusPreferenceService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    return TestBed.inject(TurnFocusPreferenceService);
  }

  it('glides to every turn until the reader says otherwise', () => {
    expect(service().setting()).toBe('all');
  });

  it('moves on through one’s own turns alone and none, and back, remembering the choice', () => {
    const first = service();
    first.cycle();
    expect(first.setting()).toBe('own');
    expect(service().setting()).toBe('own');

    const second = service();
    second.cycle();
    expect(second.setting()).toBe('none');
    second.cycle();
    expect(second.setting()).toBe('all');
  });

  it('reads a setting it has never heard of as every turn', () => {
    localStorage.setItem('ui-turn-focus', 'sometimes');
    expect(service().setting()).toBe('all');
  });

  describe('going where the game master calls every view', () => {
    it('goes until the reader says otherwise, and reads a value it has never heard of as going', () => {
      expect(service().followsGathering()).toBe(true);
      localStorage.setItem('ui-view-gather', 'sometimes');
      expect(service().followsGathering()).toBe(true);
    });

    it('remembers being turned off and on again in this browser, apart from the turns', () => {
      service().setFollowsGathering(false);
      const again = service();
      expect(again.followsGathering()).toBe(false);
      expect(again.setting()).toBe('all');

      again.setFollowsGathering(true);
      expect(service().followsGathering()).toBe(true);
    });
  });
});
