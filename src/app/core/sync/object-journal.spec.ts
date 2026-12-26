import { networkMessage$ } from '@axe/core/network/network-messaging';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { markForChanged } from '@axe/core/sync/object-event-extension';
import { amendStep, attributeField, JournalRules, ObjectJournal, ObjectStep } from '@axe/core/sync/object-journal';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';

@SyncObject('journal-piece')
class Piece extends ObjectNode {
  @SyncVar() place: { x: number; y: number; on?: string } = { x: 0, y: 0 };
  @SyncVar() height: number = 0;
  @SyncVar() label: string = '';
  @SyncVar() stacking: number = 0;
  @SyncVar() role!: string;
}

@SyncObject('journal-other')
class Untracked extends ObjectNode {
  @SyncVar() label: string = '';
}

const RULES: JournalRules = {
  aliases: new Set(['journal-piece', 'node']),
  inPlace: { aliases: ['journal-piece'], fields: [attributeField('place')] },
  incidental: new Set([attributeField('stacking')]),
  together: [[attributeField('place'), attributeField('height')]],
};

describe('ObjectJournal', () => {
  const store = ObjectStore.instance;
  let journal: ObjectJournal;

  beforeEach(() => {
    journal = new ObjectJournal(RULES);
  });

  afterEach(() => {
    journal.destroy();
  });

  function piece(identifier: string, label = identifier): Piece {
    const made = new Piece(identifier);
    made.initialize();
    made.label = label;
    return made;
  }

  function keep(work: () => void): ObjectStep {
    const recording = journal.begin();
    work();
    const step = journal.finish(recording);
    if (!step) throw new Error('nothing was kept');
    return step;
  }

  /** What another seat made of an object, taken in as it arrives. */
  function changeElsewhere(object: GameObject, data: Record<string, unknown>): void {
    const context = object.toContext();
    context.majorVersion += 1;
    Object.assign(object instanceof Piece ? (context.syncData['attributes'] as object) : context.syncData, data);
    object.apply(context);
    markForChanged(object, 'another-peer');
  }

  async function told(): Promise<void> {
    await Promise.resolve();
  }

  it('hears of nothing while nothing is recorded', () => {
    const one = piece('one');
    expect(GameObject.watcher).toBeNull();
    const recording = journal.begin();
    expect(GameObject.watcher).toBe(journal);
    journal.finish(recording);
    expect(GameObject.watcher).toBeNull();
    expect(one.label).toBe('one');
  });

  it('answers nothing for a recording in which nothing changed', () => {
    const one = piece('one');
    const recording = journal.begin();
    one.label = 'two';
    one.label = 'one';
    one.update();
    expect(journal.finish(recording)).toBeNull();
  });

  it('puts back a field assigned and one changed in place, and does both again', () => {
    const one = piece('one');
    const step = keep(() => {
      one.label = 'two';
      one.place.x = 50;
      one.height = 10;
    });
    const undone = journal.revert(step, 'undo');
    expect(undone).toMatchObject({ done: 1, left: 0 });
    expect([one.label, one.place.x, one.height]).toEqual(['one', 0, 0]);
    journal.revert(undone.step, 'redo');
    expect([one.label, one.place.x, one.height]).toEqual(['two', 50, 10]);
  });

  it('puts back an attribute, taking away one that was not there', () => {
    const one = piece('one');
    const step = keep(() => {
      one.role = 'guard';
      one.setAttribute('name', 'n');
      one.removeAttribute('name');
    });
    expect([...step.changes[0].fields.keys()]).toEqual([attributeField('role')]);
    journal.revert(step, 'undo');
    expect('role' in (one.toContext().syncData['attributes'] as object)).toBe(false);
  });

  it('sends what it puts back as one change of each object', () => {
    const one = piece('one');
    const step = keep(() => {
      one.label = 'two';
      one.height = 10;
    });
    const before = one.majorVersion;
    journal.revert(step, 'undo');
    expect(one.majorVersion).toBe(before + 1);
  });

  it('leaves what somebody changed since, and what goes together with it, and puts the rest back', () => {
    const one = piece('one');
    const step = keep(() => {
      one.label = 'two';
      one.place.x = 50;
      one.height = 10;
    });
    changeElsewhere(one, { place: { x: 200, y: 0 } });
    const undone = journal.revert(step, 'undo');
    expect(undone.left).toBe(1);
    expect([one.label, one.place.x, one.height]).toEqual(['one', 200, 10]);
  });

  it('keeps nothing of a move made elsewhere while it records', () => {
    const one = piece('one');
    const two = piece('two');
    const step = keep(() => {
      changeElsewhere(two, { place: { x: 300, y: 0 } });
      one.place.x = 50;
      one.update();
    });
    expect(step.changes.map((change) => change.identifier)).toEqual(['one']);
  });

  it('leaves what the guard refuses', () => {
    const one = piece('one');
    const step = keep(() => (one.label = 'two'));
    expect(journal.revert(step, 'undo', () => false)).toMatchObject({ done: 0, left: 1 });
    expect(one.label).toBe('two');
  });

  it('keeps neither kinds it does not track nor fields that only follow', () => {
    const one = piece('one');
    const other = new Untracked('other');
    other.initialize();
    const recording = journal.begin();
    other.label = 'x';
    one.stacking = 4;
    expect(journal.finish(recording)).toBeNull();
  });

  it('brings a deleted object back under its own name with what was beneath it, and tells the room', () => {
    const board = piece('board');
    const one = piece('one');
    const part = new ObjectNode('part');
    part.initialize();
    part.value = 7;
    board.appendChild(one);
    one.appendChild(part);
    one.place.x = 50;
    one.update();
    const version = one.majorVersion;
    const step = keep(() => {
      one.label = 'last words';
      one.destroy();
    });
    expect(store.get('one')).toBeNull();

    const sent: string[] = [];
    const stop = networkMessage$.subscribe((message) => sent.push(message.eventName));
    journal.revert(step, 'undo');
    stop();
    const back = store.get<Piece>('one')!;
    expect(back).not.toBe(one);
    expect([back.label, back.place.x, back.parent, back.children[0].value]).toEqual(['one', 50, board, 7]);
    expect(board.children).toContain(back);
    expect(back.majorVersion).toBeGreaterThan(version);
    expect(store.isDeleted('one')).toBe(false);
  });

  it('deletes it again, and brings it back again', () => {
    const one = piece('one');
    const part = new ObjectNode('part');
    part.initialize();
    one.appendChild(part);
    const undone = journal.revert(
      keep(() => one.destroy()),
      'undo'
    );
    const redone = journal.revert(undone.step, 'redo');
    expect([store.get('one'), store.get('part')]).toEqual([null, null]);
    journal.revert(redone.step, 'undo');
    expect(store.get<Piece>('one')!.children.map((child) => child.identifier)).toEqual(['part']);
  });

  it('leaves out one whose parent has gone since', () => {
    const board = piece('board');
    const one = piece('one');
    board.appendChild(one);
    const step = keep(() => one.destroy());
    board.destroy();
    expect(journal.revert(step, 'undo')).toMatchObject({ done: 0, left: 1 });
    expect(store.get('one')).toBeNull();
  });

  it('takes away what was made, with what is beneath it now, and makes it again as it last was', () => {
    let made!: Piece;
    const step = keep(() => {
      made = piece('made');
      made.place.x = 50;
    });
    const later = new ObjectNode('later');
    later.initialize();
    made.appendChild(later);
    const undone = journal.revert(step, 'undo');
    expect(undone).toMatchObject({ done: 1, left: 0 });
    expect([store.get('made'), store.get('later')]).toEqual([null, null]);
    journal.revert(undone.step, 'redo');
    expect(store.get<Piece>('made')!.children.map((child) => child.identifier)).toEqual(['later']);
    expect(store.get<Piece>('made')!.place.x).toBe(50);
  });

  it('leaves what was made once somebody else has changed it or anything beneath it', async () => {
    const step = keep(() => {
      const made = piece('made');
      const part = new ObjectNode('part');
      part.initialize();
      made.appendChild(part);
    });
    await told();
    changeElsewhere(store.get('part')!, { value: 'theirs' });
    await told();
    expect(journal.revert(step, 'undo')).toMatchObject({ done: 0, left: 1 });
    expect(store.get('made')).not.toBeNull();
  });

  it('counts what it deleted that could not be made again as lost, and keeps none of it', () => {
    journal.destroy();
    journal = new ObjectJournal({ ...RULES, canMakeAgain: (object) => object.identifier !== 'veiled' });
    piece('veiled');
    piece('plain');
    const step = keep(() => {
      store.get('veiled')!.destroy();
      store.get('plain')!.destroy();
    });
    expect([step.lost, step.deleted.map((context) => context.identifier)]).toEqual([1, ['plain']]);
    expect(journal.revert(step, 'undo')).toMatchObject({ done: 1, left: 1 });
    expect([store.get('veiled'), store.get('plain')?.identifier]).toEqual([null, 'plain']);
  });

  it('keeps nothing of what was both made and deleted in it', () => {
    const recording = journal.begin();
    piece('passing').destroy();
    expect(journal.finish(recording)).toBeNull();
  });

  it('puts children moved into something made back before taking that away', () => {
    const one = piece('one');
    const two = piece('two');
    const step = keep(() => {
      const bundle = piece('bundle');
      bundle.appendChild(one);
      bundle.appendChild(two);
    });
    journal.revert(step, 'undo');
    expect(store.get('bundle')).toBeNull();
    expect([store.get('one'), store.get('two')]).toEqual([one, two]);
    expect([one.parentIsAssigned, two.parentIsAssigned]).toEqual([false, false]);
  });

  it('puts children moved out of something deleted back into it', () => {
    const bundle = piece('bundle');
    const one = piece('one');
    bundle.appendChild(one);
    const step = keep(() => {
      bundle.removeChild(one);
      bundle.destroy();
    });
    journal.revert(step, 'undo');
    expect(store.get<Piece>('bundle')!.children).toEqual([one]);
  });

  describe('recordings within one another', () => {
    it('keeps what the inner one did out of the outer one, each going back on its own', () => {
      const one = piece('one');
      const outer = journal.begin();
      one.place.x = 50;
      one.height = 5;
      one.update();
      const inner = journal.begin();
      one.place.x = 400;
      one.height = 3;
      one.update();
      const second = journal.finish(inner)!;
      const first = journal.finish(outer)!;

      journal.revert(second, 'undo');
      expect([one.place.x, one.height]).toEqual([50, 5]);
      journal.revert(first, 'undo');
      expect([one.place.x, one.height]).toEqual([0, 0]);
    });

    it('goes on with the outer one for what the inner one only touched', () => {
      const one = piece('one');
      const outer = journal.begin();
      one.place.x = 50;
      one.update();
      const inner = journal.begin();
      one.label = 'sprung';
      expect(journal.finish(inner)!.changes[0].fields.has(attributeField('place'))).toBe(false);
      one.place.x = 60;
      one.update();
      const first = journal.finish(outer)!;
      expect(first.changes[0].fields.get(attributeField('place'))).toEqual({
        before: { x: 0, y: 0 },
        after: { x: 60, y: 0 },
      });
    });

    it('finds what the inner one moved in place where that left it, once it changes that itself', () => {
      const one = piece('one');
      const outer = journal.begin();
      const inner = journal.begin();
      one.place.x = 400;
      one.update();
      journal.finish(inner);
      one.place.x = 450;
      one.update();
      journal.revert(journal.finish(outer)!, 'undo');
      expect(one.place.x).toBe(400);
    });

    it('does not keep what is done in one that discards, nor puts back over it', () => {
      const one = piece('one');
      const outer = journal.begin();
      one.label = 'two';
      const quiet = journal.begin({ discards: true });
      one.label = 'thrown';
      expect(journal.finish(quiet)).toBeNull();
      const step = journal.finish(outer)!;
      expect(journal.revert(step, 'undo')).toMatchObject({ done: 0, left: 1 });
      expect(one.label).toBe('thrown');
    });

    it('hears of one object alone in a recording of it, whatever is begun around it meanwhile', () => {
      const [walker, other] = [piece('walker'), piece('other')];
      const walk = journal.begin({ only: [walker] });
      walker.place.x = 50;
      walker.update();
      const hand = journal.begin({ beneath: true });
      walker.place.x = 100;
      walker.update();
      other.place.x = 30;
      other.update();
      const made = piece('made');
      const step = journal.finish(hand)!;
      walker.place.x = 150;
      walker.update();
      const walked = journal.finish(walk)!;

      expect(walked.changes.map(({ identifier }) => identifier)).toEqual(['walker']);
      expect(walked.added).toEqual([]);
      journal.revert(step, 'undo');
      expect([walker.place.x, other.place.x, store.get(made.identifier)]).toEqual([150, 0, null]);
      journal.revert(walked, 'undo');
      expect(walker.place.x).toBe(0);
    });

    it('takes what comes of a walk into the recording of the walker, as it stood just before', () => {
      const [walker, rider, other] = [piece('walker'), piece('rider'), piece('other')];
      const walk = journal.begin({ only: [walker] });
      const hand = journal.begin({ beneath: true });
      rider.place.x = 20;
      rider.update();
      journal.within(walk, () => {
        rider.place.x = 70;
        rider.update();
      });
      other.label = 'after';
      const step = journal.finish(hand)!;
      const walked = journal.finish(walk)!;

      expect(walked.changes.map(({ identifier }) => identifier)).toEqual(['rider']);
      journal.revert(walked, 'undo');
      expect([rider.place.x, other.label]).toEqual([20, 'after']);
      journal.revert(step, 'undo');
      expect([rider.place.x, other.label]).toEqual([0, 'other']);
    });

    it('brings back what the inner one deleted as the outer one left it', () => {
      const one = piece('one');
      const outer = journal.begin();
      one.label = 'two';
      const inner = journal.begin();
      one.destroy();
      const second = journal.finish(inner)!;
      const first = journal.finish(outer)!;
      journal.revert(second, 'undo');
      expect(store.get<Piece>('one')!.label).toBe('two');
      journal.revert(first, 'undo');
      expect(store.get<Piece>('one')!.label).toBe('one');
    });
  });

  describe('putting in order what was done', () => {
    function moved(object: Piece, x: number): void {
      object.place.x = x;
      object.update();
    }

    it('has a step go back from where what it left was put, and come again to there', () => {
      const [one, other] = [piece('one'), piece('other')];
      const step = keep(() => moved(one, 50));
      const tidied = journal.aside(() => {
        moved(one, 60);
        moved(other, 70);
      })!;
      const amended = amendStep(step, 'undo', tidied);
      journal.revert(amended, 'undo');
      expect([one.place.x, other.place.x]).toEqual([0, 70]);
      journal.revert(amended, 'redo');
      expect(one.place.x).toBe(60);
    });

    it('has a step taken back be made again from where it was put meanwhile', () => {
      const one = piece('one');
      const step = keep(() => moved(one, 50));
      journal.revert(step, 'undo');
      const amended = amendStep(
        step,
        'redo',
        journal.aside(() => moved(one, 10))!
      );
      journal.revert(amended, 'redo');
      expect(one.place.x).toBe(50);
      journal.revert(amended, 'undo');
      expect(one.place.x).toBe(10);
    });

    it('leaves a step whose values had changed before they were put in order', () => {
      const one = piece('one');
      const step = keep(() => moved(one, 50));
      moved(one, 80);
      const amended = amendStep(
        step,
        'undo',
        journal.aside(() => moved(one, 60))!
      );
      expect(journal.revert(amended, 'undo')).toMatchObject({ done: 0, left: 1 });
    });

    it('is part of a recording under way only for what that had changed', () => {
      const [one, other] = [piece('one'), piece('other')];
      const recording = journal.begin();
      moved(one, 50);
      journal.aside(() => {
        moved(one, 60);
        moved(other, 70);
      });
      const step = journal.finish(recording)!;
      expect(step.changes.map(({ identifier }) => identifier)).toEqual(['one']);
      journal.revert(step, 'undo');
      expect([one.place.x, other.place.x]).toEqual([0, 70]);
    });
  });
});
