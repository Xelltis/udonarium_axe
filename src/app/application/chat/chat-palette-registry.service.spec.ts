import { ChatPaletteHandle, ChatPaletteRegistryService } from '@axe/application/chat/chat-palette-registry.service';

function handle(kind: ChatPaletteHandle['kind'] = 'palette', shows: readonly string[] = []): ChatPaletteHandle {
  return {
    kind,
    openPalette: vi.fn(() => true),
    showsPalette: (identifier) => shows.includes(identifier),
    goesAlong: () => shows.length > 0,
    putPaletteAway: vi.fn(),
    bringForward: vi.fn(),
  };
}

describe('ChatPaletteRegistryService', () => {
  let service: ChatPaletteRegistryService;

  beforeEach(() => (service = new ChatPaletteRegistryService()));

  it('makes the last one registered the active one', () => {
    const a = handle();
    const b = handle();

    expect(service.active()).toBeNull();
    service.register(a);
    expect(service.active()).toBe(a);
    service.register(b);
    expect(service.active()).toBe(b);
  });

  it('makes the one used last the active one, but none that has gone', () => {
    const a = handle();
    const b = handle();
    service.register(a);
    service.register(b);

    service.use(a);
    expect(service.active()).toBe(a);

    service.unregister(b);
    service.use(b);
    expect(service.active()).toBe(a);
  });

  it('falls back to the last of the rest when that one goes', () => {
    const a = handle();
    const b = handle();
    service.register(a);
    service.register(b);

    service.unregister(b);
    expect(service.active()).toBe(a);
    service.unregister(a);
    expect(service.active()).toBeNull();
  });

  it('tells the chat windows from the palettes let out of them, the one used last of each', () => {
    const chat = handle('chat');
    const other = handle('chat');
    const apart = handle('palette');
    for (const one of [chat, other, apart]) service.register(one);

    service.use(chat);

    expect(service.chat()).toBe(chat);
    expect(service.apart()).toBe(apart);
  });

  it('finds the window the palette of a piece is in view in, the one used last where several show it', () => {
    const chat = handle('chat', ['goblin']);
    const apart = handle('palette', ['goblin', 'golem']);
    service.register(apart);
    service.register(chat);

    expect(service.showing('goblin')).toBe(chat);
    expect(service.showing('golem')).toBe(apart);
    expect(service.showing('dragon')).toBeNull();
  });

  it('hands what the chat window closed last had out over once, and nothing of one closed with none', () => {
    const out = (...pieces: string[]) => ({ pieces, turnedTo: pieces.at(-1) ?? '', saidByAll: [] });
    expect(service.takeLeft()).toBeNull();

    service.leave(out('goblin'));
    service.leave(out('goblin', 'golem'));
    expect(service.takeLeft()).toEqual(out('goblin', 'golem'));
    expect(service.takeLeft()).toBeNull();

    service.leave(out('goblin'));
    service.leave(out());
    expect(service.takeLeft()).toBeNull();
  });

  it('finds the window that goes along with a piece chosen elsewhere, whichever was used last', () => {
    const apart = handle('palette', ['goblin']);
    service.register(handle('chat'));
    expect(service.goingAlong()).toBeNull();

    service.register(apart);
    service.register(handle('chat'));

    expect(service.goingAlong()).toBe(apart);
  });
});
