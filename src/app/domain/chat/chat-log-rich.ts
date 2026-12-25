import { contrastRatio, parseHexColor, relativeLuminance } from '@axe/core/util/tonal-color';
import { bubbleGroundOf, inkOfLineOn } from '@axe/domain/chat/chat-color';
import { CHAT_DECORATION_LOG_CSS, withoutChatDecoration } from '@axe/domain/chat/chat-decoration';
import {
  ChatLogEntry,
  ChatLogExporter,
  ChatLogImageSrcResolver,
  ChatLogLine,
  ChatLogReactionResolver,
  ChatLogTab,
  ChatLogTextDecoder,
  ChatLogTranslationResolver,
} from '@axe/domain/chat/chat-log-exporter';
import type { RichChatLogStyle } from '@axe/domain/chat/chat-log-style';
import { isDarkChatLogStyle } from '@axe/domain/chat/chat-log-swatch';
import { CHAT_LOG_BASE_CSS, CHAT_LOG_THEME_CSS } from '@axe/domain/chat/chat-log-theme-css';
import type { RubyDisplay } from '@axe/domain/chat/ruby-display';
import type { DiceRollOutcome } from '@axe/domain/dice/dice-roll-detail';
import { vnBodyOf } from '@axe/domain/visual-novel/vn-emote';

export type ChatLogScope = 'tab' | 'all';

export interface ChatLogLabels {
  secret: string;
  edited: string;
  pseudoDeleted: string;
  quote: string;
  reply: string;
  critical: string;
  fumble: string;
  success: string;
  failure: string;
  allTabs: string;
  everyTab: string;
  messages: (count: number) => string;
  exportedWith: string;
  reactions: string;
}

export const DEFAULT_CHAT_LOG_LABELS: ChatLogLabels = {
  secret: 'シークレットダイス',
  edited: '編集済',
  pseudoDeleted: '削除済',
  quote: '引用',
  reply: '返信先',
  critical: 'クリティカル',
  fumble: 'ファンブル',
  success: '成功',
  failure: '失敗',
  allTabs: '全タブ',
  everyTab: 'すべて',
  messages: (count) => `${count} 件の発言`,
  exportedWith: 'Udonarium Axe',
  reactions: 'リアクション',
};

export interface ChatLogRenderOptions {
  userId?: string;
  imageSrcResolver?: ChatLogImageSrcResolver;
  textDecoder?: ChatLogTextDecoder;
  roomName?: string;
  labels?: Partial<ChatLogLabels>;
  lang?: string;
  exportedAt?: number;
  /** The stamps put on each line, for the log to list under it. */
  reactionsOf?: ChatLogReactionResolver;
  /** Each line in the language of whoever saves the log, written under it where it has one. */
  translationOf?: ChatLogTranslationResolver;
  /** How the reader saving the log has ruby drawn, which the log keeps; the default where none is given. */
  ruby?: RubyDisplay;
}

type Kind = 'say' | 'roll' | 'system';

interface RenderContext {
  readonly options: ChatLogRenderOptions;
  readonly labels: ChatLogLabels;
  readonly showTab: boolean;
  /** Whether the page the style draws is a dark one. */
  readonly dark: boolean;
}

const CONTINUATION_WINDOW_MS = 5 * 60 * 1000;
const CAST_LIMIT = 32;
const DEFAULT_COLOR = '#666666';
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i;
const ROLLER_NAME = /^<(?:Secret-)?BCDice[：:](.*)>$/s;

const OUTCOME_CLASS: Readonly<Record<Exclude<DiceRollOutcome, ''>, string>> = {
  critical: 'crit',
  fumble: 'fumble',
  success: 'ok',
  failure: 'ng',
};

const DIE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true">' +
  '<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
  '<circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>' +
  '<circle cx="12" cy="12" r="1.5" fill="currentColor"/>' +
  '<circle cx="15.5" cy="15.5" r="1.5" fill="currentColor"/>' +
  '</svg>';

