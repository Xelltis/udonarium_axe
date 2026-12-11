import { TestBed } from '@angular/core/testing';
import { DockingChoiceService } from '@axe/application/ui/docking-choice.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

describe('DockingChoiceService', () => {
  function make(): DockingChoiceService {
    return TestBed.inject(DockingChoiceService);
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem(STORAGE_KEYS.docking);
  });

  it('docks until this browser turns it off, and writes nothing down for that', () => {
    expect(make().chosen()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEYS.docking)).toBeNull();
  });

  it('keeps docking off once turned off, and takes the note away once it is turned on again', () => {
    make().set(false);
    TestBed.resetTestingModule();

    const service = make();
    expect(service.chosen()).toBe(false);
    expect(localStorage.getItem(STORAGE_KEYS.docking)).toBe('off');

    service.toggle();
    expect(service.chosen()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEYS.docking)).toBeNull();
  });

  it('docks where what is written down cannot be read as turned off', () => {
    localStorage.setItem(STORAGE_KEYS.docking, 'false');

    expect(make().chosen()).toBe(true);
  });
});
