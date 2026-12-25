// SPDX-License-Identifier: GPL-3.0-or-later
/** How long an entry counts as new. */
export const NEW_FOR_DAYS = 60;

/**
 * Whether `addedOn` is within {@link NEW_FOR_DAYS} of `now` (epoch ms). Takes the
 * clock as an argument so nothing that renders a badge depends on the real date.
 */
export function isNew(addedOn: string | undefined, now: number): boolean {
  if (!addedOn) return false;
  const added = Date.parse(`${addedOn}T00:00:00Z`);
  if (Number.isNaN(added)) return false;
  const age = now - added;
  return age >= 0 && age <= NEW_FOR_DAYS * 86_400_000;
}
