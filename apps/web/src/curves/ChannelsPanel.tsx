// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What only channels have in the panel of the bottom: the list of usual sets, the card of the set the board has, and
 * under Fine tune its shape across.
 */
import {
  CHANNEL_CHOICES,
  channelsIn,
  channelWidths,
  contourDepth,
  contoursIn,
  readChannels,
  readSet,
  runsOff,
  type ChannelProfile,
  type CurvesStore,
} from '@openshaper/store/curves';
import { Select } from '@openshaper/ui';
import { useStore } from 'zustand';
import type { EditGroup } from '../components/num-field';
import { PickList } from '../components/pick-list';
import { SpecRow } from '../components/spec-row';
import { fmtLen, type LengthUnit } from '../lengths';
import { CHANNEL_PICTURES } from './channel-pictures';
import { READER } from './engine';
import { Length, Named, Share, Slider } from './panel-parts';

/** Whether the list of sets is shown in the Bottom step. A board that has a set has its card either way. */
export const CHANNELS_IN_LIST = true;

/** The deepest the slider goes, cm: half an inch, the deepest that is made. */
const DEEPEST = 1.27;

export function ChannelList({
  store,
  onContour,
}: {
  store: CurvesStore;
  onContour: (i: number) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const { id, usual } = readChannels(board, READER);
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">Channels</h3>
      <PickList
        label="Channels"
        testId="curves-channels"
        choices={CHANNEL_CHOICES}
        pictures={CHANNEL_PICTURES}
        columns={4}
        value={id}
        changed={!usual}
        none="Channels of your own."
        onChoose={(to) => {
          store.getState().chooseChannels(to);
          // the new set is the one to work on
          const made = channelsIn(store.getState().board);
          onContour(made?.i ?? 0);
        }}
      />
    </section>
  );
}

/** How deep the set is, and where it starts and is fully deep: what is inside its card besides the tail. */
export function ChannelNumbers({
  store,
  i,
  units,
  edit,
}: {
  store: CurvesStore;
  /** The number of the contour that the set is. */
  i: number;
  units: LengthUnit;
  edit: EditGroup;
}) {
  const board = useStore(store, (s) => s.board);
  const set = contoursIn(board)[i];
  if (set?.kind !== 'channels') return null;
  const { refused } = readSet(board, set, READER);
  const { length } = board;
  const depth = contourDepth(set, length, READER);
  const { setContourDepth, moveContour, moveContourEnd } = store.getState();
  return (
    <>
      {refused && (
        <p role="alert" className="text-xs text-destructive">
          {refused}
        </p>
      )}
      <Slider
        name="Depth"
        value={depth}
        max={Math.max(DEEPEST, depth)}
        step={0.05}
        said={fmtLen(depth, units)}
        edit={edit}
        onSet={(cm) => setContourDepth(i, cm)}
      />
      <Length
        name="Starts, from the tail"
        value={set.places[3] * length}
        units={units}
        edit={edit}
        onSet={(x) => moveContourEnd(i, 'nose', x)}
      />
      {set.places[2] < 1 && (
        <Length
          name="Fully deep from"
          value={set.places[2] * length}
          units={units}
          edit={edit}
          onSet={(x) => moveContour(i, 'fade', x)}
        />
      )}
      {!runsOff(set) && (
        <p className="text-xs text-muted-foreground">They close before the tail.</p>
      )}
    </>
  );
}

const PROFILES: Readonly<Record<ChannelProfile, string>> = {
  wedge: 'Wedge',
  round: 'Round',
  flat: 'Flat floor',
};

export function ChannelShape({
  store,
  i,
  units,
  edit,
}: {
  store: CurvesStore;
  i: number;
  units: LengthUnit;
  edit: EditGroup;
}) {
  const board = useStore(store, (s) => s.board);
  const set = contoursIn(board)[i];
  if (set?.kind !== 'channels') return null;
  const widths = channelWidths(board, i, READER);
  const { setChannelProfile, setChannelCount, setChannelWall, setChannelFlat } = store.getState();
  return (
    <>
      <Named name="Shape across">
        <Select
          aria-label="Shape across"
          value={set.profile}
          onChange={(e) => setChannelProfile(i, e.target.value as ChannelProfile)}
        >
          {Object.entries(PROFILES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      </Named>
      <Named name="To a side">
        <Select
          aria-label="To a side"
          value={set.each}
          onChange={(e) => setChannelCount(i, Number(e.target.value))}
        >
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </Select>
      </Named>
      {set.profile !== 'round' && (
        <Share name="Wall" value={set.wall} edit={edit} onSet={(wall) => setChannelWall(i, wall)} />
      )}
      {widths && set.each > 1 && (
        <Length
          name="Flat between"
          value={widths.flat}
          units={units}
          edit={edit}
          onSet={(cm) => setChannelFlat(i, cm)}
        />
      )}
      {widths && <SpecRow label="Each channel" value={fmtLen(widths.wide, units)} />}
      {set.profile !== 'round' && (
        <p className="text-xs text-muted-foreground">
          {set.profile === 'wedge' && 'A wedge has its steep wall on the rail’s side. '}
          {set.profile === 'wedge' ? 'The wall is a share' : 'Each wall is a share'} of a channel’s
          width.
        </p>
      )}
    </>
  );
}
