/** The session of Yoki a room was laid out for, as the room remembers it. */
export interface YokiLink {
  readonly id: string;
  readonly name: string;
  /** Where the session is found over there; empty where that was not said. */
  readonly url: string;
  /** What a room opened on this table is called, unless its maker says otherwise; empty to leave that to them. */
  readonly room: string;
  /** The sheets whose pieces were made, each with the name the piece was given, not to make them a second time. */
  readonly made: readonly { readonly url: string; readonly name: string }[];
}

/** What a session is called over there, by its number and its name. */
export function titleOfYoki({ id, name }: { readonly id: string; readonly name: string }): string {
  return [id, name].filter(Boolean).join(' ');
}

export function writeYokiLink(link: YokiLink): string {
  return JSON.stringify(link);
}

/** Reads what a room remembers of its session; null where it was laid out for none. */
export function readYokiLink(written: unknown): YokiLink | null {
  if (typeof written !== 'string' || written === '') return null;
  try {
    const { id, name, url, room, made } = (JSON.parse(written) ?? {}) as Record<string, unknown>;
    const link = {
      id: wordsOf(id),
      name: wordsOf(name),
      url: /^https?:\/\//i.test(wordsOf(url)) ? wordsOf(url) : '',
      room: wordsOf(room),
      made: (Array.isArray(made) ? made : []).flatMap((one: Record<string, unknown> | null) => {
        const read = { url: wordsOf(one?.['url']), name: wordsOf(one?.['name']) };
        return read.url ? [read] : [];
      }),
    };
    return link.id || link.name ? link : null;
  } catch {
    return null;
  }
}

function wordsOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
