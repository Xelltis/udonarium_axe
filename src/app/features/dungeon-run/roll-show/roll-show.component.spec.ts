import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import {
  type RollFace,
  type RollOnShow,
  type RollShow,
  RollShowService,
} from '@axe/application/adventure/roll-show.service';
import { DiceRenderService } from '@axe/application/dice/dice-render.service';
import { DiceThrowService } from '@axe/application/dice/dice-throw.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import type { ShownRoll } from '@axe/core/event/rolls-shown';
import { closeTrayFor } from '@axe/domain/dice/dice-3d/tray-size';
import { RollShowComponent } from '@axe/features/dungeon-run/roll-show/roll-show.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

describe('RollShowComponent', () => {
  let fixture: ComponentFixture<RollShowComponent>;
  const show = signal<RollShow | null>(null);
  const settled = signal(false);
  const laidOut = signal<object | null>(null);
  const isBusy = signal(false);
  const isActive = signal(false);

  beforeEach(() => {
    for (const one of [show, laidOut]) one.set(null);
    for (const one of [settled, isBusy, isActive]) one.set(false);
    TestBed.configureTestingModule({
      imports: [RollShowComponent],
      providers: [
        ...TEST_PROVIDERS,
        ...provideTranslocoTesting(),
        { provide: RollShowService, useValue: { show, settled } },
        { provide: HandTurnService, useValue: { laidOut, isBusy } },
        { provide: MobileLayoutService, useValue: { isActive } },
        { provide: DiceThrowService, useValue: { throws: signal(new Map()) } },
        { provide: DiceRenderService, useValue: { register: () => ({ resize: vi.fn(), release: vi.fn() }) } },
      ],
    });
    fixture = TestBed.createComponent(RollShowComponent);
  });

  afterEach(() => fixture.destroy());

  const HERO: RollFace = { image: '', initial: '戦', name: '戦士', isFoe: false };
  const FOE: RollFace = { image: '', initial: '屍', name: '屍鬼', isFoe: true };
  let count = 0;
  function rollOf(over: Partial<ShownRoll> = {}, who = HERO, at: RollFace | null = FOE): RollOnShow {
    const dice = over.dice ?? [{ sides: 20, face: 14 }];
    const told: ShownRoll = { who: 'a', at: 'b', isFoe: who.isFoe, dice, plus: 5, total: 19, of: '', ...over };
    return { key: `throw ${count++}`, tray: closeTrayFor(dice.length), told, who, at };
  }

  function seen(rolls: readonly RollOnShow[], over: Partial<RollShow> = {}): void {
    show.set({ what: '長剣', rolls, from: null, ...over });
    fixture.detectChanges();
  }
  function rest(): void {
    settled.set(true);
    fixture.detectChanges();
  }

  const found = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const wordsOf = (one: Element) => one.textContent!.replace(/\s+/g, ' ').trim();
  const said = (id: string) => (found(id) ? wordsOf(found(id)!) : undefined);
  const facesIn = (id: string) => [...found(id)!.querySelectorAll('roll-face')].map(wordsOf);
  const each = () => [...fixture.nativeElement.querySelectorAll('[data-testid="roll-show-each"]')] as HTMLElement[];

  it('shows who rolls and whom it is at on either side of the dice, and what they came to once they rest', () => {
    fixture.detectChanges();
    expect(found('roll-show')).toBeNull();
    seen([rollOf({ against: 15, isArmour: true, end: 'hit' })]);
    expect([said('roll-show-what'), facesIn('roll-show-one')]).toEqual(['長剣', ['戦', '屍']]);
    expect(found('roll-show-came')!.classList).toContain('opacity-0');
    expect(said('roll-show-came')).not.toContain('命中');

    rest();
    expect(found('roll-show-came')!.classList).not.toContain('opacity-0');
    expect(said('roll-show-came')).toBe('14 + 5 = 19 対 AC15 命中');
  });

  it('tells so much harm, going on from the blow that did it', () => {
    const harm = rollOf({
      dice: [{ sides: 8, face: 6 }],
      plus: 3,
      total: 9,
      end: 'harm',
      of: encodeI18nMessage('common.button.cancel'),
    });
    seen([harm], { what: '長剣のダメージ', from: rollOf({ against: 15, isArmour: true, end: 'crit' }) });
    rest();
    expect(said('roll-show-from')).toBe('クリティカル！19 対 AC15');
    expect(said('roll-show-came')).toBe('6 + 3 = 9 9 キャンセル');
  });

  it('has everybody who rolls at once beside their die, what they all have to come to told but once', () => {
    const roll = (total: number, dc: number) =>
      rollOf({ total, against: dc, end: total < dc ? 'failed' : 'made' }, FOE, null);
    seen([roll(9, 13), roll(16, 13)], { what: '敏捷力セーヴ' });
    rest();
    expect(found('roll-show-one')).toBeNull();
    expect(said('roll-show-what')).toBe('敏捷力セーヴ 対 難易度13');
    expect(each().map(wordsOf)).toEqual(['屍 9 失敗', '屍 16 成功']);
    seen([roll(9, 13), roll(16, 15)], { what: '敏捷力セーヴ' });
    expect(said('roll-show-what')).toBe('敏捷力セーヴ');
  });

  it('stands them in rows of about as many, fewer of them abreast on a small screen', () => {
    const wide = () => parseFloat(found('roll-show-many')!.style.maxWidth);
    const of = () => parseFloat(each()[0].style.minWidth);
    const eight = Array.from({ length: 8 }, () => rollOf());
    seen(eight);
    expect(wide() / of()).toBe(4);
    seen(eight.slice(0, 6));
    expect(wide() / of()).toBe(6);
    isActive.set(true);
    fixture.detectChanges();
    expect(wide() / of()).toBe(3);
  });

  it('stands where the band of a turn this seat plays does, for as long as that makes way for it', () => {
    laidOut.set({});
    isBusy.set(true);
    seen([rollOf()]);
    expect(found('roll-show')!.className).toContain('table-bottom-28');
    isBusy.set(false);
    fixture.detectChanges();
    expect(found('roll-show')).toBeNull();
    laidOut.set(null);
    fixture.detectChanges();
    expect(found('roll-show')!.className).toContain('table-over-band-30');
  });

  it('takes no press from the table, and says nothing over what the chat tells', () => {
    seen([rollOf()]);
    expect(found('roll-show')!.className).toContain('pointer-events-none');
    expect(found('roll-show')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('is told in the language of the moment', async () => {
    seen([rollOf({ against: 15, isArmour: true, end: 'miss' })]);
    rest();
    expect(said('roll-show-came')).toContain('外れ');
    const transloco = TestBed.inject(TranslocoService);
    await firstValueFrom(transloco.load('en'));
    transloco.setActiveLang('en');
    fixture.detectChanges();
    expect(said('roll-show-came')).toContain('Miss');
  });
});
