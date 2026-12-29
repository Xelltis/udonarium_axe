/** The entry of an extension's zip that says what it is. */
export const EXTENSION_MANIFEST_ENTRY = 'extension.json';

/** The largest extension that is taken in, in bytes, as it comes and unpacked. */
export const MAX_EXTENSION_BYTES = 20 * 1024 * 1024;

const LONGEST_ID = 64;
const LONGEST_WORDS = 400;
const MOST_TOOLS = 60;
const MOST_HOSTS = 8;
const ID = /^[a-z0-9][a-z0-9._-]*$/;
const PATH = /^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[^\\:*?"<>|]+$/;

/** What an extension says of itself, and what it asks to be let do. */
export interface ExtensionManifest {
  /** Tells it from every other, as its writer named it. */
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly author: string;
  /** The page it opens with, among its own files. */
  readonly entry: string;
  /** The tools it would call, by name. */
  readonly tools: readonly string[];
  /** The sites it would reach, each as an origin; it reaches none it does not name. */
  readonly hosts: readonly string[];
}

/** Why an extension cannot be taken in: it says nothing of itself, or not enough to be told from others or opened. */
export type ManifestProblem = 'missing' | 'noId' | 'noEntry';

/** Reads what an extension says of itself, cut to what may be shown, leaving out what is nothing of the kind. */
export function readExtensionManifest(value: unknown): ExtensionManifest | ManifestProblem {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'missing';
  const { id, name, version, description, author, entry, tools, hosts } = value as Record<string, unknown>;
  const read = wordsOf(id, LONGEST_ID);
  if (!ID.test(read)) return 'noId';
  const page = wordsOf(entry ?? 'index.html');
  if (!isExtensionPath(page) || !/\.html?$/i.test(page)) return 'noEntry';
  return {
    id: read,
    name: wordsOf(name) || read,
    version: wordsOf(version, LONGEST_ID),
    description: wordsOf(description),
    author: wordsOf(author),
    entry: page,
    tools: [...new Set(listOf(tools, MOST_TOOLS).map((tool) => wordsOf(tool, LONGEST_ID)))].filter(Boolean),
    hosts: [...new Set(listOf(hosts, MOST_HOSTS).flatMap((host) => originOf(wordsOf(host)) ?? []))],
  };
}

/** Whether a path names a file within a zip, and nothing outside it. */
export function isExtensionPath(path: string): boolean {
  return PATH.test(path);
}

/** The origin of a site that may be reached: over a line nobody listens in on, and no other way of writing one. */
function originOf(written: string): string | null {
  try {
    const { origin, protocol } = new URL(written);
    return protocol === 'https:' && /^https:\/\/[\w.-]+(?::\d+)?$/.test(origin) ? origin : null;
  } catch {
    return null;
  }
}

function listOf(value: unknown, most: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, most) : [];
}

function wordsOf(value: unknown, most = LONGEST_WORDS): string {
  return typeof value === 'string' ? value.trim().slice(0, most) : '';
}