const TAB_FILTER_SCRIPT =
  '<script>(function(){var n=document.querySelector(".tabs");if(!n)return;' +
  'n.addEventListener("click",function(e){var b=e.target.closest("button[data-tab]");if(!b)return;' +
  'var t=b.getAttribute("data-tab");' +
  'n.querySelectorAll("button").forEach(function(x){x.setAttribute("aria-pressed",String(x===b));});' +
  'document.querySelectorAll("[data-t]").forEach(function(el){el.hidden=t!=="*"&&el.getAttribute("data-t")!==t;});' +
  '});})();</script>';

const esc = ChatLogExporter.escapeHtml;
const attr = ChatLogExporter.escapeAttribute;

/**
 * Renders a chat log as a standalone html page in one of the themed styles.
 *
 * For every tab it merges the spoken tabs in the order lines were placed, adding buttons to filter
 * by tab when there is more than one; otherwise it takes the first tab. Only lines the reader may
 * see are kept. The labels default to Japanese and can be replaced one at a time, and the room name
 * and the export time are shown when given.
 */
export function renderRichChatLog(
  style: RichChatLogStyle,
  scope: ChatLogScope,
  tabs: readonly ChatLogTab[],
  options: ChatLogRenderOptions = {}
): string {
  const labels: ChatLogLabels = { ...DEFAULT_CHAT_LOG_LABELS, ...options.labels };
  const logTabs = scope === 'all' ? ChatLogExporter.spokenTabs(tabs) : tabs.slice(0, 1);
  const entries =
    scope === 'all' ? ChatLogExporter.mergeEntries(logTabs, options.userId) : singleTabEntries(logTabs[0], options);
  const showTabs = scope === 'all' && logTabs.length > 1;
  const context: RenderContext = { options, labels, showTab: showTabs, dark: isDarkChatLogStyle(style) };

  const title = scope === 'all' ? labels.allTabs : (logTabs[0]?.name ?? '');
  const documentTitle = options.roomName ? `${title} — ${options.roomName}` : title;
  const footer =
    `<footer class="foot">${esc(labels.exportedWith)}` +
    (options.exportedAt != null ? ` · ${formatLogMoment(options.exportedAt)}` : '') +
    '</footer>';

  return (
    '<!DOCTYPE html>\n' +
    `<html lang="${attr(options.lang || 'ja')}" data-style="${style}">\n` +
    '<head>\n' +
    '<meta charset="UTF-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<meta name="generator" content="Udonarium Axe">\n' +
    `<title>${esc(documentTitle)}</title>\n` +
    `<style>${CHAT_LOG_BASE_CSS}${CHAT_LOG_THEME_CSS[style]}${CHAT_DECORATION_LOG_CSS}</style>\n` +
    '</head>\n' +
    '<body>\n' +
    '<div class="log">\n' +
    renderHeader(title, entries, logTabs, showTabs, context) +
    '\n<main class="body">\n' +
    renderRows(entries, context) +
    '</main>\n' +
    footer +
    '\n</div>\n' +
    (showTabs ? TAB_FILTER_SCRIPT + '\n' : '') +
    '</body>\n' +
    '</html>'
  );
}

function singleTabEntries(tab: ChatLogTab | undefined, options: ChatLogRenderOptions): ChatLogEntry[] {
  if (!tab) return [];
  return tab.chatMessages
    .filter((message) => ChatLogExporter.isVisibleMessage(message, options.userId))
    .map((message) => ({ tab, tabIndex: 0, message }));
}

function kindOf(message: ChatLogLine): Kind {
  if (message.isDicebot) return 'roll';
  if (message.isSystemMessage) return 'system';
  return 'say';
}

