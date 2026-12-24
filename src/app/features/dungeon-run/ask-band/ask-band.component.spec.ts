import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ANSWER_HEARD_MS } from '@axe/application/adventure/fight-ask.service';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ASK_SORTS, type AskAbout, type Asked } from '@axe/domain/rules5e/asking';
import { AskBandComponent } from '@axe/features/dungeon-run/ask-band/ask-band.component';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor } from '@axe/testing/adventure-room';

describe('AskBandComponent', () => {
  let fixture: ComponentFixture<AskBandComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;
  let ordered: HandOrderEvent[];
  let unsub: () => void;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [AskBandComponent], providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    PeerCursor.myCursor.userId = 'me';
    ordered = [];
    unsub = handOrder$.subscribe(({ from: _from, ...order }) => ordered.push(order));
    floor = await floorInFight(['aG....']);
    fixture = TestBed.createComponent(AskBandComponent);
    document.body.appendChild(fixture.nativeElement);
    await settled();
  });

  afterEach(() => {
    unsub();
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const found = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const all = (id: string) => [...fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`)] as HTMLElement[];
  const words = (one: HTMLElement | null) => one?.textContent?.replace(/\s+/g, ' ').trim();
  const mark = (letter: string) => floor.piece(letter).sceneKey;

  /** Has somebody asked about something in the fight going on. */
  function ask(about: Partial<AskAbout> = {}, options: Asked['options'] = [HEROIC], who = 'a'): Promise<void> {
    const asked: Asked = {
      key: 'the ask',
      who: mark(who),
      about: {
        is: 'attack',
        who: mark('a'),
        at: mark('G'),
        name: 'Longsword',
        faces: [4, 9],
        total: 14,
        dc: 15,
        made: false,
        ...about,
      },
      options,
    };
    floor.run.asks = JSON.stringify({
      asked,
      doing: { is: 'step', who: mark('a') },
      nth: readRunFight(floor.run.fight)!.nth,
      tape: [],
      answers: [],
    });
    return settled();
  }
  const HEROIC = { id: 'Heroic Inspiration', name: 'Heroic Inspiration', left: 1 };

  it('says what somebody is asked about, and answers with what is pressed', async () => {
    expect(found('ask-band')).toBeNull();
    await ask();
    expect(words(found('ask-band-who'))).toBe('aの判断');
    expect(words(found('ask-band-what'))).toBe('aの長剣 → G');
    expect(words(found('ask-band-rolled'))).toBe('合計14（出目4/9） 対 AC15');
    expect(words(found('ask-band-end'))).toBe('外れ');
    expect(all('ask-band-option').map(words)).toEqual(['英雄的ひらめき残り1']);

    all('ask-band-option')[0].click();
    const { nth } = readRunFight(floor.run.fight)!;
    const order = { run: floor.run.identifier, who: mark('a'), nth, key: 'answer' };
    expect(ordered).toEqual([{ ...order, answer: { key: 'the ask', pick: 'Heroic Inspiration' } }]);
  });

  it('hears one answer until it is plain nobody heard it, and lets it be as well', async () => {
    await ask();
    vi.useFakeTimers();
    found('ask-band-pass')!.click();
    fixture.detectChanges();
    expect(all('ask-band-option')[0]).toHaveProperty('disabled', true);
    found('ask-band-pass')!.click();
    expect(ordered.map(({ answer }) => answer)).toEqual([{ key: 'the ask', pick: '-' }]);
    vi.advanceTimersByTime(ANSWER_HEARD_MS);
    fixture.detectChanges();
    expect(all('ask-band-option')[0]).toHaveProperty('disabled', false);
  });

  it('tells what is offered with its dice, its slot and the reaction it takes', async () => {
    await ask({ is: 'casts', who: mark('G'), name: 'fireball', level: 3, faces: undefined, total: undefined }, [
      { id: 'one', name: 'counterspell', slot: 3, reaction: true },
      { id: 'two', name: 'Heroic Inspiration', dice: '+1d8' },
      { id: 'three', name: 'swap', who: mark('G') },
    ]);
    expect(words(found('ask-band-what'))).toBe('Gが火球を3レベルで唱えています');
    expect(all('ask-band-option').map(words)).toEqual(['呪文の打ち消し3レベルリアクション', '英雄的ひらめき+1d8', 'G']);
  });

  it('tells what a spell is cast with where that is a scroll or a thing, and how many charges go into it', async () => {
    await ask({ is: 'casts', who: mark('G'), name: 'fireball', level: 3, faces: undefined, total: undefined }, [
      { id: 'one', name: 'counterspell', scroll: true, reaction: true },
      { id: 'two', name: 'shield', castWith: 'ring-of-the-ram', reaction: true },
      { id: 'three', name: 'staff-of-striking', castWith: 'staff-of-striking', charges: 2, left: 9 },
    ]);
    expect(all('ask-band-option').map(words)).toEqual([
      '呪文の打ち消し巻物リアクション',
      '盾雄羊の指輪リアクション',
      '打撃の杖チャージ2残り9',
    ]);
  });

  it('tells the ways of a spell apart that are offered for one of those it is cast on', async () => {
    const options = ['str', 'wis'].map((way) => ({ id: way, name: 'enhance-ability', way }));
    await ask({ is: 'ways', at: mark('G'), name: 'enhance-ability', faces: undefined, total: undefined }, options);
    expect(all('ask-band-option').map(words)).toEqual(['能力の強化筋力', '能力の強化判断力']);
  });

  it('has the kinds of creature a spell is against picked one after another, till that is all', async () => {
    const options = (['fiend', 'undead'] as const).map((creature) => ({
      id: creature,
      name: 'magic-circle',
      creature,
    }));
    await ask({ is: 'kinds', at: undefined, name: 'magic-circle', faces: undefined, total: undefined }, options);
    expect(all('ask-band-option').map(words)).toEqual(['悪魔', 'アンデッド']);
    expect(words(found('ask-band-pass'))).toBe('これで決める');
    await ask();
    expect(words(found('ask-band-pass'))).toBe('何もしない');
  });

  it('has the shape another of those a spell is cast on takes picked out of a list, which stays as it is picked', async () => {
    const options = ['brown-bear', 'wolf'].map((form) => ({ id: form, name: form, form }));
    const about = { is: 'shapes', at: mark('G'), name: 'animal-shapes', faces: undefined, total: undefined } as const;
    await ask(about, options);
    expect(words(found('ask-band-what'))).toBe('動物の姿：Gをどの姿に変えるか選べます');
    expect(all('ask-band-option')).toEqual([]);
    expect(words(found('ask-band-pass'))).toBe('最初の人と同じ姿');
    const forms = found('ask-band-forms') as HTMLSelectElement;
    const told = [...forms.options].map(({ text }) => text.trim());
    expect(told[0]).toMatch(/^ヒグマ（AC\d+、一時HP\d+、/);
    expect(told[1]).toMatch(/^オオカミ（AC/);
    expect(forms.selectedIndex).toBe(0);

    forms.selectedIndex = 1;
    forms.dispatchEvent(new Event('change'));
    await settled();
    floor.piece('G').name = 'ほかの名前';
    await ask({ ...about, dc: 1 }, options);
    expect((found('ask-band-forms') as HTMLSelectElement).selectedIndex).toBe(1);
    found('ask-band-take-form')!.click();
    expect(ordered.map(({ answer }) => answer)).toEqual([{ key: 'the ask', pick: 'wolf' }]);
  });

  it('tells what may become of what somebody wears as they change shape', async () => {
    const options = (['worn', 'merged', 'fallen'] as const).map((gear) => ({ id: gear, name: 'shapechange', gear }));
    await ask({ is: 'wears', at: undefined, name: 'shapechange', faces: undefined, total: undefined }, options);
    expect(words(found('ask-band-what'))).toBe('aの変身：身に着けた物をどうするか選べます');
    expect(all('ask-band-option').map(words)).toEqual(['着たまま変わる', '姿に溶け込ませる', '床に落とす']);
    expect(words(found('ask-band-pass'))).toBe('着られる姿なら着たまま');
  });

  it('offers the heights somebody held up in the air may be put at', async () => {
    const options = [0, 15].map((feet) => ({ id: `${feet}`, name: '', feet }));
    await ask({ is: 'heights', at: mark('G'), name: 'levitate', faces: undefined, total: undefined }, options);
    expect(words(found('ask-band-what'))).toBe('浮遊：Gを留める高さを選べます');
    expect(all('ask-band-option').map(words)).toEqual(['地面', '15フィート']);
  });

  it('says that nobody is told yet whether it comes off, where it is settled on before', async () => {
    await ask({ is: 'save', name: undefined, ability: 'dex', dc: undefined, made: undefined });
    expect(words(found('ask-band-what'))).toBe('aの敏捷力セーヴ');
    expect(words(found('ask-band-rolled'))).toBe('合計14（出目4/9）');
    expect(found('ask-band-end')).toBeNull();
    expect(found('ask-band-untold')).not.toBeNull();
  });

  it.each(ASK_SORTS)('has words for %s', async (is) => {
    await ask({ is, ability: 'str', skill: 'athletics', level: 1 });
    expect(words(found('ask-band-what'))).not.toMatch(/feature\.|\{\{|^$/);
  });

  it('names what of somebody’s may corrode as what it is, and a weapon by its name', async () => {
    await ask({ is: 'corrodes', name: 'Antennae', faces: undefined, total: undefined, made: undefined }, [
      { id: 'armour', name: '', thing: 'armour' },
      { id: 'shield', name: '', thing: 'shield' },
      { id: 'weapon/Longsword', name: 'Longsword', thing: 'weapon' },
    ]);
    expect(words(found('ask-band-what'))).toBe('aの触角：Gのどれを腐食させるか選べます');
    expect(all('ask-band-option').map(words)).toEqual(['鎧', '盾', '長剣']);
  });

  it('offers what somebody readied as what it waited for happens', async () => {
    const about = { is: 'poised', who: mark('G'), at: undefined, faces: undefined, total: undefined } as const;
    await ask(about, [{ id: 'do', name: 'Longsword', reaction: true }]);
    expect(words(found('ask-band-what'))).toBe('Gの動きで、構えていた長剣を使えます');
    expect(all('ask-band-option').map(words)).toEqual(['長剣リアクション']);
  });

  it('shows what each ally rolled to whoever may change places with one, and who asks it of the ally', async () => {
    const about = { is: 'order', who: mark('a'), at: undefined, name: undefined, faces: undefined, total: 18 } as const;
    await ask(about, [{ id: 'G', name: 'Swap Initiative', who: mark('G'), initiative: 7 }]);
    expect(words(found('ask-band-what'))).toBe('行動順が決まりました（今は18）。味方と順番を入れ替えられます');
    expect(all('ask-band-option').map(words)).toEqual(['G行動順7']);
    await ask({ ...about, at: mark('G') }, [{ id: 'swap', name: 'Swap Initiative' }]);
    expect(words(found('ask-band-what'))).toBe('a（18）が、行動順の入れ替えを頼んでいます');
    expect(all('ask-band-option').map(words)).toEqual(['順番を入れ替える']);
  });

  it('takes the focus as it comes up for the keys to go to the answers, but never from a field in use', async () => {
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    await ask();
    expect(document.activeElement).toBe(field);
    floor.run.asks = '';
    field.remove();
    await settled();
    await ask();
    expect(document.activeElement).toBe(found('ask-band'));
  });

  it('asks what somebody at rest does with it: one more hit die, what comes back to it, and the shape it is in', async () => {
    const plain = {
      at: undefined,
      name: undefined,
      faces: undefined,
      total: undefined,
      dc: undefined,
      made: undefined,
    };
    const said = (id: string) => words(found(`ask-band-${id}`));
    const bare = { id: 'one', name: 'Second Wind' };
    await ask({ ...plain, is: 'mends', faces: [4, 6], total: 12, dc: 30 }, [bare]);
    expect(['what', 'rolled', 'pass'].map(said)).toEqual([
      'a：HP 12/30。ヒットダイスを1個ずつ振れます',
      'ここまでの出目 4/6',
      'もう振らない',
    ]);
    await ask({ ...plain, is: 'regains', name: 'Second Wind', left: 3 }, [bare]);
    expect(said('what')).toBe('aの息を整える：取り戻す呪文枠を選べます（あとレベル3ぶん）');
    await ask({ ...plain, is: 'regains', name: 'Second Wind' }, [bare]);
    expect([said('what'), said('pass')]).toEqual(['aは、この休憩で息を整えるを使えます', 'これで決める']);
    await ask({ ...plain, is: 'staysIn', name: 'Second Wind' }, [bare]);
    expect([said('what'), said('pass')]).toEqual(['aは「息を整える」の姿のまま休めます', '元の姿に戻って休む']);
  });

  it('tells whom it waits for where somebody else plays them, whom only one who leads may answer for', async () => {
    const other = new PeerCursor('other');
    other.initialize();
    other.userId = 'them';
    other.peerId = 'their-seat';
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, other]);
    floor.piece('a').owner = 'them';
    await ask();
    expect(found('ask-band')).toBeNull();
    expect(words(found('ask-band-waits'))).toContain('aの返事を待っています');
    found('ask-band-take')!.click();
    await settled();
    expect(all('ask-band-option')).toHaveLength(1);

    PeerCursor.myCursor.role = PeerRole.Player;
    await ask({ total: 15 });
    expect([found('ask-band'), found('ask-band-take')]).toEqual([null, null]);
    expect(found('ask-band-waits')).not.toBeNull();
  });

  describe('with places on the board to pick one of', () => {
    const places = [2, 3, 5].map((cell) => ({ id: `${cell}`, name: '', cell, reaction: true }));
    const out = () =>
      ask({ is: 'escapes', who: mark('G'), name: 'wall-of-stone', cells: [1], faces: undefined }, places);
    let table: HTMLElement;

    beforeEach(() => {
      table = document.createElement('div');
      table.id = 'app-table-layer';
      document.body.appendChild(table);
      const pick = TestBed.inject(TablePickService);
      vi.spyOn(pick, 'faceAt').mockReturnValue('floor');
      vi.spyOn(pick, 'landingAt').mockImplementation((x, y) => ({ x, y, z: 0 }));
    });
    afterEach(() => table.remove());

    /** Presses the middle of a cell of the board, let go of so far from there. */
    const pressAt = (cell: number, pointerType = 'mouse', movedPx = 0) => {
      const init = { clientX: cell * 50 + 25, clientY: 25, bubbles: true, cancelable: true, detail: 1, pointerType };
      table.dispatchEvent(new PointerEvent('pointerdown', init));
      table.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: init.clientX + movedPx }));
      table.dispatchEvent(new PointerEvent('click', init));
    };
    const picked = () => ordered.map(({ answer }) => answer?.pick);

    it('tells of the nearest each way, by which way and how far, and that the board may be pressed', async () => {
      await out();
      expect(words(found('ask-band-what'))).toContain('石の壁');
      expect(all('ask-band-option').map(words)).toEqual(['1. 東へ10フィート']);
      expect([found('ask-band-places') !== null, words(found('ask-band-pass'))]).toEqual([true, '出ない']);
      const marks = TestBed.inject(FloorCanvasesService).all();
      expect(marks.some(({ id }) => id.startsWith('ask-places'))).toBe(true);
      await ask();
      expect(found('ask-band-places')).toBeNull();
      TestBed.tick();
      const left = TestBed.inject(FloorCanvasesService).all();
      expect(left.some(({ id }) => id.startsWith('ask-places'))).toBe(false);
    });

    it('takes a press on any of them, at the second of a finger, and none beside them', async () => {
      await out();
      pressAt(4);
      pressAt(5, 'mouse', 20);
      expect(ordered).toEqual([]);
      pressAt(5);
      expect(picked()).toEqual(['5']);
      ordered.length = 0;
      vi.useFakeTimers();
      floor.run.asks = floor.run.asks.replace('the ask', 'another ask');
      fixture.detectChanges();
      pressAt(3, 'touch');
      pressAt(5, 'touch');
      expect(ordered).toEqual([]);
      pressAt(5, 'touch');
      expect(picked()).toEqual(['5']);
    });

    it('shows a line across the board at a first press, and takes the one shown at the second', async () => {
      const fight = readRunFight(floor.run.fight)!;
      const quake = { spell: 'earthquake', from: mark('a'), level: 8, dc: 15, bonus: 7, plus: 4, turns: 9 };
      const standing = [{ ...quake, centre: 2, cells: [0, 1, 2, 3, 4, 5] }];
      floor.run.fight = JSON.stringify({ ...fight, standing });
      const lines = [1, 3, 4].map((cell) => ({ id: `c${cell}`, name: '', runs: 'ns' as const, cell, to: cell + 1 }));
      await ask({ is: 'splits', at: undefined, name: 'Earthquake', faces: undefined, left: 2, cells: [] }, lines);
      expect(words(found('ask-band-places'))).toBe(
        '盤の範囲の端を押すと、そこから走る裂け目が出ます。もう1回押すと決まります'
      );
      expect(all('ask-band-option').map(words)).toEqual(['1. 東へ5フィート南北に走る']);
      expect(all('ask-band-note').map(words)).toEqual(['南北に走る']);
      pressAt(0);
      pressAt(3);
      expect(ordered).toEqual([]);
      pressAt(5);
      expect(ordered).toEqual([]);
      pressAt(5);
      expect(picked()).toEqual(['c4']);
    });
  });

  it('tells how many bolts are left to be picked for, and is done with them where no more are wanted', async () => {
    const about = { is: 'bolts', at: undefined, name: 'Storm of Vengeance', faces: undefined, left: 4 } as const;
    await ask(about, [{ id: mark('G'), name: '', who: mark('G') }]);
    expect(words(found('ask-band-what'))).toBe('復讐の嵐：稲妻を落とす相手や物を続けて選べます（残り4本）');
    expect(all('ask-band-option').map(words)).toEqual(['G']);
    expect(words(found('ask-band-pass'))).toBe('ここまでにする');
  });

  it('names a die that may be thrown again by its sides and what it came up as', async () => {
    const dice = [
      { id: 'd8/1', name: 'Heroic Inspiration', dice: 'd8', face: 1 },
      { id: 'd6/2', name: 'Heroic Inspiration', dice: 'd6', face: 2 },
    ];
    const unrolled = { at: undefined, faces: undefined, total: undefined };
    await ask({ ...unrolled, is: 'dice' }, dice);
    expect(words(found('ask-band-what'))).toBe('長剣のダイスを振りました。出目を1つ振り直せます');
    expect(all('ask-band-option').map(words)).toEqual(['英雄的ひらめきd8の出目1', '英雄的ひらめきd6の出目2']);
    expect(words(found('ask-band-pass'))).toBe('何もしない');

    await ask({ is: 'damage', at: undefined, total: 9 }, dice.slice(0, 1));
    expect(words(found('ask-band-what'))).toBe('aの長剣は9ダメージ');
    await ask({ is: 'damage', total: 9 }, dice.slice(0, 1));
    expect(words(found('ask-band-what'))).toBe('aの長剣でGに9ダメージ');
  });

  it('tells of a roll for who acts first as that, which nothing is to be told to come off', async () => {
    const first = { is: 'check', ability: 'dex', name: 'acts-first', at: undefined, made: undefined } as const;
    await ask({ ...first, faces: [14, 11], total: 18 });
    expect(words(found('ask-band-what'))).toBe('aのイニシアチブ');
    expect(words(found('ask-band-rolled'))).toContain('18');
    expect(found('ask-band-untold')).toBeNull();
    await ask({ ...first, name: undefined, faces: [14, 11], total: 18 });
    expect(found('ask-band-untold')).not.toBeNull();
  });

  it('says of what goes on a roll before the die is thrown that it has it rolled with advantage', async () => {
    const eased = { id: 'Inspiration', name: 'Inspiration', eases: true } as const;
    await ask({ made: undefined, faces: undefined, total: undefined }, [eased]);
    expect(all('ask-band-option').map(words)).toEqual(['ひらめき有利で振る']);
    expect(found('ask-band-rolled')).toBeNull();
  });

  it('says what becomes of one who keeps back what would hold them up, or stays where they are', async () => {
    const about = { at: undefined, faces: undefined, total: undefined };
    await ask({ ...about, is: 'falls', name: 'Relentless Rage' }, [{ id: 'Relentless Rage', name: 'Relentless Rage' }]);
    expect(words(found('ask-band-what'))).toMatch(/^aのHPが0になるところです。.+で持ちこたえられます$/);
    expect(words(found('ask-band-pass'))).toBe('使わずに倒れる');

    await ask({ ...about, is: 'goesOff', name: 'Withdraw' }, [{ id: 'c4', name: '', cell: 4 }]);
    expect(words(found('ask-band-what'))).toMatch(/：すぐに動けます。行き先のマスを選べます$/);
    expect(words(found('ask-band-pass'))).toBe('動かない');
  });

  it('offers how much of a weapon may go to armour class, by what that takes off the blows with it', async () => {
    const name = 'defender/Longsword';
    await ask({ is: 'guards', name, faces: undefined, total: undefined, dc: undefined }, [
      { id: '1', name, ac: 1 },
      { id: '2', name, ac: 2 },
    ]);
    expect(words(found('ask-band-what'))).toBe('守護者（長剣）でGを攻撃します。命中とダメージに加える分をACに移せます');
    expect(all('ask-band-option').map(words)).toEqual(
      [1, 2].map((ac) => `守護者（長剣）AC+${ac}、命中とダメージ−${ac}`)
    );
    expect(words(found('ask-band-pass'))).toBe('何もしない');
  });

  it('names what may be brought near by what it is, and says that it need not be picked, nor the place for it', async () => {
    const about = {
      name: 'energy-bow/Longbow:fetch',
      at: undefined,
      faces: undefined,
      total: undefined,
      dc: undefined,
    };
    await ask({ ...about, is: 'fetches' }, [
      { id: 'k0', name: about.name, stands: 'keg' },
      { id: 'Dagger', name: 'Dagger', thing: 'weapon' },
    ]);
    expect(words(found('ask-band-what'))).toContain('どれをそばへ移すか選べます');
    expect(all('ask-band-option').map(words)).toEqual(['火薬の樽', '短剣']);
    expect(words(found('ask-band-pass'))).toBe('どれでもよい');
    await ask({ ...about, is: 'fetchesTo', cells: [8] }, [{ id: '1', name: about.name, cell: 1 }]);
    expect(words(found('ask-band-what'))).toContain('どこへ置くか選べます');
    expect(words(found('ask-band-pass'))).toBe('どこでもよい');
  });

  it('asks whether a weapon is lit as it is taken up, and whether it puts the flames about out as it is drawn', async () => {
    const plain = { at: undefined, faces: undefined, total: undefined, dc: undefined };
    await ask({ ...plain, is: 'kindles', name: 'flame-tongue/Longsword:light' }, [HEROIC]);
    expect(words(found('ask-band-what'))).toContain('今すぐ灯せます');
    await ask({ ...plain, is: 'quenches', name: 'frost-brand/Longsword' }, [HEROIC]);
    expect(words(found('ask-band-what'))).toContain('まわりの炎を消せます');
  });

  it('offers how many berries may be handed over, and to be done with picking whom a spell takes in', async () => {
    const rest = { at: mark('G'), faces: undefined, total: undefined };
    const berries = [1, 2].map((count) => ({ id: `${count}`, name: '', count }));
    await ask({ ...rest, is: 'handsOver', name: 'hand-over-berries' }, berries);
    expect(words(found('ask-band-what'))).toBe('Gに渡す木の実の数を選べます');
    expect(all('ask-band-option').map(words)).toEqual(['1個', '2個']);

    const whom = [{ id: mark('G'), name: '', who: mark('G') }];
    await ask({ ...rest, is: 'takesIn', name: 'pass-without-trace' }, whom);
    expect(words(found('ask-band-what'))).toContain('ほかにだれを包むか');
    const passes: (string | undefined)[] = [words(found('ask-band-pass'))];
    for (const [is, name] of [
      ['calms', 'calm-emotions'],
      ['strikes', 'spiritual-weapon'],
    ] as const) {
      await ask({ ...rest, is, name }, whom);
      expect(all('ask-band-option').map(words)).toEqual(['G']);
      passes.push(words(found('ask-band-pass')));
    }
    expect(passes).toEqual(['これで決める', 'これで決める', 'だれも打たない']);
  });

  it('tells where another may come out from where the caster goes to, and not from where they stand', async () => {
    const places = [3, 5].map((cell) => ({ id: `${cell}`, name: '', cell }));
    await ask({ is: 'besides', at: mark('G'), name: 'Dimension Door', faces: undefined, from: 4 }, places);
    expect(all('ask-band-option').map(words)).toEqual(['1. 西へ5フィート', '2. 東へ5フィート']);
    expect(words(found('ask-band-pass'))).toBe('どこでもよい');
  });

  it('asks nothing while the fight is held, or once something was done since', async () => {
    await ask();
    floor.run.paused = '1';
    await settled();
    expect(found('ask-band')).toBeNull();
    floor.run.paused = '';
    await settled();
    expect(found('ask-band')).not.toBeNull();
    const fight = readRunFight(floor.run.fight)!;
    floor.run.fight = JSON.stringify({ ...fight, nth: fight.nth + 1 });
    await settled();
    expect(found('ask-band')).toBeNull();
  });
});
