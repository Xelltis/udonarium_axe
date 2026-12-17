import { TestBed } from '@angular/core/testing';
import { FightCallService } from '@axe/application/adventure/fight-call.service';
import { FightCallComponent } from '@axe/features/dungeon-run/fight-call/fight-call.component';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('FightCallComponent', () => {
  it('says that a fight begins, and lets every press through to the table', () => {
    TestBed.configureTestingModule({ imports: [FightCallComponent], providers: [...provideTranslocoTesting()] });
    const fixture = TestBed.createComponent(FightCallComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="status"]')?.textContent?.trim()).toBe('戦闘開始');
    expect(host.classList.contains('pointer-events-none')).toBe(true);

    TestBed.inject(FightCallService).call({ ambush: true });
    fixture.detectChanges();
    expect(host.querySelector('[role="status"]')?.textContent?.trim()).toBe('不意打ち');
  });
});