function renderHeader(
  title: string,
  entries: readonly ChatLogEntry[],
  logTabs: readonly ChatLogTab[],
  showTabs: boolean,
  context: RenderContext
): string {
  const { labels, options } = context;
  const kicker = options.roomName ? `<p class="kicker">${esc(options.roomName)}</p>` : '';
  const spoken = entries.filter((entry) => kindOf(entry.message) !== 'system');

  const meta: string[] = [];
  const range = rangeOf(entries);
  if (range) meta.push(`<span>${range}</span>`);
  meta.push(`<span>${esc(labels.messages(spoken.length))}</span>`);

  const cast = castOf(spoken, context);
  const castList = cast.length
    ? `<ul class="cast">${cast.map((member) => `<li style="--c:${member.color}">${esc(member.name)}</li>`).join('')}</ul>`
    : '';

  const tabFilter = showTabs
    ? '<nav class="tabs">' +
      `<button type="button" data-tab="*" aria-pressed="true">${esc(labels.everyTab)}</button>` +
      logTabs
        .map((tab, index) => `<button type="button" data-tab="${index}" aria-pressed="false">${esc(tab.name)}</button>`)
        .join('') +
      '</nav>'
    : '';

  return (
    '<header class="head">' +
    kicker +
    `<h1 class="title">${esc(title)}</h1>` +
    `<p class="meta">${meta.join('')}</p>` +
    castList +
    tabFilter +
    '</header>'
  );
}

function castOf(entries: readonly ChatLogEntry[], context: RenderContext): { name: string; color: string }[] {
  const seen = new Map<string, string>();
  for (const { message } of entries) {
    if (kindOf(message) !== 'say') continue;
    const name = decode(message.name, context).trim();
    if (!name || seen.has(name)) continue;
    seen.set(name, colorOnPage(message.messColor, context));
    if (seen.size >= CAST_LIMIT) break;
  }
  return [...seen].map(([name, color]) => ({ name, color }));
}

function renderRows(entries: readonly ChatLogEntry[], context: RenderContext): string {
  const parts: string[] = [];
  let day = '';
  let previous: ChatLogEntry | null = null;
  for (const entry of entries) {
    const entryDay = formatLogDate(entry.message.placedAt);
    if (entryDay !== day) {
      day = entryDay;
      parts.push(`<div class="day"><span>${entryDay}</span></div>\n`);
      previous = null;
    }
    parts.push(renderEntry(entry, isContinuation(previous, entry), context));
    previous = entry;
  }
  return parts.join('');
}

function isContinuation(previous: ChatLogEntry | null, current: ChatLogEntry): boolean {
  if (!previous) return false;
  const before = previous.message;
  const now = current.message;
  return (
    kindOf(before) === 'say' &&
    kindOf(now) === 'say' &&
    previous.tabIndex === current.tabIndex &&
    before.name === now.name &&
    before.messColor === now.messColor &&
    before.image?.identifier === now.image?.identifier &&
    !before.isSecret &&
    !now.isSecret &&
    !!before.isOutOfStory === !!now.isOutOfStory &&
    now.placedAt - before.placedAt < CONTINUATION_WINDOW_MS
  );
}

function renderEntry(entry: ChatLogEntry, continuation: boolean, context: RenderContext): string {
  switch (kindOf(entry.message)) {
    case 'roll':
      return renderRoll(entry, context);
    case 'system':
      return renderSystem(entry, context);
    default:
      return renderSay(entry, continuation, context);
  }
}

function renderSay(entry: ChatLogEntry, continuation: boolean, context: RenderContext): string {
  const { message } = entry;
  const { labels } = context;
  const name = decode(message.name, context);
  const visible = !message.isSecret || ChatLogExporter.canSee(message, context.options.userId);

  const classes = ['msg'];
  if (continuation) classes.push('cont');
  if (message.isOutOfStory) classes.push('ooc');
  if (!visible) classes.push('sealed');

  const body = visible
    ? textHtml(vnBodyOf(message.vnEmote, decode(message.text, context))) +
      renderAttachments(message, context) +
      renderTranslation(message, context)
    : `<span class="seal">${esc(labels.secret)}</span>`;
  const edited =
    (message.fixd ? `<span class="ed">${esc(labels.edited)}</span>` : '') +
    (message.isPseudoDeleted ? `<span class="ed">${esc(labels.pseudoDeleted)}</span>` : '');

  return (
    `<article class="${classes.join(' ')}" data-t="${entry.tabIndex}" style="--c:${colorOnPage(message.messColor, context)}">` +
    `<div class="pt">${renderPortrait(message, name, context)}</div>` +
    '<div class="bd">' +
    `<div class="hd"><span class="nm">${esc(name)}</span>${tabBadge(entry, context)}${timeOf(message)}</div>` +
    renderReferences(message, context) +
    `<div ${wordsAttributes(message, context)}>${body}${edited}</div>` +
    (visible ? renderReactions(message, context) : '') +
    '</div></article>\n'
  );
}

