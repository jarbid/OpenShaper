// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The parts of a step's panel that are more than one control: a group under a heading, and a section that is shut until it
 * is wanted. Both carry the link to the docs that explain them (`help-text.ts`, by the tool's `SectionId`).
 */
import { Disclosure } from '@openshaper/ui';
import { useState, type ReactNode, type Ref } from 'react';
import { sectionHelp } from '../help-text';
import { DocsHelpLink } from '../help-tips';
import { readStored, writeStored } from '../persisted';
import type { SectionId } from '../sidebar-sections';

function Learn({ title, section }: { title: string; section: SectionId }) {
  const entry = sectionHelp(section);
  return entry ? <DocsHelpLink topic={title} entry={entry} /> : null;
}

export function PanelGroup({
  title,
  section,
  groupRef,
  children,
}: {
  title: string;
  /** The tool this is, for its help. */
  section: SectionId;
  groupRef?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  return (
    // the scroll margins are for Board ▸ Resize…, which scrolls the size into the sheet
    <section
      ref={groupRef}
      aria-label={title}
      className="flex scroll-mb-14 scroll-mt-14 flex-col gap-2"
    >
      <div className="flex min-h-7 items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Learn title={title} section={section} />
      </div>
      {children}
    </section>
  );
}

/** Shut until it is opened, and then as it was left. */
export function PanelSection({
  title,
  section,
  summary,
  marked,
  children,
}: {
  title: string;
  section: SectionId;
  /** What it holds, readable while it is shut. */
  summary?: string;
  /** It holds something the board would not have by itself (a trace image). */
  marked?: boolean;
  children: ReactNode;
}) {
  const key = `bs.panelSection.${section}`;
  const [open, setOpen] = useState<boolean>(() => readStored(key, false, (v) => v === true));
  return (
    <Disclosure
      title={title}
      headingLevel={3}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        writeStored(key, next);
      }}
      summary={summary}
      marked={marked}
      action={<Learn title={title} section={section} />}
    >
      {children}
    </Disclosure>
  );
}
