import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';

function sourcesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) return sourcesUnder(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

/** The text from an opening bracket to the one that closes it, strings and comments read past roughly. */
function bracketed(text: string, open: number): string {
  let depth = 0;
  for (let at = open; at < text.length; at++) {
    const char = text[at];
    if (char === '(' || char === '{' || char === '[') depth++;
    else if (char === ')' || char === '}' || char === ']') depth--;
    if (depth === 0) return text.slice(open, at + 1);
  }
  return text.slice(open);
}

/** How many arguments a call's bracketed text holds, counting the commas at its own depth. */
function argumentCount(call: string): number {
  const inner = call.slice(1, -1).trim();
  if (inner.length === 0) return 0;
  let depth = 0;
  let count = 1;
  for (const char of inner) {
    if (char === '(' || char === '{' || char === '[') depth++;
    else if (char === ')' || char === '}' || char === ']') depth--;
    else if (char === ',' && depth === 0) count++;
  }
  return inner.endsWith(',') ? count - 1 : count;
}

const MEMBER =
  /^(?: {2}(?:(?:private|protected|public|static|async|override|readonly) )*|(?:export )?(?:async )?function )(\w+)\s*(?:<[^>]*>)?\(/;

/** The class members and functions of a file, by name, each with its text up to the next one. */
function membersOf(text: string): Map<string, { start: number; text: string }> {
  const lines = text.split('\n');
  const starts: { name: string; start: number }[] = [];
  let offset = 0;
  for (const line of lines) {
    const found = MEMBER.exec(line);
    if (found) starts.push({ name: found[1], start: offset });
    offset += line.length + 1;
  }
  return new Map(
    starts.map(({ name, start }, index) => [
      name,
      { start, text: text.slice(start, starts[index + 1]?.start ?? text.length) },
    ])
  );
}

/** Whether a member says what its panel is about, itself or through a member of the file it calls. */
function declaresAbout(member: string, members: Map<string, { text: string }>): boolean {
  if (/\babout\b/.test(member)) return true;
  return [...member.matchAll(/this\.(\w+)\(/g)].some(([, name]) => /\babout:/.test(members.get(name)?.text ?? ''));
}

/**
 * Every place the app opens a panel and hands what it opened something to show, named by its file and
 * the member it is opened from, that says nothing of what the panel is about.
 */
function panelsHandedWithoutAbout(): string[] {
  const found: string[] = [];
  for (const file of sourcesUnder('src/app')) {
    if (file.startsWith('src/app/testing/') || file === 'src/app/application/ui/panel.service.ts') continue;
    const text = readFileSync(file, 'utf-8');
    const receivers = [...text.matchAll(/(\w+)(?:: PanelService\b| = inject\(PanelService\))/g)].map(
      ([, name]) => name
    );
    if (receivers.length === 0) continue;
    const members = membersOf(text);
    const calls = new RegExp(`\\b(${receivers.join('|')})\\.(open|openLazy)(?:<[^()]*>)?\\(`, 'g');
    for (const call of text.matchAll(calls)) {
      const opensAt = call.index + call[0].length - 1;
      const args = bracketed(text, opensAt);
      const lineStart = text.lastIndexOf('\n', call.index) + 1;
      const kept = /(?:const \w+ =|return)\s*(?:this\.)?$/.test(text.slice(lineStart, call.index).trim());
      const hands = call[2] === 'openLazy' ? argumentCount(args) >= 3 : kept;
      if (!hands) continue;
      const member = [...members].filter(([, { start }]) => start <= call.index).pop();
      const name = member?.[0] ?? '?';
      const reach = member ? text.slice(member[1].start, opensAt + args.length) : args;
      if (!declaresAbout(reach, members)) found.push(`${file.replace('src/app/', '')}#${name}`);
    }
  }
  return [...new Set(found)].sort();
}

/**
 * The panels opened and handed something that are about nothing a seat could lose sight of, each
 * with why. Everything else handed a thing of the room says so with `about`, which withdraws the
 * panel from a seat that may no longer know of the thing.
 */
const ABOUT_NOTHING_TO_LOSE: Readonly<Record<string, string>> = {
  'features/alarm/alarm-event-handler.service.ts#openAlarmPanel': 'a title and a time',
  'features/chat/chat-input/chat-input-dicebot.ts#showHelp': 'the help text of a dice bot',
  'features/chat/chat-offer/open-chat-offer.ts#openChatOffer': 'a line of the chat handing a setting round',
  'features/chat/chat-stream/chat-stream-panel.service.ts#toggle': 'a chat tab, which is not on the table',
  'features/chat/chat-tab-setting/chat-tab-setting.component.ts#openLogPreview': 'the log of chat tabs',
  'features/chat/chat-window/chat-window.component.ts#showChatSetting': 'a chat tab',
  'features/chat/chat-window/chat-window.component.ts#showTabSetting': 'a chat tab',
  'features/chat/chat-window/chat-window.component.ts#showVoteMenu': 'a chat tab a vote is put in',
  'features/effect/effect-library-panel/effect-library-panel.component.ts#openEditor': 'an effect preset',
  'features/extensions/extensions-panel/extensions-panel.component.ts#start': 'an extension on the reader’s own shelf',
  'features/gm-object-list/game-object-list-panel.component.ts#openBulkVision':
    'the vision of many pieces at once, on a panel for the master alone',
  'features/hotbar/hotbar-bar/hotbar-bar.component.ts#edit': 'a slot of the seat’s own hotbar',
  'features/inventory/game-object-inventory/game-object-inventory.component.ts#toggleEdit':
    'the filter of an inventory',
  'features/media/cut-in-event-handler.service.ts#openCutInPanelWith':
    'a cut-in played to the room, which closes by itself as it ends',
  'features/media/cut-in-event-handler.service.ts#openSingleCutInPanel':
    'a cut-in played to the room, which closes by itself as it ends',
  'features/panels/room-panel.service.ts#openFrom': 'a panel of the room, opened by its name',
  'ui/components/image-editor/image-edit-queue.service.ts#openEditor': 'a picture being put in',
};

describe('the panels about something a seat may lose sight of', () => {
  it('say what they are about wherever they are opened and handed it, or are named as about nothing', () => {
    expect(panelsHandedWithoutAbout()).toEqual(Object.keys(ABOUT_NOTHING_TO_LOSE).sort());
  });
});

/**
 * Every place content of a panel or a sheet writes, as it goes, what was left half done, named by
 * its file, that does not first ask whether its window was withdrawn.
 */
function writesAsItGoesUnasked(): string[] {
  const found: string[] = [];
  for (const file of sourcesUnder('src/app/features')) {
    const text = readFileSync(file, 'utf-8');
    for (const call of text.matchAll(/onDestroy\(/g)) {
      const callback = bracketed(text, call.index + call[0].length - 1);
      if (!/\b(?:commit\w*|flush\w*|toggleEditMode|write\w*)\(/.test(callback)) continue;
      if (!/[wW]ithdrawn/.test(callback)) found.push(file.replace('src/app/', ''));
    }
  }
  return [...new Set(found)].sort();
}

/** The content that writes as it goes about nothing a seat could lose sight of, each with why. */
const WRITES_NOTHING_TO_LOSE: Readonly<Record<string, string>> = {
  'features/media/cut-in-editor/cut-in-scene-editor.component.ts': 'a cut-in, which is not on the table',
  'features/scenario-text/scenario-text-panel/scenario-text-panel.component.ts': 'the room’s scenario texts',
  'features/scene/scene-editor/scene-editor.component.ts': 'a scene of the room',
};

describe('the content that writes as it goes what was left half done', () => {
  it('asks first whether its window was withdrawn, or is named as about nothing to lose sight of', () => {
    expect(writesAsItGoesUnasked()).toEqual(Object.keys(WRITES_NOTHING_TO_LOSE).sort());
  });
});
