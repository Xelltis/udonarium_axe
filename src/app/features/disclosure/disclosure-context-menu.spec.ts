import { TestBed } from '@angular/core/testing';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { type ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { Network } from '@axe/core/network/network';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TextNote } from '@axe/domain/tabletop/text-note';
import {
  buildBulkDisclosureContextMenu,
  buildDisclosureContextMenu,
  type DisclosableObject,
} from '@axe/features/disclosure/disclosure-context-menu';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';

const t = (key: string) => key;
let rules: DisclosureService;

function setMe(userId: string, role: PeerRole) {
  PeerCursor.myCursor = { userId, role, name: userId, isGameMaster: role === PeerRole.GameMaster } as PeerCursor;
}

function obj(owner = '') {
  return { disclosureMode: 'all', disclosureUserIds: [] as string[], owner, update: () => undefined };
}

type Entry = { name?: string; subActions?: { name: string; action: () => void }[]; action?: () => void };

function find(menu: ReturnType<typeof buildDisclosureContextMenu>, fragment: string): Entry | undefined {
  return menu.find((m) => 'name' in m && typeof m.name === 'string' && m.name.includes(fragment)) as Entry | undefined;
}

describe('buildDisclosureContextMenu', () => {
  const original = PeerCursor.myCursor;

  beforeEach(() => {
    rules = TestBed.inject(DisclosureService);
  });

  afterEach(() => {
    PeerCursor.myCursor = original;
    vi.restoreAllMocks();
  });

  it('offers a player ownership of an unowned character, but not who may see it', () => {
    setMe('p1', PeerRole.Player);
    const menu = buildDisclosureContextMenu(obj(''), t, rules);
    expect(find(menu, 'feature.disclosure.owner')).toBeTruthy();
    expect(find(menu, 'feature.disclosure.label')).toBeFalsy();
  });

  it('offers a player no ownership of an unowned note a room server keeps for the game master, but of a character', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    setMe('p1', PeerRole.Player);
    const note = TextNote.create('メモ', '本文');
    note.disclosureMode = 'gm';
    try {
      expect(buildDisclosureContextMenu(note, t, rules)).toEqual([]);
      expect(
        find(buildDisclosureContextMenu({ ...obj(''), disclosureMode: 'gm' }, t, rules), 'feature.disclosure.owner')
      ).toBeTruthy();
    } finally {
      note.destroy();
    }
  });

  it('offers a player among peers ownership of an unowned memo kept for the game master, as before', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
    setMe('p1', PeerRole.Player);
    expect(
      find(buildDisclosureContextMenu({ ...obj(''), disclosureMode: 'gm' }, t, rules), 'feature.disclosure.owner')
    ).toBeTruthy();
  });

  it('offers a player on a room server only themselves for a note nobody owns, and everyone for a character', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([{ peerId: 'peer-2' }] as never);
    vi.spyOn(PeerCursor, 'findByPeerId').mockReturnValue({
      userId: 'acct_p2',
      name: 'p2',
      isMine: false,
    } as PeerCursor);
    setMe('p1', PeerRole.Player);
    const note = TextNote.create('メモ', '本文');
    const choices = (object: Parameters<typeof buildDisclosureContextMenu>[0]) =>
      find(buildDisclosureContextMenu(object, t, rules), 'feature.disclosure.owner')?.subActions?.map((s) => s.name);
    try {
      expect(choices(note)).toEqual(['☑ feature.disclosure.ownerNone', '☐ p1']);
      expect(choices(obj(''))).toEqual(['☑ feature.disclosure.ownerNone', '☐ p1', '☐ p2']);
    } finally {
      note.destroy();
    }
  });

  it('offers the player owning a note on a room server everyone to hand it to, as its sheet does', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([{ peerId: 'peer-2' }] as never);
    vi.spyOn(PeerCursor, 'findByPeerId').mockReturnValue({
      userId: 'acct_p2',
      name: 'p2',
      isMine: false,
    } as PeerCursor);
    setMe('p1', PeerRole.Player);
    const note = TextNote.create('メモ', '本文');
    note.owner = 'p1';
    try {
      expect(
        find(buildDisclosureContextMenu(note, t, rules), 'feature.disclosure.owner')?.subActions?.map((s) => s.name)
      ).toEqual(['☐ feature.disclosure.ownerNone', '☑ p1', '☐ p2']);
    } finally {
      note.destroy();
    }
  });

  it('offers on a room server neither to show nor to hand a thing to a seat not logged in, whose id anybody may take', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([{ peerId: 'peer-2' }] as never);
    vi.spyOn(PeerCursor, 'findByPeerId').mockReturnValue({
      userId: 'guest-tab',
      name: 'g',
      role: PeerRole.Guest,
      isMine: false,
      isGameMaster: false,
    } as PeerCursor);
    setMe('acct_gm', PeerRole.GameMaster);
    const menu = buildDisclosureContextMenu({ ...obj(''), disclosureMode: 'selected' }, t, rules);
    const names = (fragment: string) => find(menu, fragment)?.subActions?.map((s) => s.name) ?? [];

    expect(names('feature.disclosure.owner').some((name) => name.includes(' g'))).toBe(false);
    expect(names('feature.disclosure.label').some((name) => name.includes(' g'))).toBe(false);
  });

  it('keeps offering on a room server a seat not logged in that is already chosen, so that it can be taken off', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([{ peerId: 'peer-2' }] as never);
    vi.spyOn(PeerCursor, 'findByPeerId').mockReturnValue({
      userId: 'old-account',
      name: 'o',
      role: PeerRole.Guest,
      isMine: false,
      isGameMaster: false,
    } as PeerCursor);
    setMe('acct_gm', PeerRole.GameMaster);
    const chosen = { ...obj('old-account'), disclosureMode: 'selected', disclosureUserIds: ['old-account'] };
    const menu = buildDisclosureContextMenu(chosen, t, rules);
    const names = (fragment: string) => find(menu, fragment)?.subActions?.map((s) => s.name) ?? [];
    const audience = find(menu, 'feature.disclosure.label')?.subActions?.find((s) => s.name.includes('selected'));

    expect(names('feature.disclosure.owner')).toContain('☑ o');
    expect((audience as Entry | undefined)?.subActions?.map((s) => s.name)).toEqual(['☑ o']);
  });

  it('says on a room server that nobody logged in is there to choose, when only seats not logged in are', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([{ peerId: 'peer-2' }] as never);
    vi.spyOn(PeerCursor, 'findByPeerId').mockReturnValue({
      userId: 'guest-tab',
      name: 'g',
      role: PeerRole.Guest,
      isMine: false,
      isGameMaster: false,
    } as PeerCursor);
    setMe('acct_gm', PeerRole.GameMaster);
    const names = JSON.stringify(buildDisclosureContextMenu({ ...obj(''), disclosureMode: 'selected' }, t, rules));

    expect(names).toContain('feature.disclosure.noLoggedInPlayers');
    expect(names).not.toContain('feature.disclosure.noPlayers');
  });

  it('says on a room server that no other player is there, when the only one left out is the game master', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([{ peerId: 'peer-2' }] as never);
    vi.spyOn(PeerCursor, 'findByPeerId').mockReturnValue({
      userId: 'acct_gm',
      name: 'gm',
      role: PeerRole.GameMaster,
      isMine: false,
      isGameMaster: true,
    } as PeerCursor);
    setMe('acct_pl', PeerRole.Player);
    const names = JSON.stringify(
      buildDisclosureContextMenu({ ...obj('acct_pl'), disclosureMode: 'selected' }, t, rules)
    );

    expect(names).toContain('feature.disclosure.noPlayers');
    expect(names).not.toContain('feature.disclosure.noLoggedInPlayers');
  });

  it('offers among peers a seat by whatever id it has', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([{ peerId: 'peer-2' }] as never);
    vi.spyOn(PeerCursor, 'findByPeerId').mockReturnValue({
      userId: 'guest-tab',
      name: 'g',
      isMine: false,
      isGameMaster: false,
    } as PeerCursor);
    setMe('gm', PeerRole.GameMaster);
    const menu = buildDisclosureContextMenu({ ...obj(''), disclosureMode: 'selected' }, t, rules);

    expect(find(menu, 'feature.disclosure.owner')?.subActions?.some((s) => s.name.includes(' g'))).toBe(true);
  });

  it('offers a player nothing on somebody elses character', () => {
    setMe('p1', PeerRole.Player);
    expect(buildDisclosureContextMenu(obj('p2'), t, rules)).toEqual([]);
  });

  it('lets a player who owns a piece set who may see it and hand it on, as its sheet does', () => {
    setMe('p1', PeerRole.Player);
    const menu = buildDisclosureContextMenu(obj('p1'), t, rules);
    expect(find(menu, 'feature.disclosure.label')).toBeTruthy();
    expect(find(menu, 'feature.disclosure.owner')).toBeTruthy();
  });

  it('offers what the rules it is given allow and nothing it decides of its own', () => {
    setMe('gm', PeerRole.GameMaster);
    const answering = (canEdit: boolean, canSetOwner: boolean) =>
      buildDisclosureContextMenu(obj('p2'), t, {
        canEdit: () => canEdit,
        canSetOwner: () => canSetOwner,
        canSetOwnerTo: () => canSetOwner,
      });
    const offered = (menu: ReturnType<typeof buildDisclosureContextMenu>) =>
      ['feature.disclosure.label', 'feature.disclosure.owner'].map((name) => find(menu, name) !== undefined);

    expect(offered(answering(true, true))).toEqual([true, true]);
    expect(offered(answering(false, true))).toEqual([false, true]);
    expect(offered(answering(true, false))).toEqual([true, false]);
    expect(answering(false, false)).toEqual([]);
  });

  it('offers a guest left owning a piece nothing of it, a guest writing no piece', () => {
    setMe('g1', PeerRole.Guest);
    expect(buildDisclosureContextMenu(obj('g1'), t, rules)).toEqual([]);
  });

  it('offers a guest no ownership even of an unowned character', () => {
    setMe('g1', PeerRole.Guest);
    expect(buildDisclosureContextMenu(obj(''), t, rules)).toEqual([]);
  });

  it('offers the game master both', () => {
    setMe('gm', PeerRole.GameMaster);
    const menu = buildDisclosureContextMenu(obj('p2'), t, rules);
    expect(find(menu, 'feature.disclosure.label')).toBeTruthy();
    expect(find(menu, 'feature.disclosure.owner')).toBeTruthy();
  });

  it('lets a player take an unowned character', () => {
    setMe('p1', PeerRole.Player);
    const o = obj('');
    const ownerMenu = find(buildDisclosureContextMenu(o, t, rules), 'feature.disclosure.owner');
    const mine = ownerMenu?.subActions?.find((s) => s.name.includes('p1'));
    expect(mine).toBeTruthy();
    mine!.action();
    expect(o.owner).toBe('p1');
  });

  it('offers a player the room keeps to their own pieces only themselves for a piece everyone may use', () => {
    const seat = sitAsPlayerInRoom('p1');
    keepPlayersToOwnPieces(true);
    const everyones = pieceHeldBy('');
    const theirs = pieceHeldBy('p2');
    onTestFinished(() => {
      keepPlayersToOwnPieces(false);
      for (const object of [everyones, theirs, seat]) object.destroy();
    });

    const ownerMenu = find(buildDisclosureContextMenu(everyones, t, rules), 'feature.disclosure.owner');

    expect(ownerMenu?.subActions?.map((entry) => [entry.name, (entry as { enabled?: boolean }).enabled])).toEqual([
      ['☑ feature.disclosure.ownerNone', false],
      ['☐ p1', undefined],
    ]);
    expect(find(buildDisclosureContextMenu(theirs, t, rules), 'feature.disclosure.owner')).toBeUndefined();
  });

  it('clears the owner through what it is given in place of writing it, as a kept die is shown with its face said', () => {
    setMe('gm', PeerRole.GameMaster);
    const kept = obj('p2');
    const clearOwner = vi.fn();
    const ownerMenu = find(buildDisclosureContextMenu(kept, t, rules, clearOwner), 'feature.disclosure.owner');

    ownerMenu!.subActions!.find((s) => s.name.includes('feature.disclosure.ownerNone'))!.action();

    expect(clearOwner).toHaveBeenCalledOnce();
    expect(kept.owner).toBe('p2');
  });
});

