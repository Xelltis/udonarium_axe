import { type FormattedBlock, formattedBlocksOf, formattedRunsOf } from '@axe/domain/data/formatted-text';
import { decorateChatRuns, escapeHtml, rubyAndStampMarkup } from '@axe/ui/text-decoration/decorate-chat-text';
import { type Linkify, linkifyIfLoaded } from '@axe/ui/text-decoration/linkify-loader';

/** How words drawn with formatting are made html where they are shown. */
export interface FormattedTextOptions {
  /**
   * Whether addresses become links, as they do unless told otherwise. Words laid over a picture that
   * takes no press, as on a card or a mask, have no use for them.
   */
  readonly links?: boolean;
}

/** A piece the chat's decorations leave as html: an address a link where links are made, the rest as {@link rubyAndStampMarkup}. */
function prose(piece: string, linkify: Linkify | null): string {
  if (!linkify) return rubyAndStampMarkup(piece);
  let html = '';
  let at = 0;
  for (const link of linkify.find(piece, 'url')) {
    html += rubyAndStampMarkup(piece.slice(at, link.start));
    html += `<a href="${escapeHtml(link.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.value)}</a>`;
    at = link.end;
  }
  return html + rubyAndStampMarkup(piece.slice(at));
}

/**
 * Lines of words as html: code between backticks kept as it was typed, the rest with the chat's
 * decorations and ruby as the chat draws them, each break a break.
 */
function inline(lines: readonly string[], linkify: Linkify | null): string {
  return formattedRunsOf(lines.join('\n'))
    .map((run) =>
      run.code ? `<code>${escapeHtml(run.text)}</code>` : decorateChatRuns(run.text, (piece) => prose(piece, linkify))
    )
    .join('')
    .replace(/\n/g, '<br>');
}

function blockHtml(block: FormattedBlock, linkify: Linkify | null): string {
  const items = (list: readonly string[]) => list.map((item) => `<li>${inline([item], linkify)}</li>`).join('');
  switch (block.kind) {
    case 'paragraph':
      return `<p>${inline(block.lines, linkify)}</p>`;
    case 'heading':
      return `<h${block.level}>${inline([block.text], linkify)}</h${block.level}>`;
    case 'bullets':
      return `<ul>${items(block.items)}</ul>`;
    case 'numbers':
      return `<ol${block.start === 1 ? '' : ` start="${block.start}"`}>${items(block.items)}</ol>`;
    case 'quote':
      return `<blockquote>${inline(block.lines, linkify)}</blockquote>`;
    case 'code':
      return `<pre><code>${escapeHtml(block.text)}</code></pre>`;
  }
}

/**
 * Words drawn with formatting, as html: the blocks {@link formattedBlocksOf} reads from the marks that
 * start their lines, with the chat's decorations and ruby within each line as the chat draws them, and
 * code kept as it was typed. Addresses outside code become links unless told otherwise.
 *
 * Every word is escaped before anything is made of it, and only a fixed set of tags is put round the
 * words, so nothing written can run or load anything for whoever sees it.
 */
export function formattedTextHtml(text: string, options: FormattedTextOptions = {}): string {
  const linkify = options.links === false ? null : linkifyIfLoaded();
  return formattedBlocksOf(text)
    .map((block) => blockHtml(block, linkify))
    .join('');
}
