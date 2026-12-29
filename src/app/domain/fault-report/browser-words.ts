/** What a browser says of itself beyond the string it is asked for by, in those that say it. */
export interface BrowserHints {
  readonly platform?: string;
  /** The version of the system, where the browser gives it: Windows 11 answers 13 or above there. */
  readonly platformVersion?: string;
}

/** The browsers a string of identity names, the more particular ahead of those they also call themselves. */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(?:A|iOS)?\/(\d+)/, 'Edge'],
  [/OPR\/(\d+)/, 'Opera'],
  [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
  [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
  [/Version\/([\d.]+).*Safari/, 'Safari'],
];

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/iPhone OS (\d+)/, 'iOS'],
  [/iPad.*OS (\d+)/, 'iPadOS'],
  [/Android (\d+)/, 'Android'],
  [/CrOS/, 'ChromeOS'],
  [/Windows NT 10/, 'Windows'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

/** Windows answers for its version from this one on where it is Windows 11, which its string never says. */
const WINDOWS_11 = 13;

/** The browser and the system, as a person would name them; the whole string where neither is known. */
export function browserWords(userAgent: string, hints: BrowserHints = {}): string {
  const browser = named(BROWSERS, userAgent);
  const system = systemOf(userAgent, hints);
  return browser && system ? `${browser} / ${system}` : browser || system || userAgent;
}

function systemOf(userAgent: string, hints: BrowserHints): string {
  if (hints.platform === 'Windows' && hints.platformVersion) {
    return Number.parseInt(hints.platformVersion, 10) >= WINDOWS_11 ? 'Windows 11' : 'Windows 10';
  }
  return named(SYSTEMS, userAgent);
}

function named(list: readonly (readonly [RegExp, string])[], userAgent: string): string {
  for (const [pattern, name] of list) {
    const found = pattern.exec(userAgent);
    if (found) return found[1] ? `${name} ${found[1]}` : name;
  }
  return '';
}
