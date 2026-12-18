import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { OwnHeroesComponent } from '@axe/features/dungeon-run/own-heroes/own-heroes.component';
import { ADVENTURE_PROVIDERS, guestOf } from '@axe/testing/adventure-room';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OwnHeroesComponent],
  template: `<own-heroes [own]="own()" [disabled]="disabled()" (changed)="sent.push($event)" />`,
})
class HostComponent {
  readonly own = signal<readonly string[]>([]);
  readonly disabled = signal(false);
  readonly sent: { identifier: string; comes: boolean }[] = [];
}

describe('OwnHeroesComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    store = TestBed.inject(ObjectStore);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const all = (testId: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(`[data-testid="${testId}"]`),
  ];
  const said = (testId: string) => all(testId).map((one) => one.textContent?.replace(/\s+/g, ' ').trim());

  async function press(testId: string, at = 0): Promise<void> {
    all(testId)[at].click();
    await settled();
  }

  async function bring(...pieces: GameCharacter[]): Promise<void> {
    host.own.set(pieces.map(({ identifier }) => identifier));
    await settled();
  }

  it('offers those who might come, and folds the list away as one is chosen', async () => {
    const [hero, mine] = [guestOf('勇者'), guestOf('わたし')];
    mine.owner = 'me';
    await settled();
    expect(all('own-offered')).toHaveLength(0);
    await press('own-bring');
    expect(all('own-bring')[0].getAttribute('aria-expanded')).toBe('true');
    expect(said('own-offer-name')).toEqual(['わたし', '勇者']);
    expect(all('own-offer').map((one) => one.textContent!.includes('自分のコマ'))).toEqual([true, false]);

    await press('own-offer', 1);
    expect(host.sent).toEqual([{ identifier: hero.identifier, comes: true }]);
    expect(all('own-offered')).toHaveLength(0);

    await bring(hero);
    await press('own-bring');
    expect(said('own-offer-name')).toEqual(['わたし']);
  });

  it('says so where there is nobody to bring', async () => {
    await settled();
    await press('own-bring');
    expect(said('own-nobody')[0]).toContain('連れて行けるキャラクターがいません');
    expect(all('own-find')).toHaveLength(0);
  });

  it('has one found by name where there are many, and all of them again the next time', async () => {
    const many = Array.from({ length: 9 }, (_, at) => guestOf(`剣士${at + 1}`));
    await settled();
    await press('own-bring');
    const seek = async (name: string) => {
      const find = all('own-find')[0] as unknown as HTMLInputElement;
      find.value = name;
      find.dispatchEvent(new Event('input'));
      await settled();
    };
    await seek(' 剣士7 ');
    expect(said('own-offer-name')).toEqual(['剣士7']);
    await seek('魔法使い');
    expect(said('own-nobody')[0]).toContain('その名前のキャラクターはいません');
    await seek('剣士7');
    await press('own-offer');
    await press('own-bring');
    expect(all('own-offer')).toHaveLength(9);

    await seek('剣士7');
    many[0].destroy();
    await settled();
    expect([all('own-find').length, all('own-offer').length]).toEqual([0, 8]);
  });

  it('tells what those who come are played by as their sheets change, and leaves one behind', async () => {
    const hero = guestOf('勇者');
    await bring(hero);
    expect(said('own-hero-line')).toEqual(['レベル1・HP 17/20・AC 16・イニシアチブ +4・移動 6マス']);
    expect(said('own-hero-arms')).toEqual(['長剣（+5、1d8+3 斬撃）']);
    expect(all('own-note')).toHaveLength(1);

    hero.detailDataElement!.getFirstElementByName('AC')!.value = 18;
    hero.chatPalette!.setPalette('こんにちは');
    await settled();
    expect(said('own-hero-line')[0]).toContain('AC 18');
    expect(said('own-hero-arms')).toEqual(['攻撃がないので、素手で戦います。']);

    await press('own-hero-leave');
    expect(host.sent).toEqual([{ identifier: hero.identifier, comes: false }]);
  });

  it('says of one with no hit points why they cannot go', async () => {
    const hero = guestOf('勇者');
    hero.detailDataElement!.getFirstElementByName('HP')!.destroy();
    await bring(hero);
    expect(all('own-hero-line')).toHaveLength(0);
    expect(said('own-hero-no-hp')[0]).toContain('HPの欄が見つからない');
  });

  it('opens what one of them is played by, one at a time', async () => {
    await bring(guestOf('勇者'), guestOf('賢者'));
    const open = () => all('own-hero').map((one) => one.querySelector('own-hero-form') !== null);
    expect(open()).toEqual([false, false]);
    await press('own-hero-numbers', 0);
    expect(open()).toEqual([true, false]);
    await press('own-hero-numbers', 1);
    expect(open()).toEqual([false, true]);
    await press('own-hero-numbers', 1);
    expect(open()).toEqual([false, false]);
  });

  it('brings no more than may go, and nobody while it is shut', async () => {
    await bring(...['一', '二', '三', '四', '五', '六'].map((name) => guestOf(name)));
    expect(all('own-bring')[0].disabled).toBe(true);
    await bring();
    expect(all('own-bring')[0].disabled).toBe(false);
    host.disabled.set(true);
    await settled();
    expect(all('own-bring')[0].disabled).toBe(true);
  });
});
