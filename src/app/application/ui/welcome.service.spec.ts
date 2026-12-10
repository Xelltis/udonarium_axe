import { TestBed } from '@angular/core/testing';
import { WelcomeService } from '@axe/application/ui/welcome.service';

describe('WelcomeService', () => {
  it('welcomes from when it begins until it ends, and not before', () => {
    const welcome = TestBed.inject(WelcomeService);

    expect(welcome.welcoming()).toBe(false);
    welcome.begin();
    expect(welcome.welcoming()).toBe(true);
    welcome.end();
    expect(welcome.welcoming()).toBe(false);
  });
});
