// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The File menu of the new screen, the board's name beside it, and the other ways to a file: Ctrl/Cmd+S and +O, and a
 * file dropped on the window.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import { Button, Input } from '@openshaper/ui';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
} from 'react';
import { localizeLengths, type LengthUnit } from '../lengths';
import { menuCommand, type Command } from '../CommandPalette';
import { MenuButton, MenuGroup, MenuItemRow, MenuSeparator } from '../menu-button';
import { clearSharedCurves, peekSharedCurves } from '../share-bootstrap';
import { matches, OPEN_SHORTCUT, SAVE_SHORTCUT } from '../shortcut-keys';
import type { Desk } from './board-desk';
import { STARTERS } from './engine';
import { pickFile } from './file-access';
import { readOlderBoards, type OlderBoard } from './older-boards';
import { LookDialog } from './LookDialog';
import { ResizeDialog } from './ResizeDialog';
import { ShareDialog } from './ShareDialog';

const when = (at: number): string =>
  new Date(at).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

const SHARE = 'Share as a link…';
const THERE = 'from the normal editor';
const COLOURS = 'Colours and grid…';

export function FileMenu({
  desk,
  units,
  canSave,
  onOpen,
  onTry,
  offer,
}: {
  desk: Desk;
  units: LengthUnit;
  /** Not on a phone, which only looks at boards. */
  canSave: boolean;
  /** Another board is on the desk. */
  onOpen: () => void;
  /** Opens the tester's guide: here on a narrow screen, where the head has no room for its button. */
  onTry: () => void;
  /** Gives the command palette what this menu offers. */
  offer?: Ref<() => Command[]>;
}) {
  const view = useSyncExternalStore(desk.subscribe, desk.view);
  const input = useRef<HTMLInputElement>(null);
  const [resizing, setResizing] = useState(false);
  const [sharing, setSharing] = useState<CurvesBoard | null>(null);
  const [colouring, setColouring] = useState(false);
  const [older, setOlder] = useState<readonly OlderBoard[]>([]);
  useEffect(() => void readOlderBoards().then(setOlder), []);

  const put = useCallback(
    async (open: () => void | Promise<void>) => {
      const before = desk.view().opened;
      await open();
      if (desk.view().opened !== before) onOpen();
    },
    [desk, onOpen],
  );
  // the link the page was opened with
  useEffect(() => {
    const payload = peekSharedCurves();
    if (payload === null) return;
    clearSharedCurves();
    void put(() => desk.openShared(payload));
  }, [desk, put]);
  const choose = useCallback(() => {
    const picked = pickFile();
    if (!picked) return input.current?.click();
    void put(async () => {
      try {
        const got = await picked;
        if (got) await desk.openFile(got.file, got.handle);
      } catch {
        desk.openFailed();
      }
    });
  }, [desk, put]);
  const openFile = useCallback(
    (file: File | undefined) => {
      if (file) void put(() => desk.openFile(file).catch(() => desk.openFailed()));
    },
    [desk, put],
  );
  const openOlder = ({ name, file }: OlderBoard) => openFile(new File([file], `${name}.board`));
  const save = useCallback(
    (copy: boolean) => {
      // a number or the name still being typed is taken first
      (document.activeElement as HTMLElement | null)?.blur();
      void desk.save(copy);
    },
    [desk],
  );

  const share = () => setSharing(desk.store.getState().board);
  useImperativeHandle(offer, () => () => {
    return [
      ...STARTERS.map((s) =>
        menuCommand('New board', s.name, () => void put(() => desk.openNew(s.name))),
      ),
      ...view.recent.map((k) => ({
        ...menuCommand('Recent boards', k.name, () => void put(() => desk.openRecent(k.id))),
        id: k.id,
      })),
      ...older.map((k, i) => ({
        ...menuCommand('Recent boards', `${k.name}, ${THERE}`, () => openOlder(k)),
        id: `older-${i}`,
      })),
      { ...menuCommand('File', 'Open…', choose), shortcut: OPEN_SHORTCUT.keys },
      ...(canSave
        ? [
            { ...menuCommand('File', 'Save', () => save(false)), shortcut: SAVE_SHORTCUT.keys },
            menuCommand('File', 'Save a copy as…', () => save(true)),
            {
              ...menuCommand('File', 'Resize…', () => setResizing(true)),
              keywords: [
                'scale',
                'dimensions',
                'stretch',
                'length',
                'width',
                'thickness',
                'volume',
              ],
            },
          ]
        : []),
      { ...menuCommand('File', SHARE, share), keywords: ['send', 'copy link', 'url'] },
      { ...menuCommand('File', COLOURS, () => setColouring(true)), keywords: ['settings'] },
    ];
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matches(SAVE_SHORTCUT, e, false)) {
        // never the browser's own "save this page"
        e.preventDefault();
        if (canSave && !e.repeat) save(false);
      } else if (matches(OPEN_SHORTCUT, e, false)) {
        e.preventDefault();
        if (!e.repeat) choose();
      }
    };
    const hasFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const onDrag = (e: DragEvent) => {
      if (hasFile(e)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      openFile(e.dataTransfer!.files[0]);
    };
    const onHide = () => desk.keep();
    window.addEventListener('keydown', onKey);
    window.addEventListener('dragover', onDrag);
    window.addEventListener('drop', onDrop);
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('dragover', onDrag);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [desk, canSave, save, choose, openFile]);

  return (
    <>
      <MenuButton label="File" trigger="File">
        <MenuGroup label="New board">
          {STARTERS.map((s) => (
            <MenuItemRow
              key={s.name}
              role="menuitem"
              onSelect={() => void put(() => desk.openNew(s.name))}
            >
              {s.name}
            </MenuItemRow>
          ))}
        </MenuGroup>
        <MenuSeparator />
        <div className="sm:hidden">
          <MenuItemRow role="menuitem" onSelect={onTry}>
            Try this version
          </MenuItemRow>
        </div>
        <MenuItemRow role="menuitem" hint={OPEN_SHORTCUT.keys} onSelect={choose}>
          Open…
        </MenuItemRow>
        {canSave && (
          <>
            <MenuItemRow role="menuitem" hint={SAVE_SHORTCUT.keys} onSelect={() => save(false)}>
              Save
            </MenuItemRow>
            <MenuItemRow role="menuitem" onSelect={() => save(true)}>
              Save a copy as…
            </MenuItemRow>
            <MenuItemRow role="menuitem" onSelect={() => setResizing(true)}>
              Resize…
            </MenuItemRow>
          </>
        )}
        <MenuItemRow role="menuitem" onSelect={share}>
          {SHARE}
        </MenuItemRow>
        <MenuItemRow role="menuitem" onSelect={() => setColouring(true)}>
          {COLOURS}
        </MenuItemRow>
        {view.recent.length + older.length > 0 && (
          <>
            <MenuSeparator />
            <MenuGroup label="Recent boards">
              {view.recent.map((k) => (
                <MenuItemRow
                  key={k.id}
                  role="menuitem"
                  onSelect={() => void put(() => desk.openRecent(k.id))}
                >
                  {k.name} <span className="text-xs text-muted-foreground">{when(k.at)}</span>
                </MenuItemRow>
              ))}
              {older.map((k, i) => (
                <MenuItemRow key={i} role="menuitem" onSelect={() => openOlder(k)}>
                  {k.name}{' '}
                  <span className="text-xs text-muted-foreground">
                    {when(k.at)}, {THERE}
                  </span>
                </MenuItemRow>
              ))}
            </MenuGroup>
          </>
        )}
      </MenuButton>
      {resizing && (
        <ResizeDialog store={desk.store} units={units} onClose={() => setResizing(false)} />
      )}
      <input
        ref={input}
        type="file"
        className="hidden"
        data-testid="curves-open-file"
        onChange={(e) => {
          openFile(e.target.files?.[0]);
          // the same file can be chosen again
          e.target.value = '';
        }}
      />
      {canSave ? (
        <Name key={view.name} name={view.name} onRename={desk.rename} />
      ) : (
        <span className="max-w-40 truncate text-sm font-medium">{view.name}</span>
      )}
      <span role="status" className={view.converting ? 'text-sm' : 'sr-only'}>
        {view.converting && 'Converting…'}
      </span>
      {canSave && view.changed && (
        <span
          role="img"
          aria-label="Changed since it was last saved to a file"
          title="Changed since it was last saved to a file"
          className="-ml-1 text-primary"
        >
          ●
        </span>
      )}
      {view.visiting && (
        <div className="order-last flex basis-full flex-wrap items-center gap-2 px-1.5 text-sm">
          <span>A board shared with you, to look at.</span>
          <Button size="sm" onClick={desk.keepShared}>
            Keep as my own board
          </Button>
        </div>
      )}
      {sharing && <ShareDialog name={view.name} board={sharing} onClose={() => setSharing(null)} />}
      {colouring && <LookDialog onClose={() => setColouring(false)} />}
      {view.notice && (
        <div role="alert" className="order-last flex basis-full items-center gap-2 px-1.5 text-sm">
          <span>{localizeLengths(view.notice, units)}</span>
          <Button size="sm" variant="secondary" onClick={desk.dismiss}>
            OK
          </Button>
        </div>
      )}
    </>
  );
}

/** The board's name, which names its file. Taken on Enter and on leaving the field; Escape puts it back. */
function Name({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [text, setText] = useState(name);
  return (
    <Input
      aria-label="Board name"
      className="w-40"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        onRename(text);
        // what was not taken goes back
        setText(name);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setText(name);
          e.stopPropagation();
        }
      }}
    />
  );
}
