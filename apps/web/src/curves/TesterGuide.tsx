// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * "Try this version": a sheet beside the board with things to try, a place to say how they went, and a report to copy.
 * It is not a dialog: the board stays in use beside it.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import type { CurvesStore } from '@openshaper/store/curves';
import { Button, cn, Textarea } from '@openshaper/ui';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import type { DragTimes } from './timed-drag';
import { download } from './file-access';
import { ToolPanel } from './parts';
import {
  graphicsName,
  keepAnswers,
  NO_ANSWERS,
  QUESTIONS,
  readAnswers,
  reportText,
  TASKS,
  VERSION,
  type Answers,
  type Mark,
} from './tester-report';

const NOTE = 'min-h-9 text-xs';

export function TesterGuide({
  store,
  lastDrag,
  units,
  linkOf,
  onClose,
}: {
  store: CurvesStore;
  lastDrag: DragTimes | null;
  /** What lengths are shown in. */
  units: string;
  /** The board as a share link; without it the report has no board. */
  linkOf?: ((name: string, board: CurvesBoard) => Promise<string | null>) | undefined;
  onClose: () => void;
}) {
  const [answers, setAnswers] = useState(readAnswers);
  const [said, setSaid] = useState('');
  /** The report, shown to be copied by hand where the browser would not. */
  const [byHand, setByHand] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const name = useStore(store, (s) => s.name);
  const board = useStore(store, (s) => s.board);
  const editing = useStore(store, (s) => s.editing);
  // made before the click: a browser may refuse the clipboard after a wait
  useEffect(() => {
    if (!linkOf || !answers.board || editing) return;
    let latest = true;
    linkOf(name, board).then(
      (made) => latest && setLink(made),
      () => latest && setLink(null),
    );
    return () => {
      latest = false;
    };
  }, [linkOf, name, board, editing, answers.board]);

  const put = (next: Answers) => {
    setAnswers(next);
    keepAnswers(next);
    setSaid('');
    setByHand(null);
  };
  const mark = (id: string, to: Mark) => {
    const marks = { ...answers.marks };
    if (marks[id] === to) delete marks[id];
    else marks[id] = to;
    put({ ...answers, marks });
  };
  const note = (id: string, text: string) =>
    put({ ...answers, notes: { ...answers.notes, [id]: text } });

  const report = () =>
    reportText(answers, {
      version: VERSION,
      date: new Date().toISOString().slice(0, 10),
      browser: navigator.userAgent,
      screen: `${window.innerWidth} × ${window.innerHeight} window, ${window.screen.width} × ${window.screen.height} screen, sharpness ${window.devicePixelRatio}`,
      graphics: graphicsName(),
      lastDrag: lastDrag
        ? `${lastDrag.usual.toFixed(0)} ms, slowest ${lastDrag.slow.toFixed(0)} ms`
        : 'none yet',
      units,
      link: linkOf && answers.board ? link : null,
    });
  const copy = async () => {
    const text = report();
    try {
      await navigator.clipboard.writeText(text);
      setByHand(null);
      setSaid('Copied. Send it to whoever invited you.');
    } catch {
      setByHand(text);
      setSaid('This browser would not copy it: copy the text below.');
    }
  };

  return (
    // what is typed here is the tester's own: kept out of analytics
    <aside
      aria-label="Try this version"
      data-testid="tester-guide"
      className="ph-no-capture flex min-h-0 w-80 shrink-0 flex-col max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:w-[min(20rem,92vw)] max-lg:p-2"
    >
      <ToolPanel title="Try this version">
        <Button
          size="sm"
          variant="ghost"
          aria-label="Close the guide"
          className="-mt-1 self-end"
          onClick={onClose}
        >
          <X aria-hidden className="size-4" />
        </Button>
        <p className="text-sm">
          This is an early version. Try what you like of these. Tick what worked, write what didn’t.
          Nothing is sent: at the end you copy the report and send it to whoever invited you.
        </p>
        <ol className="flex flex-col gap-3">
          {TASKS.map((task, i) => (
            <li key={task.id} className="flex flex-col gap-1.5 border-t border-border pt-2">
              <p className="text-sm">
                {i + 1}. {task.text}
              </p>
              <div role="group" aria-label={`Task ${i + 1}`} className="flex gap-1.5">
                {(
                  [
                    ['worked', 'Worked'],
                    ['failed', 'Didn’t work'],
                  ] as const
                ).map(([value, label]) => (
                  <Button
                    key={value}
                    size="sm"
                    variant={answers.marks[task.id] === value ? 'default' : 'outline'}
                    aria-pressed={answers.marks[task.id] === value}
                    onClick={() => mark(task.id, value)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <Textarea
                aria-label={`Note on task ${i + 1}`}
                placeholder="A note"
                rows={1}
                className={NOTE}
                value={answers.notes[task.id] ?? ''}
                onChange={(e) => note(task.id, e.target.value)}
              />
            </li>
          ))}
        </ol>
        {QUESTIONS.map((q) => (
          <label key={q.id} className="flex flex-col gap-1.5 text-sm">
            {q.text}
            <Textarea
              rows={3}
              className="text-xs"
              value={answers.notes[q.id] ?? ''}
              onChange={(e) => note(q.id, e.target.value)}
            />
          </label>
        ))}
        {linkOf && (
          <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={answers.board}
              onChange={(e) => put({ ...answers, board: e.target.checked })}
              className="accent-[var(--primary)]"
            />
            Put this board in: the board’s shape goes into the report
          </label>
        )}
        <Button size="sm" onClick={() => void copy()}>
          Copy the report
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => download(report(), 'openshaper-report.txt', 'text/plain')}
        >
          Save it as a text file
        </Button>
        <p role="status" className={cn('text-sm', !said && 'sr-only')}>
          {said}
        </p>
        {byHand !== null && (
          <Textarea
            aria-label="The report"
            readOnly
            rows={8}
            className="text-xs"
            value={byHand}
            onFocus={(e) => e.target.select()}
          />
        )}
        <Button size="sm" variant="ghost" onClick={() => put(NO_ANSWERS)}>
          Start again
        </Button>
        <p className="text-xs text-muted-foreground">Version {VERSION}</p>
      </ToolPanel>
    </aside>
  );
}
