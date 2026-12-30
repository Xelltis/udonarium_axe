import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { clamp } from '@axe/core/util/clamp';
import { chatColorSlotOf } from '@axe/domain/chat/chat-color';
import {
  ChatSoundSetting,
  clampChatSoundVolume,
  DEFAULT_CHAT_SOUND,
  DEFAULT_CHAT_SOUND_TYPE,
  isChatSoundType,
} from '@axe/domain/chat/chat-sound';
import { readRubyDisplay, RubyDisplay } from '@axe/domain/chat/ruby-display';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

export const CHAT_FONT_SIZE_DEFAULT = 13;
export const CHAT_FONT_SIZE_MIN = 10;
export const CHAT_FONT_SIZE_MAX = 24;

const TAB_PREFERENCE_LIMIT = 64;

export interface ChatDisplayPreferences {
  portraitHeight: number;
  isPortraitInWindow: boolean;
  isKeepPortraitOutWindow: boolean;
  simpleDispFlagTime: number;
  simpleDispFlagUserId: number;
}

export interface ChatTabPreferences {
  portraitDisplayFlag: number;
  chatSimpleDispFlag: number;
}

/** Whether a display setting is one answer for the room or an answer per tab. */
export type ChatSettingScope = 'all' | 'perTab';

export interface ChatScopedSetting {
  scope: ChatSettingScope;
  /** The answer used everywhere while the scope is 'all'. */
  all: number;
}

const DEFAULT_PORTRAIT: ChatScopedSetting = { scope: 'all', all: 1 };
const DEFAULT_SIMPLE: ChatScopedSetting = { scope: 'all', all: 0 };

/**
 * What a reader hears when somebody speaks, either once for the room or tab by tab.
 *
 * This is the reader's own ear, so it is never sent anywhere: two people at one table can
 * hear different things, or nothing at all.
 */
export interface ChatScopedSoundSetting {
  scope: ChatSettingScope;
  all: ChatSoundSetting;
  tabs: Record<string, ChatSoundSetting>;
}

const DEFAULT_SOUND: ChatScopedSoundSetting = { scope: 'all', all: DEFAULT_CHAT_SOUND, tabs: {} };

/** Whether lines are typed into the editor for a reader who has not chosen. */
const RICH_INPUT_BY_DEFAULT = true;

interface StoredChatPreferences {
  fontSize?: number;
  /** Whether the chat log says how a line was asked to be staged. Off unless asked for. */
  showVnEmoteBadge?: boolean;
  /** Whether a portrait hops as its speaker says a line with no motion asked. Kept only when turned off. */
  portraitHop?: false;
  /** Whether a chat window's title says how many lines the tab holds. Off unless asked for. */
  showMessageCount?: boolean;
  /** Whether lines are typed into the editor that draws them as they will look, or into a plain box. */
  richInput?: boolean;
  /** Whether chat palettes stand in the chat window; named after the place under its input they first stood in. Off unless asked for. */
  paletteUnderInput?: boolean;
  /** Whether chat palettes stand in a window of their own rather than in the chat window. */
  palettesApart?: boolean;
  /** How wide the palettes beside the log are, in px. */
  paletteWidth?: number;
  /** How high the strip of palettes under the table is, in px. */
  paletteStripHeight?: number;
  /** Whether lines in another language are shown in the reader's own under them. Off unless asked for. */
  translate?: boolean;
  colors?: string[];
  colorSlot?: number;
  display?: ChatDisplayPreferences;
  portrait?: ChatScopedSetting;
  simple?: ChatScopedSetting;
  sound?: ChatScopedSoundSetting;
  /** How this reader has ruby drawn; any part missing is the default. */
  ruby?: Partial<RubyDisplay>;
  /**
   * What each tab was set to, under the tab's name.
   *
   * A room loaded from a file makes its tabs afresh under new identifiers, and a reader's own
   * settings should not be lost with them. Two tabs of one name share an answer, which is a
   * fair trade for settings that survive the room being passed around.
   */
  tabs?: Record<string, ChatTabPreferences>;
}

@Injectable({ providedIn: 'root' })
export class ChatPreferencesService {
  private readonly document = inject(DOCUMENT);

  readonly autoFollowScroll = signal<boolean>(readAutoFollow());

  private readonly stored = signal<StoredChatPreferences>(readStored());