function renderTranslation(message: ChatLogLine, context: RenderContext): string {
  const translation = ChatLogExporter.translationOf(message, context.options.translationOf);
  return translation ? `<span class="tr">${textHtml(translation)}</span>` : '';
}

function renderRoll(entry: ChatLogEntry, context: RenderContext): string {
  const { message } = entry;
  const { labels } = context;
  const visible = !message.isSecret || ChatLogExporter.canSee(message, context.options.userId);
  const outcome = visible ? (message.rollDetail?.outcome ?? '') : '';

  const classes = ['msg', 'roll'];
  if (outcome) classes.push(OUTCOME_CLASS[outcome]);
  if (message.isOutOfStory) classes.push('ooc');
  if (!visible) classes.push('sealed');

  const roller = rollerName(decode(message.name, context));
  const badge = outcome ? `<span class="oc">${esc(labels[outcome])}</span>` : '';
  const body = visible
    ? rollTextHtml(decode(message.text, context))
    : `<span class="seal">${esc(labels.secret)}</span>`;

  return (
    `<article class="${classes.join(' ')}" data-t="${entry.tabIndex}" style="--c:${colorOnPage(message.messColor, context)}">` +
    `<div class="pt">${DIE_ICON}</div>` +
    '<div class="bd">' +
    `<div class="hd"><span class="nm">${esc(roller)}</span>${badge}${tabBadge(entry, context)}${timeOf(message)}</div>` +
    `<div ${wordsAttributes(message, context)}>${body}</div>` +
    (visible ? renderReactions(message, context) : '') +
    '</div></article>\n'
  );
}

function renderSystem(entry: ChatLogEntry, context: RenderContext): string {
  const { message } = entry;
  const bubble = bubbleAttributes(message, '', context);
  return `<div class="sys" data-t="${entry.tabIndex}"><span${bubble && ` ${bubble}`}>${textHtml(decode(message.text, context))}</span></div>\n`;
}

/** How the box of a line's words is written, laid on the bubble the line asked for where it asked for one. */
function wordsAttributes(message: ChatLogLine, context: RenderContext): string {
  return bubbleAttributes(message, 'tx', context) || 'class="tx"';
}

/**
 * The class and colours of a box laid on the bubble a line asked for on a page of the style's shade, its
 * words in the line's colour or, where that cannot be read on it, in black or white; empty where the line
 * asked for none.
 */
function bubbleAttributes(message: ChatLogLine, also: string, context: RenderContext): string {
  const ground = bubbleGroundOf(message, context.dark);
  if (!ground) return '';
  return `class="${also ? `${also} ` : ''}bb" style="--bb:${ground};--bi:${inkOfLineOn(message, ground)}"`;
}

function tabBadge(entry: ChatLogEntry, context: RenderContext): string {
  return context.showTab ? `<span class="tg">${esc(entry.tab.name)}</span>` : '';
}

function timeOf(message: ChatLogLine): string {
  return `<time>${formatLogTime(message.timestamp)}</time>`;
}

function renderPortrait(message: ChatLogLine, name: string, context: RenderContext): string {
  const image = message.image;
  const key = image ? (context.options.imageSrcResolver?.(image) ?? image.url) : '';
  if (image && key) return `<img data-img-key="${attr(key)}" alt="">`;
  const initial = Array.from(name.trim())[0] ?? '';
  return `<span class="ini">${esc(initial)}</span>`;
}

function renderReferences(message: ChatLogLine, context: RenderContext): string {
  const { labels } = context;
  const userId = context.options.userId;
  const quote = ChatLogExporter.referencedLine(message.quoteOf ? message.quoteOfMessage : null, userId);
  const reply = ChatLogExporter.referencedLine(message.replyTo ? message.replyToMessage : null, userId);
  let html = '';
  if (quote) html += renderReference('❝', quote, 280, labels.quote, context);
  if (reply) html += renderReference('↩', reply, 120, labels.reply, context);
  return html;
}

