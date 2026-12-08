import { decorateChatStyleText } from '@axe/ui/text-decoration/decorate-chat-text';
import { formattedTextHtml } from '@axe/ui/text-decoration/formatted-text-html';
import { loadLinkify } from '@axe/ui/text-decoration/linkify-loader';

describe('words drawn with formatting', () => {
  beforeAll(() => loadLinkify());

  it('reads headings, lists and quotes from the marks that start their lines', () => {
    expect(formattedTextHtml('# 洞窟\n## 入口\n### 罠')).toBe('<h1>洞窟</h1><h2>入口</h2><h3>罠</h3>');
    expect(formattedTextHtml('- たいまつ\n- ロープ')).toBe('<ul><li>たいまつ</li><li>ロープ</li></ul>');
    expect(formattedTextHtml('1. 扉を調べる\n2. 開ける')).toBe('<ol><li>扉を調べる</li><li>開ける</li></ol>');
    expect(formattedTextHtml('> 古い碑文\n> 二行目')).toBe('<blockquote>古い碑文<br>二行目</blockquote>');
  });

  it('numbers a list from the number its first item was written with', () => {
    expect(formattedTextHtml('3. 三つ目\n4. 次')).toBe('<ol start="3"><li>三つ目</li><li>次</li></ol>');
  });

  it('keeps a single break as a break, starts a paragraph at a blank line, and ends a list at the next plain line', () => {
    expect(formattedTextHtml('一行目\n二行目\n\n次の段落')).toBe('<p>一行目<br>二行目</p><p>次の段落</p>');
    expect(formattedTextHtml('- 一つ\nふつうの行')).toBe('<ul><li>一つ</li></ul><p>ふつうの行</p>');
  });

  it('keeps code as it was typed, in a line or a fenced block, with no ruby or decoration read inside it', () => {
    expect(formattedTextHtml('判定は `2d6+3` で')).toBe('<p>判定は <code>2d6+3</code> で</p>');
    expect(formattedTextHtml('`**太く**`')).toBe('<p><code>**太く**</code></p>');
    expect(formattedTextHtml('```\n|炎《ほのお》\n  <b>\n```')).toBe(
      '<pre><code>|炎《ほのお》\n  &lt;b&gt;</code></pre>'
    );
  });

  it('draws the words of a line as the chat draws them, decorations and ruby alike', () => {
    for (const words of ['**強打**の一撃', '[赤]炎[/]と|炎《ほのお》', 'ダメージは 2*3_4']) {
      expect(formattedTextHtml(words)).toBe(`<p>${decorateChatStyleText(words)}</p>`);
    }
    expect(formattedTextHtml('# **強打**')).toBe(`<h1>${decorateChatStyleText('**強打**')}</h1>`);
    expect(formattedTextHtml('**強打**の`2d6`')).toBe(`<p>${decorateChatStyleText('**強打**の')}<code>2d6</code></p>`);
  });

  it('lets a decoration run over the lines of one paragraph, as it runs over the lines of a chat message', () => {
    const html = formattedTextHtml('[赤]一行目\n二行目[/]');

    expect(html).toBe(`<p>${decorateChatStyleText('[赤]一行目\n二行目[/]').replace(/\n/g, '<br>')}</p>`);
    expect(html.match(/<span/g)).toHaveLength(2);
  });

  it('lets nothing written run or load anything', () => {
    const html = formattedTextHtml(
      '<script>alert(1)</script>\n<img src=x onerror=alert(1)>\n# <b>見出し</b>\n- javascript:alert(1)\n[#"><i>]色[/]'
    );

    expect(html).not.toMatch(/<script|<img|<b>|<i>/);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('href="javascript');
  });

  it('turns an address into a link outside code, leaves one in code as text, and makes none where told not to', () => {
    const html = formattedTextHtml('https://example.com\n`https://example.org`');

    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">');
    expect(html).toContain('<code>https://example.org</code>');
    expect(formattedTextHtml('https://example.com', { links: false })).toBe('<p>https://example.com</p>');
  });

  it('shows what was typed, ampersands and brackets included, as text', () => {
    const box = document.createElement('div');
    box.innerHTML = formattedTextHtml('A & B <b>太字</b> &lt;');

    expect(box.textContent).toBe('A & B <b>太字</b> &lt;');
    expect(box.querySelector('b')).toBeNull();
  });
});