  readonly fontSize = computed(() => clampFontSize(this.stored().fontSize ?? CHAT_FONT_SIZE_DEFAULT));
  readonly colors = computed<readonly string[] | null>(() => this.stored().colors ?? null);

  /** Which of the three colours this reader speaks in as themselves, from 0. */
  readonly colorSlot = computed(() => chatColorSlotOf({ chatColorCode: [], chatColorSlot: this.stored().colorSlot }));
  readonly display = computed<ChatDisplayPreferences | null>(() => this.stored().display ?? null);
  readonly portrait = computed<ChatScopedSetting>(() => this.stored().portrait ?? DEFAULT_PORTRAIT);
  readonly simple = computed<ChatScopedSetting>(() => this.stored().simple ?? DEFAULT_SIMPLE);

  /**
   * Whether this reader ever answered at all.
   *
   * A tab's setting is shared with the room, so a reader with nothing of their own to say
   * must say nothing: joining with an empty store would otherwise write the defaults onto
   * every tab and hand them to everybody else.
   */
  readonly hasPortraitAnswer = computed(() => this.stored().portrait !== undefined);
  readonly hasSimpleAnswer = computed(() => this.stored().simple !== undefined);
  readonly sound = computed<ChatScopedSoundSetting>(() => this.stored().sound ?? DEFAULT_SOUND);

  /**
   * Whether a portrait hops once as its speaker says a line that asks for no motion of its own, in a
   * chat window's band, on the stage at the foot of the table and in novel mode.
   *
   * On by default, so a speaker is told at a glance; a reader who finds it busy turns it off, and it
   * stays off on this browser rather than for the room.
   */
  readonly portraitHop = computed(() => this.stored().portraitHop !== false);

  /**
   * Whether a line says which novel-mode expression it was sent with.
   *
   * Off by default: a serious scene reads worse for "ぶるぶる" standing beside it, and a log
   * kept for the table reads worse still. Somebody who wants to tell at a glance can turn it
   * on, and it stays on this browser rather than being handed to the room.
   */
  readonly showVnEmoteBadge = computed(() => this.stored().showVnEmoteBadge === true);

  /**
   * Whether a chat window says beside its title how many lines the tab it is showing holds.
   *
   * Off by default: a number that climbs all session is one more thing moving on a screen that
   * already has plenty. A table that counts its lines - a play-by-post, a log being checked
   * against another - can ask for it, and it stays on this browser.
   */
  readonly showMessageCount = computed(() => this.stored().showMessageCount === true);
  /**
   * Whether lines are typed into the editor that draws them as they will look, colours each syntax
   * and marks what will not work, rather than into a plain box. Kept in this browser only.
   */
  readonly richInput = computed(() => this.stored().richInput ?? RICH_INPUT_BY_DEFAULT);

  /**
   * Whether a chat window opens with chat palettes in it, for their lines to be pressed into its box: as
   * the one they were last brought into view in, or put away in, was left. An open one goes by its own.
   *
   * Off by default, as the room they take is the log's. Kept in this browser only.
   */
  readonly paletteShown = computed(() => this.stored().paletteUnderInput === true);

  /**
   * Whether this reader keeps chat palettes in a window of their own: set as they let them out of the
   * chat window, for the next one got out to stand there as well, and no longer once they put them back.
   */
  readonly palettesApart = computed(() => this.stored().palettesApart === true);

  /** How wide the palettes beside the log are, in px; null until this reader has drawn their edge. */
  readonly paletteWidth = computed<number | null>(() => this.stored().paletteWidth ?? null);

  /** How high the strip of palettes under the table is, in px; null until this reader has drawn its edge. */
  readonly paletteStripHeight = computed<number | null>(() => this.stored().paletteStripHeight ?? null);

  /**
   * Whether a line in another language is shown in this reader's own under it, turned by the browser itself.
   *
   * Off by default, as the browser fetches each language the first time it meets it. Kept in this browser only.
   */
  readonly translate = computed(() => this.stored().translate === true);

  /**
   * How this reader has ruby drawn: over its word or in brackets after it or not at all, over the
   * middle of the word or from its first letter, spread 1:2:1 or kept together, and how large.
   *
   * It is the reader's own eye, so it stays in this browser: one reader may have readings over the
   * words while the next has them in brackets.
   */
  readonly rubyDisplay = computed<RubyDisplay>(() => readRubyDisplay(this.stored().ruby));

