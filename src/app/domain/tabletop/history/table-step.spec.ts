import { ObjectJournal, type ObjectStep } from '@axe/core/sync/object-journal';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { DataElement } from '@axe/domain/data/data-element';
import { TABLE_JOURNAL_RULES } from '@axe/domain/tabletop/history/table-journal-rules';
import { summarizeTableStep } from '@axe/domain/tabletop/history/table-step';

describe('summarizeTableStep', () => {
  let journal: ObjectJournal;

  beforeEach(() => {
    journal = new ObjectJournal(TABLE_JOURNAL_RULES);
  });

  afterEach(() => {
    journal.destroy();
  });

  function keep(work: () => void): ObjectStep {
    const recording = journal.begin();
    work();
    const step = journal.finish(recording);
    if (!step) throw new Error('nothing was kept');
    return step;
  }

  function summaryOf(work: () => void) {
    const { kind, subject, count, number } = summarizeTableStep(keep(work));
    return { kind, name: subject?.name ?? null, count, number };
  }

  function piece(name: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.location = { name: 'table', x: 0, y: 0 };
    return character;
  }

  function hitPoints(character: GameCharacter): DataElement {
    return character.detailDataElement!.getFirstElementByName('HP')!;
  }

  it('calls a drag a move, however many went, and whatever height they came to', () => {
    const [one, two] = [piece('Alice'), piece('Bob')];
    const summary = summaryOf(() => {
      one.location.x = 50;
      one.posZ = 20;
      one.update();
      two.location = { name: 'table', x: 50, y: 0 };
    });
    expect(summary).toEqual({ kind: 'move', name: 'Alice', count: 2, number: null });
  });

  it('calls a change of height alone a move', () => {
    const one = piece('Alice');
    expect(summaryOf(() => (one.altitude = 3))).toMatchObject({ kind: 'move', name: 'Alice' });
  });

  it('calls turning a thing a turn', () => {
    const one = piece('Alice');
    expect(summaryOf(() => (one.rotate = 90))).toMatchObject({ kind: 'turn', name: 'Alice' });
  });

  it('tells taking a thing off the table from putting it on and from deleting it', () => {
    const one = piece('Alice');
    expect(summaryOf(() => one.setLocation('common'))).toMatchObject({ kind: 'stow' });
    expect(summaryOf(() => one.setLocation('table'))).toMatchObject({ kind: 'place' });
    expect(summaryOf(() => one.setLocation('graveyard'))).toMatchObject({ kind: 'delete' });
  });

  it('names what it deleted by the name it had on its sheet', () => {
    const one = piece('Alice');
    expect(summaryOf(() => one.destroy())).toEqual({ kind: 'delete', name: 'Alice', count: 1, number: null });
  });

  it('names what it made', () => {
    expect(summaryOf(() => piece('Alice'))).toMatchObject({ kind: 'place', name: 'Alice', count: 1 });
  });

  it('gives the number a sheet was changed by', () => {
    const hp = hitPoints(piece('Alice'));
    const from = Number(hp.currentValue);
    expect(summaryOf(() => (hp.currentValue = from - 5))).toEqual({
      kind: 'value',
      name: 'Alice',
      count: 1,
      number: { name: 'HP', before: from, after: from - 5 },
    });
  });

  it('gives no number for a value that is words, nor for several at once', () => {
    const one = piece('Alice');
    const hp = hitPoints(one);
    expect(summaryOf(() => (hp.currentValue = 'fine'))).toMatchObject({ kind: 'value', number: null });
    expect(
      summaryOf(() => {
        hp.currentValue = 3;
        hp.value = 9;
      })
    ).toMatchObject({ kind: 'value', number: null });
  });

  it('tells a buff from a value, and a row of the sheet from both', () => {
    const one = piece('Alice');
    one.addBuffDataElement();
    expect(summaryOf(() => one.buffs.addRound('Haste', 'fast', 3))).toMatchObject({ kind: 'buff', name: 'Alice' });
    expect(summaryOf(() => (hitPoints(one).name = 'Life'))).toMatchObject({ kind: 'change', name: 'Alice' });
  });

  it('calls turning cards over, stacking them and breaking a stack up handling cards', () => {
    const cards = ['a', 'b'].map((name) => {
      const card = Card.create(name, 'front', 'back');
      card.location = { name: 'table', x: 0, y: 0 };
      return card;
    });
    expect(summaryOf(() => cards[0].faceDown())).toMatchObject({ kind: 'card' });
    let stack!: CardStack;
    expect(
      summaryOf(() => {
        stack = CardStack.create('deck');
        for (const card of cards) stack.putOnTop(card);
      })
    ).toMatchObject({ kind: 'card' });
    expect(
      summaryOf(() => {
        stack.drawCardAll();
        stack.destroy();
      })
    ).toMatchObject({ kind: 'card' });
  });

  it('keeps the name of a piece that hides it out of what is told, for the reader to be judged by', () => {
    const one = piece('Alice');
    one.hideName = true;
    one.owner = 'somebody';
    const { subject } = summarizeTableStep(keep(() => one.destroy()));
    expect(subject).toMatchObject({ name: 'Alice', hideName: true, owner: 'somebody' });
  });
});
