// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a tester is asked to try, what they have said of it, and the report they copy. All of it is kept in this browser
 * and none of it is sent anywhere.
 */
import { CHANNELS_IN_LIST } from './ChannelsPanel';
import { SIDES_ON_SCREEN } from './SideSwitch';
import { readStored, writeStored } from '../persisted';

/** The version of the app that is running: the commit it was built from (`vite.config.ts`). */
declare const __BUILD_COMMIT__: string | undefined;
export const VERSION: string =
  typeof __BUILD_COMMIT__ === 'string' && __BUILD_COMMIT__ ? __BUILD_COMMIT__ : 'unknown';

export const TASKS = [
  {
    id: 'start',
    text: 'Start from the board nearest to one you know (File, under New board) and give it your length, width and thickness. Are the litres what you would expect?',
  },
  { id: 'outline', text: 'Change the outline: drag a point, and pick another tail.' },
  { id: 'rocker', text: 'Change the rocker, and the thickness along the board.' },
  {
    id: 'rails',
    text: 'Pick a deck and a rail, and add a hard line: under Fine tune, More hard lines.',
  },
  {
    id: 'bottom',
    text: `Put ${CHANNELS_IN_LIST ? 'a concave, a vee or channels' : 'a concave or a vee'} into the bottom. Does the cross-section show what you expect?`,
  },
  {
    id: 'fins',
    text: 'Pick fins and the fin system you use, and move a fin. If you have such a box at hand: are the size of the hole and its place under the fin right?',
  },
  ...(SIDES_ON_SCREEN
    ? [
        {
          id: 'sides',
          text: 'Make the two sides different: untick Both sides the same, then give one side another tail or rail.',
        } as const,
      ]
    : []),
  { id: 'look', text: 'Turn the board in 3D, and pick another Look for it.' },
  { id: 'file', text: 'Save it to a file, and open that file again.' },
  {
    id: 'export',
    text: 'Make the file or paper you would use in the shaping room (PDF, DXF, STEP, STL). Is it right?',
  },
  {
    id: 'old',
    text: 'Open one of your old boards (.brd, .s3dx, .srf …). Does it look like your board, and is the report clear?',
  },
] as const;

export const QUESTIONS = [
  { id: 'hard', text: 'What was hard to find, or looked wrong?' },
  { id: 'miss', text: 'What do you miss from the tool you use now?' },
] as const;

export type Mark = 'worked' | 'failed';

export interface Answers {
  readonly marks: Readonly<Record<string, Mark>>;
  /** Of the tasks and of the two questions, by their ids. */
  readonly notes: Readonly<Record<string, string>>;
  /** The board's shape goes into the report. */
  readonly board: boolean;
}

export const NO_ANSWERS: Answers = { marks: {}, notes: {}, board: true };

const KEY = 'bs.curves.tryit';

const only = <T>(v: unknown, is: (x: unknown) => x is T): Record<string, T> =>
  Object.fromEntries(Object.entries((v ?? {}) as object).filter((e): e is [string, T] => is(e[1])));

export const readAnswers = (): Answers =>
  readStored(KEY, NO_ANSWERS, (v) => {
    const a = v as Partial<Answers> | null;
    if (typeof a !== 'object' || a === null) return NO_ANSWERS;
    return {
      marks: only(a.marks, (m): m is Mark => m === 'worked' || m === 'failed'),
      notes: only(a.notes, (n): n is string => typeof n === 'string'),
      board: a.board !== false,
    };
  });

export const keepAnswers = (answers: Answers): boolean => writeStored(KEY, answers);

export interface Facts {
  readonly version: string;
  readonly date: string;
  readonly browser: string;
  readonly screen: string;
  readonly graphics: string;
  readonly lastDrag: string;
  readonly units: string;
  /** The board as a share link; null: it is not put in. */
  readonly link: string | null;
}

const MARKED: Record<Mark | 'none', string> = {
  worked: 'Worked',
  failed: 'DID NOT WORK',
  none: 'Not tried',
};

export function reportText({ marks, notes }: Answers, facts: Facts): string {
  const note = (id: string): string[] => {
    const text = notes[id]?.trim();
    return text ? text.split('\n').map((line) => `   ${line}`) : [];
  };
  return [
    'OpenShaper tester report',
    '',
    `Version: ${facts.version}`,
    `Date: ${facts.date}`,
    `Browser: ${facts.browser}`,
    `Screen: ${facts.screen}`,
    `Graphics: ${facts.graphics}`,
    `Last drag: ${facts.lastDrag}`,
    `Units: ${facts.units}`,
    '',
    ...TASKS.flatMap((t, i) => [
      `${i + 1}. [${MARKED[marks[t.id] ?? 'none']}] ${t.text}`,
      ...note(t.id),
    ]),
    ...QUESTIONS.flatMap((q) => ['', q.text, ...(note(q.id).length ? note(q.id) : ['   -'])]),
    ...(facts.link ? ['', `The board: ${facts.link}`] : []),
    '',
  ].join('\n');
}

/** The graphics card as WebGL names it. */
export function graphicsName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'unknown';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name: unknown = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return typeof name === 'string' && name ? name : 'unknown';
  } catch {
    return 'unknown';
  }
}