function renderReference(
  icon: string,
  target: ChatLogLine,
  maxTextLength: number,
  label: string,
  context: RenderContext
): string {
  const name = decode(target.name, context) || label;
  const excerpt = ChatLogExporter.isSealed(target, context.options.userId)
    ? context.labels.secret
    : ChatLogExporter.referenceExcerpt(target, maxTextLength, context.options.textDecoder);
  return `<div class="ref"><span class="rn">${icon} ${esc(name)}</span><span class="rt">${esc(excerpt)}</span></div>`;
}

function renderReactions(message: ChatLogLine, context: RenderContext): string {
  const { reactionsOf } = context.options;
  if (!reactionsOf || !message.identifier) return '';
  const reactions = reactionsOf(message.identifier);
  if (reactions.length < 1) return '';
  return (
    `<div class="rx" aria-label="${attr(context.labels.reactions)}">` +
    reactions.map((reaction) => `<span>${esc(reaction.label)} <b>${reaction.count}</b></span>`).join('') +
    '</div>'
  );
}

function renderAttachments(message: ChatLogLine, context: RenderContext): string {
  const tags = (message.attachmentImages ?? [])
    .map((image) => {
      const key = context.options.imageSrcResolver?.(image) ?? image.url;
      return key ? `<img data-img-key="${attr(key)}" alt="${attr(image.name || '')}">` : '';
    })
    .filter((tag) => tag.length > 0)
    .join('');
  return tags ? `<div class="att">${tags}</div>` : '';
}

function textHtml(text: string): string {
  return ChatLogExporter.escapeHtmlLines(text);
}

function rollTextHtml(text: string): string {
  const lines = withoutChatDecoration(text).split('\n');
  return lines
    .map((line, index) => {
      const next = lines[index + 1];
      const arrow = line.lastIndexOf('→');
      if (arrow < 0 || (next != null && next.trimStart().startsWith('→'))) return esc(line);
      const result = line.slice(arrow + 1).trim();
      if (!result) return esc(line);
      return `${esc(line.slice(0, arrow + 1))} <strong class="res">${esc(result)}</strong>`;
    })
    .join('<br>');
}

function rollerName(name: string): string {
  return ROLLER_NAME.exec(name)?.[1] ?? name;
}

function decode(text: string | null | undefined, context: RenderContext): string {
  return ChatLogExporter.decode(text, context.options.textDecoder);
}

/** How near the colour of a light page a speaker's colour may come before their name is lost on it. */
const LOST_ON_PAGE_RATIO = 1.8;

/**
 * The colour a speaker is marked with on the page itself, their name first: their own, but the page's ink
 * for one so pale that it would be lost on a light page. A dark page mixes enough of its own ink in for
 * any colour to be seen.
 */
function colorOnPage(color: string | null | undefined, context: RenderContext): string {
  const own = colorOf(color);
  const rgb = context.dark ? null : parseHexColor(own);
  return rgb && contrastRatio(relativeLuminance(rgb), 1) < LOST_ON_PAGE_RATIO ? 'var(--ink)' : own;
}

function colorOf(color: string | null | undefined): string {
  const value = (color ?? '').trim().toLowerCase();
  return SAFE_COLOR.test(value) ? value : DEFAULT_COLOR;
}

function rangeOf(entries: readonly ChatLogEntry[]): string {
  if (entries.length < 1) return '';
  const first = entries[0].message.placedAt;
  const last = entries[entries.length - 1].message.placedAt;
  const from = formatLogMoment(first);
  if (formatLogDate(first) === formatLogDate(last)) return `${from} – ${formatLogTime(last)}`;
  return `${from} – ${formatLogMoment(last)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** The day a moment falls on, as `yyyy/mm/dd`, as a log divides its lines by. */
export function formatLogDate(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
}

/** The time of day of a moment, as `hh:mm`, as a log marks its lines with. */
export function formatLogTime(time: number): string {
  const date = new Date(time);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * A moment to the minute in the local time of this seat, as `yyyy/mm/dd hh:mm`: how the log, and
 * whatever speaks of a moment of it, writes one.
 */
export function formatLogMoment(time: number): string {
  return `${formatLogDate(time)} ${formatLogTime(time)}`;
}
