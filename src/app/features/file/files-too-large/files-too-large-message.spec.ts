import { filesTooLargeMessage } from '@axe/features/file/files-too-large/files-too-large-message';

describe('the message for files too large to take', () => {
  const t = (key: string, params?: Record<string, unknown>) =>
    params
      ? `${key.replace('feature.file.tooLarge.', '')}${JSON.stringify(params)}`
      : key.replace('feature.file.tooLarge.', '');
  const MB = 1024 * 1024;

  it('names the one file left out and how large its kind may be', () => {
    const message = filesTooLargeMessage([{ name: 'long.ogg', kind: 'audio', limitBytes: 10 * MB }], t);

    expect(message).toBe('one{"name":"long.ogg","count":0,"limits":"audioLimit{\\"mb\\":10}"}');
  });

  it('names the first of several, counts the rest, and gives each kind’s limit once', () => {
    const message = filesTooLargeMessage(
      [
        { name: 'long.ogg', kind: 'audio', limitBytes: 10 * MB },
        { name: 'huge.png', kind: 'image', limitBytes: 2 * MB },
        { name: 'longer.ogg', kind: 'audio', limitBytes: 10 * MB },
      ],
      t
    );

    expect(message).toBe(
      'many{"name":"long.ogg","count":2,"limits":"audioLimit{\\"mb\\":10}separatorimageLimit{\\"mb\\":2}"}'
    );
  });

  it('gives a model’s limit in triangles as well as in bytes', () => {
    const message = filesTooLargeMessage([{ name: 'dense.glb', kind: 'model', limitBytes: 10 * MB }], t);

    expect(message).toBe(
      'one{"name":"dense.glb","count":0,"limits":"modelLimit{\\"mb\\":10,\\"triangles\\":\\"200,000\\"}"}'
    );
  });

  it('says nothing for no files', () => {
    expect(filesTooLargeMessage([], t)).toBe('');
    expect(filesTooLargeMessage([], t, [])).toBe('');
  });

  it('counts the pictures from inside an archive made smaller to fit, one apart from several', () => {
    expect(filesTooLargeMessage([], t, ['scenery.png'])).toBe('shrunkOne{"count":1,"mb":2}');
    expect(filesTooLargeMessage([], t, ['a.png', 'b.png', 'c.png'])).toBe('shrunkMany{"count":3,"mb":2}');
  });

  it('says first how many were made smaller, then which were left out', () => {
    const message = filesTooLargeMessage([{ name: 'long.ogg', kind: 'audio', limitBytes: 10 * MB }], t, [
      'a.png',
      'b.png',
    ]);

    expect(message).toBe(
      'shrunkMany{"count":2,"mb":2}sentenceSeparatorone{"name":"long.ogg","count":0,"limits":"audioLimit{\\"mb\\":10}"}'
    );
  });

  it('names the first file nothing could be made of and counts the rest, after what was too large', () => {
    expect(filesTooLargeMessage([], t, [], ['room.zip'])).toBe('unreadOne{"name":"room.zip","count":0}');
    expect(
      filesTooLargeMessage([{ name: 'long.ogg', kind: 'audio', limitBytes: 10 * MB }], t, [], ['room.zip', 'notes.rtf'])
    ).toMatch(/^one\{.*\}sentenceSeparatorunreadMany\{"name":"room.zip","count":1\}$/);
  });
});