  constructor() {
    effect(() => {
      const v = this.autoFollowScroll();
      writeLocal(STORAGE_KEYS.chatAutoFollow, v ? '1' : '0');
    });

    effect(() => {
      writeLocal(STORAGE_KEYS.chatPreferences, JSON.stringify(this.stored()));
    });

    effect(() => {
      this.document.documentElement.style.setProperty('--chat-font-size', `${this.fontSize()}px`);
    });

    AttachedDocuments.begin(this.document);
    const stopDressing = AttachedDocuments.onChange((documents) => dressRuby(documents, this.rubyDisplay()));
    inject(DestroyRef).onDestroy(stopDressing);
    effect(() => dressRuby(AttachedDocuments.all(), this.rubyDisplay()));
  }

  /** Changes how this reader has ruby drawn, part by part. */
  setRubyDisplay(change: Partial<RubyDisplay>): void {
    this.patch({ ruby: { ...this.rubyDisplay(), ...change } });
  }

  /** Whether the log scrolls to each new line as it arrives. Kept in this browser only. */
  setAutoFollowScroll(v: boolean): void {
    this.autoFollowScroll.set(v);
  }

  /** Has portraits hop as their speakers say a line with no motion asked, or stand still, for this reader. */
  setPortraitHop(v: boolean): void {
    this.patch({ portraitHop: v ? undefined : false });
  }

  /** Turns the novel-mode expression badge on lines on or off for this reader. */
  setShowVnEmoteBadge(v: boolean): void {
    this.patch({ showVnEmoteBadge: v });
  }

  /** Turns the line count beside a chat window's title on or off for this reader. */
  setShowMessageCount(v: boolean): void {
    this.patch({ showMessageCount: v });
  }

  /** Has lines typed into the editor that draws them as they will look, or into a plain box. */
  setRichInput(v: boolean): void {
    this.patch({ richInput: v });
  }

  /** Grows each time the reader has palettes stand in every chat window, or in none; see {@link setPaletteShown}. */
  readonly paletteShownInAll = signal(0);

  /** Has chat palettes stand in the chat windows, or not, those open among them; see {@link paletteShown}. */
  setPaletteShown(v: boolean): void {
    this.keepPaletteShown(v);
    this.paletteShownInAll.update((times) => times + 1);
  }

  /** Keeps whether a chat window was left with palettes in it, for the next one opened; see {@link paletteShown}. */
  keepPaletteShown(v: boolean): void {
    this.patch({ paletteUnderInput: v });
  }

  /** Has chat palettes stand in a window of their own, or in the chat window; see {@link palettesApart}. */
  setPalettesApart(v: boolean): void {
    this.patch({ palettesApart: v });
  }

  /** Keeps how wide the palettes beside the log were drawn; see {@link paletteWidth}. */
  setPaletteWidth(px: number): void {
    this.patch({ paletteWidth: Math.round(px) });
  }

  /** Keeps how high the strip of palettes under the table was drawn; see {@link paletteStripHeight}. */
  setPaletteStripHeight(px: number): void {
    this.patch({ paletteStripHeight: Math.round(px) });
  }

  /** Has lines in another language shown in this reader's own under them, or not; see {@link translate}. */
  setTranslate(v: boolean): void {
    this.patch({ translate: v });
  }

  /** Sets the chat text size, clamped to the allowed range; anything not a number falls back to the default. */
  setFontSize(v: number): void {
    this.patch({ fontSize: clampFontSize(v) });
  }

  /** Remembers the colours this reader speaks in, in this browser. */
  setColors(colors: readonly string[]): void {
    this.patch({ colors: colors.map((c) => String(c)) });
  }

  /** Remembers which of the three this reader speaks in as themselves, in this browser. */
  setColorSlot(colorSlot: number): void {
    this.patch({ colorSlot });
  }

  /** Remembers how the chat window lays out portraits and the short form of lines, in this browser. */
  setDisplay(display: ChatDisplayPreferences): void {
    this.patch({ display: { ...display } });
  }

  /**
   * Records whether portraits show, and whether that is one answer for the room or one per tab.
   *
   * Once this is set the reader counts as having answered; see `hasPortraitAnswer`.
   */
  setPortrait(setting: ChatScopedSetting): void {
    this.patch({ portrait: { ...setting } });
  }

