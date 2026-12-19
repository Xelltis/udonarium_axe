import { TestBed } from '@angular/core/testing';
import { LINE_AIM_RANDOM, LineAimService } from '@axe/application/chat/line-aim.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('LineAimService', () => {
  let table: GameTable;
  let draws: number[];

  beforeEach(() => {
    draws = [];
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(LINE_AIM_RANDOM, { useValue: () => draws.shift() ?? 0 });
    table = new GameTable();
    table.initialize();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function service(): LineAimService {
    return TestBed.inject(LineAimService);
  }

  function said(key: string, params?: Record<string, unknown>): string {
    return TestBed.inject(TRANSLATE_FN)(`feature.chat.aim.${key}`, { name: '', ...params });
  }

  function piece(name: string, options: { npc?: boolean; party?: Party; marked?: boolean } = {}): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.location = { name: 'table', x: 0, y: 0 };
    character.isNpc = options.npc ?? false;
    if (options.party) character.partyIdentifier = options.party.identifier;
    character.targeted = options.marked ?? false;
    return character;
  }

  function party(name: string, allies: Party[] = []): Party {
    const made = new Party();
    made.name = name;
    made.allies = allies.map((ally) => ally.identifier).join(' ');
    made.initialize();
    return made;
  }

  function names(pieces: readonly GameCharacter[]): string[] {
    return pieces.map((one) => one.name);
  }

  describe('the pieces marked', () => {
    it('sends a line written with t to the pieces marked on the table', () => {
      piece('相手A', { marked: true });
      piece('見ているだけ');
      const away = piece('墓地', { marked: true });
      away.setLocation('graveyard');

      expect(names(service().aim('攻撃 t:HP-5', null).targets)).toEqual(['相手A']);
    });

    it('says nothing is marked where nothing is', () => {
      piece('見ているだけ');

      expect(service().aim('攻撃 t:HP-5', null)).toEqual({ targets: [], refusal: said('none'), drawn: '' });
    });

    it('takes the pieces given for the marked ones', () => {
      piece('相手A', { marked: true });
      const given = piece('リモコンの相手');

      expect(service().aim('t&毒-', null, [given]).targets).toEqual([given]);
    });
  });

  describe('every piece on the table', () => {
    it('sends a line written with ta to every piece this seat may aim at, marked or not', () => {
      const speaker = piece('術者');
      piece('相手A', { marked: true });
      piece('相手B');
      const resting = piece('休み');
      resting.offField = '1';
      const away = piece('墓地');
      away.setLocation('graveyard');
      const unseen = piece('影');
      vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation((one) => one !== unseen);

      expect(names(service().aim('ta&祝福/3', speaker).targets)).toEqual(['術者', '相手A', '相手B']);
    });

    it('says there is no piece to aim at on the table', () => {
      const away = piece('墓地');
      away.setLocation('graveyard');

      expect(service().aim('ta:HP-1', null).refusal).toBe(said('noneOnTable'));
    });
  });

  describe('the speaker’s side', () => {
    it('sends a line written with tc to the pieces on the speaker’s side, the speaker among them', () => {
      const speaker = piece('戦士');
      piece('僧侶');
      piece('ゴブリン', { npc: true });

      expect(names(service().aim('tc&呪歌/3', speaker).targets)).toEqual(['戦士', '僧侶']);
    });

    it('tells the sides by party where the table does, parties allied with one another making one', () => {
      table.hostilityBy = 'party';
      const heroes = party('勇者');
      const villagers = party('村人', [heroes]);
      const bandits = party('盗賊');
      const speaker = piece('戦士', { party: heroes });
      piece('村長', { party: villagers, npc: true });
      piece('頭目', { party: bandits });
      piece('旅人');

      expect(names(service().aim('tc:HP+3', speaker).targets)).toEqual(['戦士', '村長']);
    });

    it('says the side is the speaker’s piece’s where the line is said as no piece', () => {
      piece('戦士');

      expect(service().aim('tc:HP+3', null).refusal).toBe(said('noSpeakerPiece'));
    });

    it('says the speaker’s piece is on no side where sides go by party and it is in none', () => {
      table.hostilityBy = 'party';

      expect(service().aim('tc:HP+3', piece('旅人')).refusal).toBe(said('speakerOnNoSide'));
    });

    it('says no piece on the side is on the table where none is', () => {
      const speaker = piece('戦士');
      speaker.setLocation('graveyard');

      expect(service().aim('tc:HP+3', speaker).refusal).toBe(said('noneOnSide'));
    });
  });

  describe('a party', () => {
    it('sends a line written with t[name] to the pieces of that party', () => {
      const front = party('前衛');
      const back = party('後衛');
      piece('戦士', { party: front });
      piece('魔術師', { party: back });
      piece('騎士', { party: front });

      expect(names(service().aim('2d6 t[前衛]:', null).targets)).toEqual(['戦士', '騎士']);
    });

    it('says the party has no piece on the table, or that there is no such party', () => {
      const front = party('前衛');
      const knight = piece('騎士', { party: front });
      knight.setLocation('graveyard');

      expect(service().aim('t[前衛]:HP-1', null).refusal).toBe(said('noneInParty', { name: '前衛' }));
      expect(service().aim('t[伏兵]:HP-1', null).refusal).toBe(said('noneInParty', { name: '伏兵' }));
    });
  });

  describe('a piece kept from every aim', () => {
    it('is reached by no line, though it was marked before it was kept so, in any set or any draw', () => {
      const front = party('前衛');
      const speaker = piece('術者', { party: front });
      piece('メモ', { party: front, marked: true }).setUntargetable(true);
      piece('相手', { npc: true, marked: true });
      draws = [0.99];

      expect(names(service().aim('t:HP-1', null).targets)).toEqual(['相手']);
      expect(names(service().aim('ta:HP-1', null).targets)).toEqual(['術者', '相手']);
      expect(names(service().aim('tc:HP-1', speaker).targets)).toEqual(['術者']);
      expect(names(service().aim('t[前衛]:HP-1', null).targets)).toEqual(['術者']);
      expect(service().aim('ta:rand1', null).drawn).toBe('(rand1[術者,相手]) ＞ 相手');
    });
  });

  describe('a draw', () => {
    it('draws as many pieces as the line asks for, each once', () => {
      for (const name of ['A', 'B', 'C', 'D']) piece(name);
      draws = [0.99, 0];

      expect(names(service().aim('2d6+5 ta:rand2', null).targets)).toEqual(['D', 'A']);
    });

    it('draws a piece again where the draw repeats', () => {
      for (const name of ['A', 'B']) piece(name, { marked: true });
      draws = [0.9, 0.9, 0];

      expect(names(service().aim('t:HP-1 t:rand3重複', null).targets)).toEqual(['B', 'B', 'A']);
    });

    it('says the set gathers nobody before drawing from it', () => {
      expect(service().aim('2d6 t:rand2', null).refusal).toBe(said('none'));
    });

    it('tells what a draw was made from and what it drew, a piece whose name is hidden named as everyone reads it', () => {
      for (const name of ['A', 'B', 'C']) piece(name);
      piece('D').hideName = true;
      draws = [0.99, 0];

      expect(service().aim('2d6+5 ta:rand2', null).drawn).toBe('(rand2[A,B,C,？？？]) ＞ ？？？,A');
    });

    it('tells a draw that repeats by the word for it, and tells nothing of a line that draws none', () => {
      for (const name of ['A', 'B']) piece(name, { marked: true });
      draws = [0.9, 0.9, 0];

      const repeats = TestBed.inject(TRANSLATE_FN)('feature.chat.aim.repeatsWord');
      expect(service().aim('t:HP-1 t:rand3重複', null).drawn).toBe(`(rand3${repeats}[A,B]) ＞ B,B,A`);
      expect(service().aim('t:HP-1', null).drawn).toBe('');
    });
  });

  describe('marks that cannot be read as one way to aim a line', () => {
    it.each([
      ['t:HP-1 ta:HP-1', 'mixed'],
      ['2d6 t:rand2 t:rand3', 'picks'],
      ['2d6 t:rand0', 'count'],
      ['2d6 t:範囲 t:rand2重複', 'repeatsAtOnce'],
    ])('sends %s to nobody, saying why', (line, refusal) => {
      piece('相手A', { marked: true });

      expect(service().aim(line, null)).toEqual({ targets: [], refusal: said(refusal), drawn: '' });
    });
  });

  it('reads a set a reference of the speaker’s brings in', () => {
    const speaker = piece('術者');
    speaker.chatPalette?.setPalette('//全体攻撃=2d6 ta:範囲');
    piece('相手A');

    expect(names(service().aim('{全体攻撃}', speaker).targets)).toEqual(['術者', '相手A']);
  });
});
