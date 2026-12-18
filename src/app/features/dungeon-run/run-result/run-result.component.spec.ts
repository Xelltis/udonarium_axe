import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { RunResultComponent } from '@axe/features/dungeon-run/run-result/run-result.component';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('RunResultComponent', () => {
  let fixture: ComponentFixture<RunResultComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [RunResultComponent], providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    floor = littleFloor(['ab..G']);
    Object.assign(floor.run, { over: 'lost', floor: 3, seed: 991 });
    floor.run.pouch = JSON.stringify({ gold: 633, items: {}, worn: {} });
    floor.run.tally = JSON.stringify({ foes: 21, bosses: 2, floors: 2, ms: 78 * 60_000 });
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 0;
    fixture = TestBed.createComponent(RunResultComponent);
    await settled();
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

  const all = (id: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
  ];
  const said = (id: string) => all(id).map((one) => one.textContent?.replace(/\s+/g, ' ').trim());

  it('tells where it ended and what the party did, and who of them still stands', () => {
    expect(
      ['title', 'place', 'time', 'foes', 'bosses', 'floors', 'gold', 'seed'].map((one) => said(`run-result-${one}`)[0])
    ).toEqual(['全滅しました', '大聖堂 地下3階', '1時間18分', '21', '2', '2', '633', 'シード 991']);
    expect(said('run-result-hero')).toEqual(['a', 'b']);
    expect(all('run-result-hero').map((one) => one.querySelector('img')!.classList.contains('grayscale'))).toEqual([
      true,
      false,
    ]);
    expect(all('run-again')).toHaveLength(1);
  });

  it('tells of one they won as won, with the shortest of times as a minute', async () => {
    floor.run.over = 'won';
    floor.run.tally = '';
    await settled();
    expect([said('run-result-title')[0], said('run-result-time')[0]]).toEqual(['攻略しました！', '1分']);
  });

  it('is put away on this seat by its button and by Escape', async () => {
    all('run-result-shut')[0].click();
    await settled();
    expect(all('run-result')).toHaveLength(0);

    fixture = TestBed.createComponent(RunResultComponent);
    await settled();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settled();
    expect(all('run-result')).toHaveLength(0);
  });

  it('gives away no name that is kept from the reader', async () => {
    floor.piece('b').hideName = true;
    PeerCursor.myCursor.role = PeerRole.Player;
    await settled();
    expect(said('run-result-hero')).toEqual(['a', '？？？']);
  });
});