  /**
   * Records whether lines show in their short form, and whether that is one answer or one per tab.
   *
   * Once this is set the reader counts as having answered; see `hasSimpleAnswer`.
   */
  setSimple(setting: ChatScopedSetting): void {
    this.patch({ simple: { ...setting } });
  }

  /** Replaces what this reader hears when a line arrives, for the room or tab by tab. Never sent anywhere. */
  setSound(setting: ChatScopedSoundSetting): void {
    this.patch({ sound: { scope: setting.scope, all: { ...setting.all }, tabs: { ...setting.tabs } } });
  }

  /** What a tab of this name is set to, falling back to the one answer for the room. */
  soundOfTab(name: string): ChatSoundSetting {
    const setting = this.sound();
    if (setting.scope === 'all') return setting.all;
    return setting.tabs[name] ?? setting.all;
  }

  /** Sets the sound for the tab of this name, which is only heard while the sound is set per tab. */
  setSoundOfTab(name: string, sound: ChatSoundSetting): void {
    const setting = this.sound();
    this.setSound({ ...setting, tabs: { ...setting.tabs, [name]: { ...sound } } });
  }

  /**
   * Tabs are remembered by name; see the note on the stored shape.
   *
   * They were once remembered by identifier, so an answer stored under one is taken as the
   * answer for the tab that still carries it, and written back under the name from then on.
   */
  tabPreferencesOf(name: string, identifier?: string): ChatTabPreferences | null {
    const tabs = this.stored().tabs;
    if (!tabs) return null;
    const byName = tabs[name];
    if (byName) return byName;
    const byIdentifier = identifier ? tabs[identifier] : undefined;
    if (!byIdentifier) return null;
    this.setTabPreferences(name, byIdentifier);
    return byIdentifier;
  }

  /**
   * Remembers a tab's portrait and short-form settings under its name.
   *
   * The most recently written tabs are kept and the oldest are dropped once there are more than 64.
   */
  setTabPreferences(name: string, preferences: ChatTabPreferences): void {
    this.stored.update((current) => {
      const tabs: Record<string, ChatTabPreferences> = { ...current.tabs };
      delete tabs[name];
      tabs[name] = { ...preferences };
      const keys = Object.keys(tabs);
      for (const stale of keys.slice(0, Math.max(0, keys.length - TAB_PREFERENCE_LIMIT))) delete tabs[stale];
      return { ...current, tabs };
    });
  }

  private patch(part: StoredChatPreferences): void {
    this.stored.update((current) => ({ ...current, ...part }));
  }
}

function clampFontSize(v: number): number {
  if (!Number.isFinite(v)) return CHAT_FONT_SIZE_DEFAULT;
  return clamp(Math.round(v), CHAT_FONT_SIZE_MIN, CHAT_FONT_SIZE_MAX);
}

