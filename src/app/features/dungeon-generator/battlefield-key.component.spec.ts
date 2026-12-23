import { ComponentFixture, TestBed } from '@angular/core/testing';
import { planBattlefield } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import {
  BATTLEFIELD_COMPOSITIONS,
  type BattlefieldCompositionId,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { battlefieldNumbers } from '@axe/domain/tabletop/battlefield/battlefield-summary';
import { BattlefieldKeyComponent } from '@axe/features/dungeon-generator/battlefield-key.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('BattlefieldKeyComponent', () => {
  let fixture: ComponentFixture<BattlefieldKeyComponent>;

  const planOf = (id: BattlefieldCompositionId) =>
    planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS[id], size: 40, seed: 5 });
  const show = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };
  const textOf = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.replace(/\s+/g, '');
  const rows = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('li')];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [BattlefieldKeyComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(BattlefieldKeyComponent);
  });

  it('counts the houses, the bridges and the cells of each side, and the piers where there are any', () => {
    const river = planOf('river');
    const { houses, bridges } = battlefieldNumbers(river);
    show({ plan: river });

    expect(textOf('[data-testid="battlefield-counts"]')).toContain(`建物${houses}橋${bridges}`);
    expect(textOf('[data-testid="battlefield-counts"]')).not.toContain('桟橋');
    expect(textOf('[data-testid="battlefield-zone-ally"]')).toBe('味方12マス');
    expect(textOf('[data-testid="battlefield-zone-enemy"]')).toBe('敵12マス');

    show({ plan: planOf('port') });

    expect(textOf('[data-testid="battlefield-counts"]')).toContain('桟橋');
  });

  it('counts no cells for the sides while they are not shown on the ground', () => {
    show({ plan: planOf('river'), showsZones: false });

    expect(textOf('[data-testid="battlefield-zone-ally"]')).toBeUndefined();
  });

  it('lists every ground there is, the most of it first, with its share and what it is to cross', () => {
    const plan = planOf('coast');
    const { shares } = battlefieldNumbers(plan);
    show({ plan });

    expect(rows().map((row) => row.dataset['ground'])).toEqual(shares.map(({ ground }) => ground));
    const percent = Math.round(shares.find(({ ground }) => ground === 'forest')!.share * 100);
    expect(textOf('[data-ground="forest"]')).toBe(`森${percent}%＋1`);
    expect(textOf('[data-ground="sea"]')).toMatch(/^海\d+%＋9$/);
    expect(textOf('[data-ground="house"]')).toMatch(/^建物\d+%通れない$/);
    expect(textOf('[data-ground="plain"]')).toMatch(/そのまま$/);
  });

  it('says nothing costs more where the costs are left off, and what is shut stays shut', () => {
    show({ plan: planOf('coast'), showsCosts: false });

    expect(textOf('[data-ground="forest"]')).toMatch(/そのまま$/);
    expect(textOf('[data-ground="house"]')).toMatch(/通れない$/);
  });

  it('shows a ground there is under half a percent of as there being some', () => {
    const plan = planOf('fort');
    const scarce = battlefieldNumbers(plan).shares.find(({ share }) => share < 0.005);
    show({ plan });

    expect(scarce).toBeDefined();
    expect(textOf(`[data-ground="${scarce!.ground}"]`)).toContain('<1%');
  });
});
