/** The page a report goes to unless a deployment names another. */
export const DEFAULT_REPORT_URL = 'https://github.com/Xelltis/udonarium_axe/issues/new';

/** The form of the repository a report is written into. */
const ISSUE_FORM = 'bug_report.yml';
/** How long an address may be, in the bytes it is sent as; GitHub turns away one a little longer than this. */
export const MAX_REPORT_URL_BYTES = 7500;
const TITLE_LENGTH = 60;

/** One thing said of where the fault came about. */
export interface ReportFact {
  /** Which field of the form it belongs in. */
  readonly field: 'version' | 'env' | 'peers';
  readonly label: string;
  readonly value: string;
}

/** What a report says, each part as the reader left it. */
export interface FaultReport {
  readonly what: string;
  readonly how: string;
  readonly facts: readonly ReportFact[];
  /** The faults sent along, oldest first, already without anything private. */
  readonly faults: readonly string[];
}

/** The headings a report is written under, in the language of the screen. */
export interface ReportHeadings {
  readonly what: string;
  readonly how: string;
  readonly facts: string;
  readonly faults: string;
}

/** Where an address leads, and what had to be left out of it for it to be taken. */
export interface ReportAddress {
  readonly url: string;
  /** How many of the oldest faults were left out. */
  readonly faultsLeftOut: number;
  /** Whether what the reader wrote had to be cut short as well. */
  readonly cut: boolean;
}

/**
 * The page a report goes to, as the config of the deployment has it: `report.url`, the repository of the app where it
 * is not written, and null where it is written empty or is no address of the web, which leaves only copying the words.
 */
export function reportUrlOf(config: unknown): string | null {
  const report = (config as { report?: { url?: unknown } } | null | undefined)?.report;
  if (report?.url === undefined) return DEFAULT_REPORT_URL;
  if (typeof report.url !== 'string') return null;
  return /^https?:\/\/\S+$/.test(report.url) ? report.url : null;
}

/** The whole report as words to paste somewhere, with only the parts that say something. */
export function reportText(report: FaultReport, headings: ReportHeadings): string {
  const parts = [
    [headings.what, report.what.trim()],
    [headings.how, report.how.trim()],
    [headings.facts, report.facts.map((fact) => `- ${fact.label}: ${fact.value}`).join('\n')],
    [headings.faults, faultBlock(report.faults)],
  ];
  return parts
    .filter(([, body]) => body !== '')
    .map(([heading, body]) => `## ${heading}\n${body}`)
    .join('\n\n');
}

/** Whether an address is the page of a repository's new issue, whose form can be filled in through it. */
export function isIssueForm(url: string): boolean {
  return /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/new\/?$/.test(url);
}

/**
 * The address that opens the form of a new issue with the report written into its fields, for the reader to look over
 * and send. Any other page is opened as it is, having no fields this knows of.
 *
 * An address too long to be taken loses the oldest faults first, and then the end of what the reader wrote.
 */
export function reportAddress(url: string, report: FaultReport): ReportAddress {
  if (!isIssueForm(url)) return { url, faultsLeftOut: 0, cut: false };

  let faults = report.faults;
  while (faults.length > 0 && isTooLong(addressOf(url, { ...report, faults }))) faults = faults.slice(1);
  let kept: FaultReport = { ...report, faults };
  let cut = false;
  while (isTooLong(addressOf(url, kept)) && (kept.what.length > 1 || kept.how.length > 1)) {
    kept = { ...kept, what: shorter(kept.what), how: shorter(kept.how) };
    cut = true;
  }
  return { url: addressOf(url, kept), faultsLeftOut: report.faults.length - faults.length, cut };
}

function addressOf(url: string, report: FaultReport): string {
  const title = report.what.trim().split('\n')[0].slice(0, TITLE_LENGTH);
  const query = new URLSearchParams({ template: ISSUE_FORM, title: `[Bug]: ${title}` });
  const fields: Record<string, string> = {
    summary: report.what.trim(),
    steps: report.how.trim(),
    actual: faultBlock(report.faults),
    version: valuesOf(report, 'version').join(' / '),
    env: valuesOf(report, 'env').join(' / '),
    peers: valuesOf(report, 'peers').join(' / '),
  };
  for (const [field, words] of Object.entries(fields)) if (words !== '') query.set(field, words);
  return `${url}?${query}`;
}

function valuesOf(report: FaultReport, field: ReportFact['field']): string[] {
  return report.facts.filter((fact) => fact.field === field).map((fact) => fact.value);
}

function faultBlock(faults: readonly string[]): string {
  return faults.length > 0 ? `\`\`\`\n${faults.join('\n')}\n\`\`\`` : '';
}

/** An address is ASCII once written, so its bytes are its letters. */
function isTooLong(address: string): boolean {
  return address.length > MAX_REPORT_URL_BYTES;
}

function shorter(words: string): string {
  const letters = [...words];
  return letters.length > 1 ? `${letters.slice(0, Math.floor(letters.length * 0.8)).join('')}…` : words;
}
