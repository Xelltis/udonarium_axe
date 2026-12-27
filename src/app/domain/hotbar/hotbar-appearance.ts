import { resolveBuffColor } from '@axe/domain/character/buff-appearance';
import { paletteLineFace } from '@axe/domain/chat/palette-line-face';
import { hasBattleChatToken, looksAskedIn, parseEffectChatToken } from '@axe/domain/effect/effect-chat-token';
import { HotbarSlotKind } from '@axe/domain/hotbar/hotbar-slot-kind';
import { menuCommandOf } from '@axe/domain/ui/menu-command';

const KIND_ICONS: Record<HotbarSlotKind, string> = {
  chat: 'chat_bubble',
  effect: 'auto_awesome',
  range: 'radar',
  diceDeploy: 'casino',
  diceRoll: 'autorenew',
  panel: 'article',
  menu: 'apps',
  focus: 'my_location',
  firstPerson: 'visibility',
  sound: 'volume_up',
  cutIn: 'slideshow',
  scene: 'theaters',
  prefill: 'edit_note',
  turn: 'skip_next',
  appearance: 'masks',
  group: 'playlist_play',
};

const KIND_COLORS: Record<HotbarSlotKind, string> = {
  chat: '#455a64',
  effect: '#6a1b9a',
  range: '#1565c0',
  diceDeploy: '#ef6c00',
  diceRoll: '#ef6c00',
  panel: '#455a64',
  menu: '#37474f',
  focus: '#1565c0',
  firstPerson: '#00695c',
  sound: '#ad1457',
  cutIn: '#ad1457',
  scene: '#4e342e',
  prefill: '#455a64',
  turn: '#ef6c00',
  appearance: '#00838f',
  group: '#6a1b9a',
};

const DICE_PATTERN = /\d*[dD]\d+/;

/**
 * The icon name a slot shows on the bar.
 *
 * An icon the reader chose wins, then the icon of what the slot points at (`resolvedIcon`, as a
 * menu slot wears its entry's). Otherwise each kind has its own, and a chat slot picks one
 * from its first line: a stand-in for `:` commands, magic for `&`, and for a token in 《》 the icon
 * of what does as it does: the effect slot's for an effect, the battle cut-in's own, as its menu
 * entry wears it, for `《vs》`, and the appearance slot's for a look on a piece's picture,
 * `《見た目:毒》`; then a die for a dice roll, and a speech bubble for anything else, a token asking a
 * model for a motion among them, which nothing else in the tool goes by an icon of.
 */
export function hotbarSlotIcon(kind: HotbarSlotKind, argument: string, icon = '', resolvedIcon = ''): string {
  const held = icon.trim();
  if (held.length > 0) return held;
  if (resolvedIcon.trim().length > 0) return resolvedIcon.trim();
  if (kind !== 'chat') return KIND_ICONS[kind];
  return chatMacroIcon(argument);
}

/** The colour a slot is drawn in: the one the reader chose when it resolves, or the colour of its kind. */
export function hotbarSlotColor(kind: HotbarSlotKind, color = ''): string {
  const resolved = resolveBuffColor(color);
  return resolved.length > 0 ? resolved : KIND_COLORS[kind];
}

/**
 * What a slot is called: the label the reader gave it, or what it points at (`resolvedName`, looked up as
 * it is drawn, so a rename shows through), or else its first line, by the name written after its command,
 * as a palette lists it (see `paletteLineFace`): slots whose lines open with dice are told apart by it.
 */
export function hotbarSlotLabel(argument: string, label = '', resolvedName = ''): string {
  const held = label.trim();
  if (held.length > 0) return held;
  if (resolvedName.trim().length > 0) return resolvedName.trim();
  const line = firstLine(argument);
  return paletteLineFace(line)?.name ?? line;
}

/**
 * What a line a slot says rolls or does, for it to be told beside what the slot is called: the command its
 * first line opens with, or the whole of that line under a label of the reader's own. Empty where that
 * would only say the name again.
 */
export function hotbarSlotFormula(argument: string, label = ''): string {
  const line = firstLine(argument);
  const formula = paletteLineFace(line)?.formula;
  if (formula) return formula;
  const held = label.trim();
  return held.length > 0 && held !== line ? line : '';
}

function firstLine(argument: string): string {
  for (const line of argument.split('\n')) {
    const held = line.trim();
    if (held.length > 0) return held;
  }
  return '';
}

function chatMacroIcon(argument: string): string {
  const text = firstLine(argument);
  if (text.startsWith(':')) return 'favorite';
  if (text.startsWith('&')) return 'auto_fix_high';
  if (parseEffectChatToken(text)) return KIND_ICONS.effect;
  if (hasBattleChatToken(text)) return menuCommandOf('battleCutIn')?.icon ?? KIND_ICONS.chat;
  if (looksAskedIn(text).length > 0) return KIND_ICONS.appearance;
  if (DICE_PATTERN.test(text)) return 'casino';
  return KIND_ICONS.chat;
}
