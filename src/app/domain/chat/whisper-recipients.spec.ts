import {
  recipientsOf,
  sameRecipients,
  speakerOfName,
  toggleRecipient,
  whisperName,
  writeRecipients,
} from '@axe/domain/chat/whisper-recipients';

describe('whisper recipients', () => {
  it('reads nobody in a line to everyone, one recipient as one, and several apart by spaces', () => {
    expect(recipientsOf('')).toEqual([]);
    expect(recipientsOf(null)).toEqual([]);
    expect(recipientsOf(undefined)).toEqual([]);
    expect(recipientsOf('alice')).toEqual(['alice']);
    expect(recipientsOf(' alice  bob ')).toEqual(['alice', 'bob']);
  });

  it('writes each recipient once, leaving out those without an id', () => {
    expect(writeRecipients(['alice', '', 'bob', 'alice'])).toBe('alice bob');
    expect(writeRecipients([])).toBe('');
  });

  it('adds a recipient not chosen and takes off one that is, down to nobody', () => {
    expect(toggleRecipient('', 'alice')).toBe('alice');
    expect(toggleRecipient('alice', 'bob')).toBe('alice bob');
    expect(toggleRecipient('alice bob', 'alice')).toBe('bob');
    expect(toggleRecipient('bob', 'bob')).toBe('');
  });

  it('tells the same recipients in whatever order they were chosen', () => {
    expect(sameRecipients('alice bob', 'bob alice')).toBe(true);
    expect(sameRecipients('alice bob', 'alice')).toBe(false);
    expect(sameRecipients('alice', 'bob')).toBe(false);
    expect(sameRecipients('', '')).toBe(true);
  });

  it('names a whisper after everyone it is to', () => {
    expect(whisperName('ノア', ['アキラ', 'ミナ'])).toBe('ノア > アキラ、ミナ');
    expect(whisperName('ノア', [])).toBe('ノア');
    expect(speakerOfName('ノア > アキラ、ミナ')).toBe('ノア');
    expect(speakerOfName('ノア')).toBe('ノア');
  });
});
