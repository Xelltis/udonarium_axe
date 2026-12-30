import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** What takes a press of the pointer and no key, by the template and what the press does, each with why it may. */
const PRESSED_OTHERWISE: Readonly<Record<string, readonly string[]>> = {
  // A cover beside what it covers: Escape, or the button that opened it, puts that away as well.
  'bottom-sheet': ['onBackdrop($event)'],
  'element-template-menu': ['open.set(false)'],
  'heading-icon-picker': ['open.set(false)'],
  'judgement-candidates-modal': ['onClose()'],
  'map-editor-panel': ['fileMenuOpen.set(false)', 'shownMenuOpen.set(false)'],
  'mobile-shell': ['toggleMenu()'],
  modal: ['clickBackground($event)'],
  'overview-panel': ['chanageImageView(false)', 'toggleGapTableColumn(dataElm, column, $event)'],
  'replay-workspace': ['isChooserOpen.set(false)'],
  'white-board-editor': ["drawer.set('none')"],
  // The room between the tiles, which lets go of those chosen as Escape does.
  'portrait-arranger': ['pressBeside($event)'],
  // The table and what is played over it, worked with the keys of the table and of the scene.
  'battle-cut-in-overlay': ['pressStage()'],
  'first-person-view': ['pressView($event)', 'clickPiece(piece.id)', 'clickPart(part.id, $event)'],
  'game-character': ['label.part && aimAtPart(label.identifier, $event)'],
  terrain: ['onBlockClick($event)'],
  'visual-novel-overlay': ['onMessageClick()'],
  // A row whose own button, box or field inside does the same.
  'docked-tool-head': ['pressName()'],
  'file-storage': ['imgBlockClick(file.identifier, $event)', 'onSelectedFile(file)'],
  'game-data-element-table-view': ['toggleGapTableColumn(column, $event)'],
  'image-picker-tile': ['pick.emit()'],
  'peer-menu': ['changeIcon()'],
  'peer-pick-list': ['toggle(row.peerId)'],
  'remote-controller': ['targetBlockClick(gameObject)'],
  'visual-novel-backlog': [
    'editingIdentifier() === entry.message.identifier ? null : jumpTo(entry.message.identifier)',
  ],
  // A list the arrows go along, from the field or the list that has the keyboard.
  'chat-palette-column': ['pickSearchResult(result, $event)'],
  'chat-pick-list': ['pick(item.row)', 'tick(item.row, $event)'],
  'feature-search': ['activate(item)'],
  'replay-entry-list': ['press(row, $event)'],
};

const NATIVE = new Set(['a', 'button', 'canvas', 'input', 'label', 'option', 'select', 'summary', 'textarea']);

function templatesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return templatesUnder(path);
    return path.endsWith('.html') ? [path] : [];
  });
}

/** What a template lets be pressed that no key stops at, by what the press does. */
function pointerOnlyIn(source: string): string[] {
  return [...source.matchAll(/<([a-z][\w-]*)\b(?:[^>"]|"[^"]*")*>/g)].flatMap(([tag, name]) => {
    const press = /\(click\)="([^"]*)"/.exec(tag)?.[1].replace(/\s+/g, ' ').trim();
    if (press === undefined || press === '$event.stopPropagation()' || NATIVE.has(name)) return [];
    return /\btabindex\b|appKeyPress/.test(tag) ? [] : [press];
  });
}

describe('what a pointer can press', () => {
  const nameOf = (path: string) =>
    path
      .split(/[\\/]/)
      .at(-1)!
      .replace(/(\.component)?\.html$/, '');

  it('is seen where a key can press it as well: a button, one with a stop for Tab, or one marked for it', () => {
    expect(pointerOnlyIn('<button (click)="go()">Go</button><li appKeyPress (click)="go()">Go</li>')).toEqual([]);
    expect(pointerOnlyIn('<div [attr.tabindex]="0" (click)="go()"></div>')).toEqual([]);
    expect(pointerOnlyIn('<div (click)="$event.stopPropagation()"></div>')).toEqual([]);
    expect(pointerOnlyIn('<div role="button" (click)="go(1 > 0)">Go</div>')).toEqual(['go(1 > 0)']);
  });

  it('can be pressed with a key in every template, or in another way that is told here', () => {
    const left = templatesUnder('src/app').flatMap((path) =>
      pointerOnlyIn(readFileSync(path, 'utf8'))
        .filter((press) => !PRESSED_OTHERWISE[nameOf(path)]?.includes(press))
        .map((press) => `${path}: ${press}`)
    );

    expect(left).toEqual([]);
  });

  it('tells here only of what is still there', () => {
    const held = new Map(templatesUnder('src/app').map((path) => [nameOf(path), readFileSync(path, 'utf8')]));
    const gone = Object.entries(PRESSED_OTHERWISE).flatMap(([name, presses]) =>
      presses
        .filter((press) => !pointerOnlyIn(held.get(name) ?? '').includes(press))
        .map((press) => `${name}: ${press}`)
    );

    expect(gone).toEqual([]);
  });
});
