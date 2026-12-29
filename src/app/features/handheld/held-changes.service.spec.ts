import { TestBed } from '@angular/core/testing';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { DataElement, DataElementAttribute, DataElementType } from '@axe/domain/data/data-element';
import { HeldChangesService } from '@axe/features/handheld/held-changes.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HeldChangesService', () => {
  const service = () => TestBed.inject(HeldChangesService);
  const resource = (now: number, most: number, more = {}) => {
    const element = DataElement.create('HP', most, {
      type: DataElementType.NUMBER_RESOURCE,
      currentValue: String(now),
      ...more,
    });
    element.initialize();
    return element;
  };

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.handheldChanges);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
  });
  afterEach(() => localStorage.removeItem(STORAGE_KEYS.handheldChanges));

  it('changes a number at once in touch, no lower than none and no higher than it goes', () => {
    const hp = resource(3, 10);
    service().change(hp, -1, true);
    expect(Number(hp.currentValue)).toBe(2);
    service().change(hp, -5, true);
    expect(Number(hp.currentValue)).toBe(0);
    service().change(hp, 50, true);
    expect(Number(hp.currentValue)).toBe(10);
    const strain = resource(95, 100, { [DataElementAttribute.OVER_RESOURCE]: 'true' });
    service().change(strain, 10, true);
    expect(Number(strain.currentValue)).toBe(105);
  });

  it('adds what was pressed out of touch once, to what the number has come to by then', () => {
    const hp = resource(10, 10);
    service().change(hp, -1, false);
    service().change(hp, -1, false);
    expect(Number(hp.currentValue)).toBe(10);
    expect(service().waitingOf(hp)).toBe(-2);
    hp.currentValue = 7;
    service().settle();
    service().settle();
    expect(Number(hp.currentValue)).toBe(5);
    expect(service().waitingOf(hp)).toBe(0);
  });

  it('still holds what waited once the page was opened anew, and lets go of a number that is gone', () => {
    const hp = resource(10, 10);
    service().change(hp, -3, false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    expect(service().waitingOf(hp)).toBe(-3);
    hp.destroy();
    expect(() => service().settle()).not.toThrow();
    expect(service().waiting()).toEqual([]);
  });
});
