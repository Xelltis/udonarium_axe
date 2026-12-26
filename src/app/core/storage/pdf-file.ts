/** Whether a file is a PDF, by what its browser takes it for or, where it does not know, by its name. */
export function isPdfFile(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}