describe('buildBulkDisclosureContextMenu', () => {
  const original = PeerCursor.myCursor;
  const everything = { canEdit: () => true, canSetOwner: () => true, canSetOwnerTo: () => true };

  function foe(mode = 'gm', owner = ''): DisclosableObject & { owner: string } {
    return { disclosureMode: mode, disclosureUserIds: [] as string[], owner, update: vi.fn() };
  }

  function subOf(menu: readonly ContextMenuAction[], group: string, fragment: string): ContextMenuAction {
    const subActions = menu.find((entry) => entry.name.includes(group))!.subActions!;
    return subActions.find((entry) => entry.name.includes(fragment))!;
  }

  function withPlayers(...userIds: string[]): void {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue(
      userIds.map((userId) => ({ peerId: `peer-${userId}` })) as never
    );
    vi.spyOn(PeerCursor, 'findByPeerId').mockImplementation(
      (peerId) => ({ userId: peerId.slice(5), name: peerId.slice(5), isMine: false, isGameMaster: false }) as PeerCursor
    );
  }

  beforeEach(() => {
    setMe('gm', PeerRole.GameMaster);
  });

  afterEach(() => {
    PeerCursor.myCursor = original;
    vi.restoreAllMocks();
  });

  it('shows to everyone at once every foe kept for the game master, writing each once', () => {
    const foes = [foe(), foe(), foe('all')];

    subOf(buildBulkDisclosureContextMenu(foes, t, everything), 'feature.disclosure.label', 'feature.disclosure.all')
      .action!();

    expect(foes.map((each) => each.disclosureMode)).toEqual(['all', 'all', 'all']);
    expect(foes.map((each) => (each.update as ReturnType<typeof vi.fn>).mock.calls.length)).toEqual([1, 1, 0]);
  });

  it('ticks a choice that holds for every one, fills it where it holds for some, and leaves it empty for none', () => {
    const names = (foes: DisclosableObject[]) =>
      find(buildBulkDisclosureContextMenu(foes, t, everything), 'feature.disclosure.label')!.subActions!.map(
        (entry) => entry.name
      );

    expect(names([foe('all'), foe('gm')])).toEqual([
      '■ feature.disclosure.all',
      '☐ feature.disclosure.selected',
      '■ feature.disclosure.gmOnly',
    ]);
    expect(names([foe('gm'), foe('gm')])[2]).toBe('☑ feature.disclosure.gmOnly');
  });

  it('shows a player what every one holds, and lets that player go from all of them once all are shown', () => {
    withPlayers('p2', 'p3');
    const shown = { ...foe('selected'), disclosureUserIds: ['p2'] };
    const kept = foe('gm');
    const choose = () =>
      subOf(
        buildBulkDisclosureContextMenu([shown, kept], t, everything),
        'feature.disclosure.label',
        'feature.disclosure.selected'
      ).subActions!.find((entry) => entry.name.endsWith('p2'))!;

    expect(choose().name).toBe('■ p2');
    choose().action!();
    expect([kept.disclosureMode, kept.disclosureUserIds, shown.disclosureUserIds]).toEqual([
      'selected',
      ['p2'],
      ['p2'],
    ]);
    expect(choose().name).toBe('☑ p2');

    choose().action!();
    expect([kept.disclosureUserIds, shown.disclosureUserIds]).toEqual([[], []]);
  });

  it('passes over every one the rules keep from this seat', () => {
    const mine = foe('gm', 'p1');
    const theirs = foe('gm', 'p2');
    const rules = {
      canEdit: (object: DisclosableObject) => object === mine,
      canSetOwner: (object: DisclosableObject) => object === mine,
      canSetOwnerTo: (object: DisclosableObject) => object === mine,
    };

    const menu = buildBulkDisclosureContextMenu([mine, theirs], t, rules);
    subOf(menu, 'feature.disclosure.label', 'feature.disclosure.all').action!();
    subOf(menu, 'feature.disclosure.owner', 'feature.disclosure.ownerNone').action!();

    expect([mine.disclosureMode, mine.owner, theirs.disclosureMode, theirs.owner]).toEqual(['all', '', 'gm', 'p2']);
  });

  it('hands every one to the seat chosen, and clears a die through what it is given', () => {
    withPlayers('p2');
    const piece = foe('all', 'p2');
    const die = foe('all', 'p2');
    const shownWithItsFace = vi.fn();
    const clearOwnerOf = (object: DisclosableObject) => (object === die ? shownWithItsFace : undefined);

    const menu = buildBulkDisclosureContextMenu([piece, die], t, everything, clearOwnerOf);
    expect(find(menu, 'feature.disclosure.owner')!.subActions!.map((entry) => entry.name)).toEqual([
      '☐ feature.disclosure.ownerNone',
      '☐ gm',
      '☑ p2',
    ]);
    subOf(menu, 'feature.disclosure.owner', 'feature.disclosure.ownerNone').action!();

    expect([piece.owner, die.owner]).toEqual(['', 'p2']);
    expect(shownWithItsFace).toHaveBeenCalledOnce();
  });

  it('shows greyed the owner some hold but none may be handed to, and leaves out one none may be handed to nor hold', () => {
    const rules = {
      ...everything,
      canSetOwnerTo: (_: DisclosableObject, userId: string) => userId !== '' && userId !== 'gm',
    };

    const owner = find(
      buildBulkDisclosureContextMenu([foe('all', ''), foe('all', 'p2')], t, rules),
      'feature.disclosure.owner'
    );

    expect(owner!.subActions!.map((entry) => [entry.name, (entry as { enabled?: boolean }).enabled])).toEqual([
      ['■ feature.disclosure.ownerNone', false],
    ]);
  });

  it('says nobody is there to choose where no player is connected, and offers nothing where the rules allow nothing', () => {
    withPlayers();
    const chosen = subOf(
      buildBulkDisclosureContextMenu([foe()], t, everything),
      'feature.disclosure.label',
      'feature.disclosure.selected'
    ).subActions!;

    expect(chosen.map((entry) => [entry.name, (entry as { enabled?: boolean }).enabled])).toEqual([
      ['feature.disclosure.noPlayers', false],
    ]);
    expect(
      buildBulkDisclosureContextMenu([foe()], t, {
        canEdit: () => false,
        canSetOwner: () => false,
        canSetOwnerTo: () => false,
      })
    ).toEqual([]);
  });
});
