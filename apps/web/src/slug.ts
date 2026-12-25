// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Turn a board model name into a safe download-filename stem: lowercase,
 * non-alphanumerics collapsed to single hyphens, edges trimmed. Falls back to
 * 'board' when the name is missing or has nothing usable in it.
 */
export function slugifyName(name: string | undefined): string {
  const slug = (name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'board';
}
