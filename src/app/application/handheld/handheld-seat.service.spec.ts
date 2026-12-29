import { TestBed } from '@angular/core/testing';
import { HandheldSeatService } from '@axe/application/handheld/handheld-seat.service';
import { clearIdentity, loadIdentity } from '@axe/core/storage/identity-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HandheldSeatService', () => {
  function open(hash: string): HandheldSeatService {
    TestBed.resetTestingModule();
    location.hash = hash;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    return TestBed.inject(HandheldSeatService);
  }
  const forget = () => {
    location.hash = '';
    clearIdentity();
    localStorage.removeItem(STORAGE_KEYS.handheldPass);
  };
  beforeEach(forget);
  afterEach(forget);

  it('is held in hand only where the address says so', () => {
    expect(open('').isActive()).toBe(false);
    expect(open('#join?r=a&n=b').isActive()).toBe(false);
    const torn = open('#hand?r=a');
    expect([torn.isActive(), torn.link, torn.actsFor]).toEqual([true, null, '']);
  });

  it('stands for the user whose second screen it is, and for nobody else on a seat of its own', () => {
    expect(open('#hand?r=a&n=b&f=user&c=code').actsFor).toBe('user');
    expect(open('#hand?r=a&n=b&f=user&c=code&s=あかり').actsFor).toBe('');
  });

  it('is known by the same word as long as it comes by the same code', () => {
    const { pass } = open('#hand?r=a&n=b&f=user&c=code');
    expect(pass).not.toBe('');
    expect(open('#hand?r=a&n=b&f=user&c=code').pass).toBe(pass);
    expect(open('#hand?r=a&n=b&f=user&c=other').pass).not.toBe(pass);
  });

  it('comes back as who it was once the page was closed', () => {
    open('#hand?r=a&n=b&f=user&c=code&s=あかり').rememberUser('akari');
    clearIdentity();
    open('#hand?r=a&n=b&f=user&c=code&s=あかり');
    expect(loadIdentity()?.userId).toBe('akari');
  });
});
