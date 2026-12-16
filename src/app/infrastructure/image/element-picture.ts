import { isElementNode, isHtmlElement, isHtmlTag, isSvgElement } from '@axe/core/util/dom-node';

/** How many times finer than the page lays it out an element is pictured. */
const DETAIL = 2;

/** The faces the page draws text with from its own fonts rather than the system's. */
const OWN_FONTS = ['Material Icons'];

/** A box within an element's own box, in pixels from its top left corner. */
export interface PictureRegion {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The fonts the page draws with, each as the rule that names it, read once. */
const fontRules = new Map<string, Promise<string>>();

/** Reads a resource the page holds into a data url, which a picture drawn from markup may load. */
async function dataUrlOf(url: string): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Every picture a style shows, as `url(...)` writes each. */
const STYLE_URL = /url\(["']?([^"')]+)["']?\)/g;

/**
 * The url a copy shows a picture at: the picture read into a data url, as a picture drawn from markup
 * loads nothing from outside it, whether the page holds the picture as a blob or at a url of its own,
 * as it does a picture that comes with the app; one already held as data as it is. Null where the
 * picture cannot be read.
 */
async function carriedUrlOf(url: string): Promise<string | null> {
  return url.startsWith('data:') ? url : dataUrlOf(url);
}

/** The rule that brings in one of the page's own fonts, with the font held in it, or nothing. */
function fontRuleOf(family: string): Promise<string> {
  let rule = fontRules.get(family);
  if (!rule) {
    rule = (async () => {
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const face of Array.from(rules)) {
          if (!(face instanceof CSSFontFaceRule)) continue;
          if (face.style.getPropertyValue('font-family').replace(/["']/g, '') !== family) continue;
          const source = /url\(["']?([^"')]+)["']?\)/.exec(face.style.getPropertyValue('src'));
          if (!source) continue;
          const data = await dataUrlOf(new URL(source[1], sheet.href ?? location.href).href);
          if (data) return `@font-face{font-family:'${family}';src:url(${data})}`;
        }
      }
      return '';
    })();
    fontRules.set(family, rule);
  }
  return rule;
}

/**
 * Settles once the page has the fonts it is loading, at once where it is loading none.
 *
 * The styles written on a copy are the sizes the page laid the element out at. An icon laid out
 * before its font came is as wide as its name spelled out, and the copy, drawn with the font, puts
 * the icon at the start of that width rather than in the middle of its box.
 */
async function fontsSettled(): Promise<void> {
  const fonts = (document as { fonts?: FontFaceSet }).fonts;
  if (fonts?.status === 'loading') await fonts.ready;
}

/**
 * Copies an element and everything in it with every style the page gives each written on it, so
 * the copy looks the same where no style sheet reaches. The pictures it shows are carried in it,
 * and what is drawn on a canvas in it is carried as a picture, each read before it is drawn: WebKit
 * otherwise reads a large one only as the copy is first drawn, and leaves it out of that drawing.
 * Everything is copied seen, as the element may be hidden from the screen while it is pictured.
 */
async function styledCopyOf(element: Element, families: Set<string>): Promise<Element> {
  const copy = isHtmlTag(element, 'canvas') ? document.createElement('img') : (element.cloneNode(false) as Element);
  if (isHtmlTag(element, 'canvas') && isHtmlTag(copy, 'img')) {
    try {
      copy.src = element.toDataURL();
    } catch {
      copy.removeAttribute('src');
    }
  }
  if (isHtmlElement(copy) || isSvgElement(copy)) {
    const style = getComputedStyle(element);
    const written: string[] = [];
    for (let i = 0; i < style.length; i++) {
      const name = style[i];
      if (name === 'visibility') continue;
      written.push(`${name}:${style.getPropertyValue(name)}`);
    }
    copy.setAttribute('style', written.join(';'));
    for (const family of OWN_FONTS) if (style.fontFamily.includes(family)) families.add(family);
    const backgrounds = new Set([...style.backgroundImage.matchAll(STYLE_URL)].map((found) => found[1]));
    let background = style.backgroundImage;
    for (const url of backgrounds) {
      const data = await carriedUrlOf(url);
      if (data && data !== url) background = background.split(url).join(data);
    }
    if (background !== style.backgroundImage) copy.style.backgroundImage = background;
  }
  if (isHtmlTag(copy, 'img') && copy.src) {
    const data = await carriedUrlOf(copy.src);
    if (data && data !== copy.src) copy.src = data;
  }
  if (isHtmlTag(copy, 'img')) {
    copy.setAttribute('decoding', 'sync');
    copy.removeAttribute('loading');
  }
  for (const child of Array.from(element.childNodes)) {
    if (isElementNode(child)) copy.appendChild(await styledCopyOf(child, families));
    else if (child.nodeType === Node.TEXT_NODE) copy.appendChild(child.cloneNode());
  }
  return copy;
}

/**
 * A part of the page written out to be pictured: markup that lays a copy of it out as the page does,
 * and the size of the picture in the page's pixels. The same markup always gives the same picture.
 */
export interface ElementMarkup {
  readonly markup: string;
  readonly width: number;
  readonly height: number;
}

/**
 * The markup a picture of an element as the page lays it out is drawn from: of its own box, or of the
 * region of it given, which may reach past its box to take in what overflows it. The copy is laid out
 * at the page's size, as WebKit lays the inside of a `foreignObject` out at its own size whatever the
 * `viewBox` scales it to. The element is written out as it would be with nothing turning or hiding it:
 * its own transform and clearness are left out, and it does not scroll. Null for a region of no size.
 */
export async function markupOfElement(element: HTMLElement, region?: PictureRegion): Promise<ElementMarkup | null> {
  const { left, top, width, height } = region ?? {
    left: 0,
    top: 0,
    width: element.offsetWidth,
    height: element.offsetHeight,
  };
  if (!(width > 0 && height > 0)) return null;
  await fontsSettled();
  const families = new Set<string>();
  const copy = (await styledCopyOf(element, families)) as HTMLElement;
  copy.style.transform = 'none';
  copy.style.opacity = '1';
  copy.style.position = 'static';
  copy.style.margin = '0';
  copy.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const fonts = (await Promise.all([...families].map(fontRuleOf))).join('');
  const markup =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<foreignObject width="${width}" height="${height}">` +
    (fonts ? `<style xmlns="http://www.w3.org/1999/xhtml">${fonts}</style>` : '') +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;left:${-left}px;top:${-top}px">` +
    new XMLSerializer().serializeToString(copy) +
    `</div></foreignObject></svg>`;
  return { markup, width, height };
}

/**
 * A picture drawn from the markup of a part of the page, flat, finer than the page draws it. Null
 * where it cannot be drawn.
 */
export async function pictureOfMarkup({ markup, width, height }: ElementMarkup): Promise<Blob | null> {
  const picture = new Image();
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  try {
    await picture.decode();
  } catch {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width * DETAIL;
  canvas.height = height * DETAIL;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  try {
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  } catch {
    return null;
  }
}
