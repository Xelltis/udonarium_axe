import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { FightCallService, type FightSides } from '@axe/application/adventure/fight-call.service';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';
import { FightCallComponent } from '@axe/features/dungeon-run/fight-call/fight-call.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { TranslocoService } from '@jsverse/transloco';

describe('FightCallComponent', () => {
  let fixture: ComponentFixture<FightCallComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FightCallComponent],
      providers: [...TEST_PROVIDERS, ...provideTranslocoTesting()],
    });
    fixture = TestBed.createComponent(FightCallComponent);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  const status = () => host.querySelector('[role="status"]')?.textContent?.trim();
  const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const pictures = (id: string) => [...at(id).querySelectorAll('img')].map((img) => img.getAttribute('src'));

  function told(sides: Partial<FightSides>): void {
    TestBed.inject(FightCallService).call({ sides: { heroes: [], foes: [], ...sides } });
    fixture.detectChanges();
  }

  it('says that a fight begins, and lets every press through to the table', () => {
    expect(status()).toBe('戦闘開始');
    expect(host.classList.contains('pointer-events-none')).toBe(true);

    TestBed.inject(FightCallService).call({ ambush: true });
    fixture.detectChanges();
    expect(status()).toBe('不意打ち');
  });

  it('lies over the table for as long as it is there', () => {
    const cover = TestBed.inject(TableCoverService);
    expect(cover.covered()).toBe(true);
    fixture.destroy();
    expect(cover.covered()).toBe(false);
  });

  it('says it once to a reader who listens, not letter by letter', () => {
    const letters = [...host.querySelectorAll('[fightMotion="letter"]')];
    expect(letters).toHaveLength(4);
    expect(letters.every((letter) => letter.closest('[aria-hidden="true"]') !== null)).toBe(true);
  });

  it('says it in the language the screen is in', () => {
    TestBed.inject(TranslocoService).setActiveLang('en');
    fixture.detectChanges();
    expect(status()).toBe('Battle!');
  });

  it('shows who meets whom, and names every kind of the foes with how many there are', () => {
    told({
      heroes: ['ann.webp', '', 'cid.webp'],
      foes: [
        { picture: 'chimera.webp', name: 'キマイラ', count: 1 },
        { picture: 'kobold.webp', name: 'コボルド', count: 2 },
        { picture: '', name: '？？？', count: 1 },
      ],
    });
    expect(pictures('fight-call-heroes')).toEqual(['ann.webp', 'cid.webp']);
    expect(pictures('fight-call-foes')).toEqual(['chimera.webp', 'kobold.webp', 'kobold.webp']);
    const names = [...at('fight-call-names').querySelectorAll('span')].map((span) => span.textContent?.trim());
    expect(names).toEqual(['キマイラ', 'コボルド ×2', '？？？']);
  });
});
