/** The endings a map drawn for a virtual table is written under by the tools that draw them. All hold the same. */
const MAP_FILE_NAME = /\.(?:dd2vtt|uvtt|df2vtt)$/i;

/** What a picker of such maps takes. */
export const MAP_FILE_ACCEPT = '.dd2vtt,.uvtt,.df2vtt';

/** Whether a file is a map drawn for a virtual table, with its walls, doors and lights, by its name. */
export function isMapFileName(name: string): boolean {
  return MAP_FILE_NAME.test(name);
}
