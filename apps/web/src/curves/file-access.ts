// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board's file on this computer. Where the browser can write to a file the person chooses (the File System Access
 * API), a board is saved to the same file again without asking; elsewhere it is downloaded.
 */

/** The part of a file handle used here: the DOM's types do not have the pickers yet. */
export interface FileHandle {
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void> }>;
}

interface Pickers {
  showOpenFilePicker?: () => Promise<FileHandle[]>;
  showSaveFilePicker?: (options: object) => Promise<FileHandle>;
}
const pickers = (): Pickers => window as unknown as Pickers;

const cancelled = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';

export const fileNameOf = (name: string): string =>
  // characters a file's name cannot have
  `${name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'board'}.board.json`;

export function download(text: string, fileName: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  // Safari and Firefox start the download later: revoking at once can cancel it
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Writes a board's text to `handle`, or to a file the person picks now. Gives the file written to, null where it was
 * downloaded instead, and undefined where the person thought better of it.
 */
export async function saveText(
  text: string,
  fileName: string,
  handle: FileHandle | null,
): Promise<FileHandle | null | undefined> {
  let to = handle;
  if (!to) {
    const { showSaveFilePicker } = pickers();
    if (!showSaveFilePicker) {
      download(text, fileName);
      return null;
    }
    try {
      to = await showSaveFilePicker.call(window, {
        suggestedName: fileName,
        types: [{ description: 'OpenShaper board', accept: { 'application/json': ['.json'] } }],
      });
    } catch (e) {
      if (cancelled(e)) return undefined;
      throw e;
    }
  }
  const out = await to.createWritable();
  await out.write(text);
  await out.close();
  return to;
}

/** The browser's own picker for opening, where it has one: what it opens can be saved to again. */
export function pickFile(): Promise<{ file: File; handle: FileHandle } | undefined> | null {
  const { showOpenFilePicker } = pickers();
  if (!showOpenFilePicker) return null;
  return showOpenFilePicker.call(window).then(
    async ([handle]) => ({ file: await handle!.getFile(), handle: handle! }),
    (e: unknown) => {
      if (cancelled(e)) return undefined;
      throw e;
    },
  );
}