function readAutoFollow(): boolean {
  const v = readLocal(STORAGE_KEYS.chatAutoFollow);
  return v == null ? true : v === '1';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readStored(): StoredChatPreferences {
  try {
    const raw = readLocal(STORAGE_KEYS.chatPreferences);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const source = parsed;
    const stored: StoredChatPreferences = {};
    if (typeof source['fontSize'] === 'number') stored.fontSize = clampFontSize(source['fontSize']);
    if (source['showVnEmoteBadge'] === true) stored.showVnEmoteBadge = true;
    if (source['portraitHop'] === false) stored.portraitHop = false;
    if (source['showMessageCount'] === true) stored.showMessageCount = true;
    if (typeof source['richInput'] === 'boolean') stored.richInput = source['richInput'];
    if (source['paletteUnderInput'] === true) stored.paletteUnderInput = true;
    if (source['palettesApart'] === true) stored.palettesApart = true;
    for (const size of ['paletteWidth', 'paletteStripHeight'] as const) {
      const px = source[size];
      if (typeof px === 'number' && px > 0) stored[size] = px;
    }
    if (source['translate'] === true) stored.translate = true;
    const colors = readColors(source['colors']);
    if (colors) stored.colors = colors;
    if (typeof source['colorSlot'] === 'number') stored.colorSlot = source['colorSlot'];
    const display = readDisplay(source['display']);
    if (display) stored.display = display;
    const tabs = readTabs(source['tabs']);
    if (tabs) stored.tabs = tabs;
    // A reader from before the scope was asked about kept an answer per tab, and meant it.
    // A reader who kept nothing at all is left with nothing, and writes on no tab.
    const portrait = readScoped(source['portrait']) ?? (stored.tabs ? { ...DEFAULT_PORTRAIT, scope: 'perTab' } : null);
    if (portrait) stored.portrait = portrait;
    const simple = readScoped(source['simple']) ?? (stored.tabs ? { ...DEFAULT_SIMPLE, scope: 'perTab' } : null);
    if (simple) stored.simple = simple;
    const sound = readScopedSound(source['sound']);
    if (sound) stored.sound = sound;
    if (source['ruby'] && typeof source['ruby'] === 'object') stored.ruby = readRubyDisplay(source['ruby']);
    return stored;
  } catch {
    /* corrupt or unavailable storage — start from the defaults */
    return {};
  }
}

function readColors(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const colors = value.filter((c): c is string => typeof c === 'string');
  return colors.length > 0 ? colors : null;
}

function readDisplay(value: unknown): ChatDisplayPreferences | null {
  if (!isRecord(value)) return null;
  const source = value;
  const portraitHeight = source['portraitHeight'];
  const simpleDispFlagTime = source['simpleDispFlagTime'];
  const simpleDispFlagUserId = source['simpleDispFlagUserId'];
  if (typeof portraitHeight !== 'number') return null;
  return {
    portraitHeight,
    isPortraitInWindow: source['isPortraitInWindow'] === true,
    isKeepPortraitOutWindow: source['isKeepPortraitOutWindow'] === true,
    simpleDispFlagTime: typeof simpleDispFlagTime === 'number' ? simpleDispFlagTime : 0,
    simpleDispFlagUserId: typeof simpleDispFlagUserId === 'number' ? simpleDispFlagUserId : 0,
  };
}

function readScoped(value: unknown): ChatScopedSetting | null {
  if (!isRecord(value)) return null;
  const source = value;
  const scope = source['scope'] === 'perTab' ? 'perTab' : 'all';
  const all = Number(source['all']);
  return { scope, all: Number.isFinite(all) && all !== 0 ? 1 : 0 };
}

function readScopedSound(value: unknown): ChatScopedSoundSetting | null {
  if (!isRecord(value)) return null;
  const source = value;
  const tabs: Record<string, ChatSoundSetting> = {};
  const storedTabs = source['tabs'];
  if (isRecord(storedTabs)) {
    for (const [name, raw] of Object.entries(storedTabs)) {
      const sound = readSound(raw);
      if (sound) tabs[name] = sound;
    }
  }
  return {
    scope: source['scope'] === 'perTab' ? 'perTab' : 'all',
    all: readSound(source['all']) ?? DEFAULT_CHAT_SOUND,
    tabs,
  };
}

function readSound(value: unknown): ChatSoundSetting | null {
  if (!isRecord(value)) return null;
  const source = value;
  return {
    enabled: source['enabled'] === true,
    volume: clampChatSoundVolume(source['volume']),
    type: isChatSoundType(source['type']) ? source['type'] : DEFAULT_CHAT_SOUND_TYPE,
  };
}

function readTabs(value: unknown): Record<string, ChatTabPreferences> | null {
  if (!isRecord(value)) return null;
  const tabs: Record<string, ChatTabPreferences> = {};
  for (const [identifier, raw] of Object.entries(value)) {
    if (!isRecord(raw)) continue;
    const source = raw;
    const portraitDisplayFlag = source['portraitDisplayFlag'];
    const chatSimpleDispFlag = source['chatSimpleDispFlag'];
    if (typeof portraitDisplayFlag !== 'number' || typeof chatSimpleDispFlag !== 'number') continue;
    tabs[identifier] = { portraitDisplayFlag, chatSimpleDispFlag };
  }
  return Object.keys(tabs).length > 0 ? tabs : null;
}

/**
 * Writes how the reader has ruby drawn onto every window the app draws into, where the style sheet
 * reads it: a panel taken out into a window of its own draws its ruby as the reader has it too.
 */
function dressRuby(documents: readonly Document[], display: RubyDisplay): void {
  for (const document of documents) {
    const html = document.documentElement;
    html.setAttribute('data-ruby-show', display.show);
    html.setAttribute('data-ruby-align', display.align);
    html.setAttribute('data-ruby-spacing', display.spacing);
    html.setAttribute('data-ruby-size', display.size);
  }
}
