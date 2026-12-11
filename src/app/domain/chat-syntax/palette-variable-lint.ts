import { type PaletteVariable, paletteVariableSite } from '@axe/domain/chat/chat-palette';
import { referenceSites } from '@axe/domain/chat/chat-reference';
import type { ChatSyntaxScan, TextRange } from '@axe/domain/chat-syntax/chat-syntax';

/** A variable written in a palette, with where its name and its value stand in the palette's text. */
export interface WrittenVariable extends PaletteVariable {
  readonly line: TextRange;
  readonly nameAt: TextRange;
  readonly valueAt: TextRange;
  /** Whether an earlier line of the palette sets a variable of the same name, which is read instead. */
  readonly repeated: boolean;
}

/** What is wrong with how a palette's variable is set, by what it is and where it stands. */
export interface PaletteDefinitionFinding extends TextRange {
  readonly kind: 'duplicate' | 'round' | 'noValue' | 'badName' | 'shadowsItem';
  readonly name: string;
  /** For a round, the names it goes through back to the first, `A → B → A`. */
  readonly route?: string;
}

/**
 * Every variable a palette being written sets, in the order written. The names are in half-width,
 * as a reference reads them, so two written in different widths are the same variable.
 */
export function writtenVariables(scan: ChatSyntaxScan): WrittenVariable[] {
  const seen = new Set<string>();
  const written: WrittenVariable[] = [];
  for (const span of scan.spans) {
    if (span.kind !== 'paletteVariable') continue;
    const nameAt = span.parts.find((part) => part.role === 'name');
    const valueAt = span.parts.find((part) => part.role === 'amount');
    if (!nameAt || !valueAt) continue;
    written.push({
      name: span.name,
      value: scan.text.slice(valueAt.from, valueAt.to),
      line: { from: span.from, to: span.to },
      nameAt: { from: nameAt.from, to: nameAt.to },
      valueAt: { from: valueAt.from, to: valueAt.to },
      repeated: seen.has(span.name),
    });
    seen.add(span.name);
  }
  return written;
}

/**
 * The round of variables a name leads into, each one's value reading the next, until one reads a
 * variable already on the way, or null where it leads into none. Such a round is filled in again
 * and again and never comes out, so a line reading it is sent with a reference still in it. Only the
 * first of the variables of a name counts, as only it is read; a name no variable has, a sheet's
 * item among them, ends the way.
 */
export function variableRoundFrom(name: string, variables: readonly PaletteVariable[]): string[] | null {
  const readsOf = variableReads(variables);
  const way: string[] = [];
  const done = new Set<string>();
  const follow = (at: string): string[] | null => {
    const back = way.indexOf(at);
    if (back >= 0) return [...way.slice(back), at];
    const reads = readsOf.get(at);
    if (done.has(at) || !reads) return null;
    way.push(at);
    for (const next of reads) {
      const round = follow(next);
      if (round) return round;
    }
    way.pop();
    done.add(at);
    return null;
  };
  return follow(name);
}

/**
 * The round a variable is on, from it round to it again, `A → B → A`, or null where it is on none,
 * though it may lead into one (see {@link variableRoundFrom}).
 */
export function variableRoundThrough(name: string, variables: readonly PaletteVariable[]): string | null {
  const readsOf = variableReads(variables);
  const cameFrom = new Map<string, string>();
  const waiting = [...(readsOf.get(name) ?? [])];
  for (const next of waiting) cameFrom.set(next, name);
  while (waiting.length > 0) {
    const at = waiting.shift() as string;
    if (at === name) {
      const route = [name];
      for (let step = cameFrom.get(name); step !== undefined && step !== name; step = cameFrom.get(step)) {
        route.unshift(step);
      }
      return [name, ...route].join(' → ');
    }
    for (const next of readsOf.get(at) ?? []) {
      if (cameFrom.has(next)) continue;
      cameFrom.set(next, at);
      waiting.push(next);
    }
  }
  return null;
}

/**
 * The names each variable's value reads from the speaker, by the variable's name: only the first
 * variable of a name, as only it is read.
 */
function variableReads(variables: readonly PaletteVariable[]): Map<string, string[]> {
  const reads = new Map<string, string[]>();
  for (const variable of variables) {
    if (reads.has(variable.name)) continue;
    reads.set(
      variable.name,
      referenceSites(variable.value)
        .filter((site) => !site.targeted)
        .map((site) => site.name)
    );
  }
  return reads;
}

/**
 * Finds what is wrong with how a palette being written sets its variables: a name set again, whose
 * later line is never read; variables reading one another round and round; a line written as a
 * variable with `=` that is not read as one, for an empty value or a name with a space or a brace in
 * it, and so is said as a line; and a variable that a sheet's item of the same name gives way to.
 * A line of `//` with no `=` is no variable meant, as a note left in a palette is, nor is one with
 * nothing or a space before its `=`, as a rule drawn across it with `//====` is.
 */
export function lintPaletteDefinitions(
  scan: ChatSyntaxScan,
  sheetHolds: (name: string) => boolean = () => false
): PaletteDefinitionFinding[] {
  const found: PaletteDefinitionFinding[] = [];
  const written = writtenVariables(scan);
  for (const variable of written) {
    if (variable.repeated) {
      found.push({ ...variable.nameAt, kind: 'duplicate', name: variable.name });
      continue;
    }
    const route = variableRoundThrough(variable.name, written);
    if (route) {
      found.push({ ...variable.nameAt, kind: 'round', name: variable.name, route });
    } else if (sheetHolds(variable.name)) {
      found.push({ ...variable.nameAt, kind: 'shadowsItem', name: variable.name });
    }
  }
  let at = 0;
  for (const line of scan.text.split('\n')) {
    const miss = missedVariable(line);
    if (miss) found.push({ from: at + miss.from, to: at + line.trimEnd().length, kind: miss.kind, name: miss.name });
    at += line.length + 1;
  }
  return found.sort((a, b) => a.from - b.from);
}

/**
 * Why a line written as a palette's variable is not read as one, and where it starts; null for a line
 * that is one, or that was not written as one.
 */
function missedVariable(line: string): { kind: 'noValue' | 'badName'; name: string; from: number } | null {
  if (paletteVariableSite(line)) return null;
  const written = /^(\s*)[/／]{2}([^=＝]*)[=＝](.*)$/.exec(line);
  if (!written) return null;
  const name = written[2];
  if (name.length < 1 || /^\s/.test(name)) return null;
  if (/[\s{}｛｝]/.test(name.trimEnd())) return { kind: 'badName', name: name.trim(), from: written[1].length };
  return written[3].trim().length < 1 ? { kind: 'noValue', name: name.trim(), from: written[1].length } : null;
}
