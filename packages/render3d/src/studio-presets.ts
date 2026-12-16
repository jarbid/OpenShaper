// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Lighting rigs as data: exposure, backdrop, direct-light levels and the procedural
 * light-former panels baked into the image-based-lighting cubemap.
 *
 * Pure (no three, no React) so the rigs can be unit-tested and so `Board3DView` and
 * the web app's option lists read one definition. Nothing here loads an image: the
 * environment is built from the panels below, which keeps the viewport offline-safe
 * (the service worker never has to precache an HDR).
 *
 * World axes follow the board: X tail→nose, Y rail→rail, Z up. Panel positions are
 * directions on a sphere of radius ~10 around the board, not centimetres — the
 * cubemap only cares about where the light is and how large it looks.
 */

/**
 * Lighting rig. `shaping-bay` (blue walls) and `shaping-bay-grey` (charcoal walls) model a
 * narrow shaping room: dark walls, a pale dusty floor and two LED strips along the side
 * benches, parallel to the board.
 */
export type LightingPreset = 'studio' | 'shaping-bay' | 'shaping-bay-grey' | 'neutral' | 'outdoor';

export interface PanelSpec {
  form: 'rect' | 'circle';
  color: string;
  intensity: number;
  position: [number, number, number];
  /** Rect: [width, height]; circle: [radius, radius]. Local X is the panel's long axis. */
  scale: [number, number];
}

export interface DirectLight {
  /** Direction from the board towards the light, as a multiple of the board span. */
  direction: [number, number, number];
  intensity: number;
  color: string;
  castShadow: boolean;
}

/**
 * A seamless gradient sky around the board: the continuous part of the reflection.
 * Panels alone leave dark gaps, so a surface turning through a few degrees can lose its
 * highlight altogether; the dome guarantees something plausible to mirror at every angle.
 */
export interface SkyDome {
  zenith: string;
  horizon: string;
  ground: string;
  /** Overall brightness multiplier (HDR: may exceed 1). */
  intensity: number;
}

export interface StudioRig {
  dome: SkyDome;
  /**
   * Scales every panel's intensity. A panel mirrored in a glossy hull reads as pure
   * white well before its own number looks large, so the gain is where "how harsh are
   * the reflections" is tuned, without editing each panel.
   */
  panelGain: number;
  /** `toneMappingExposure`: the ACES curve's pivot, per rig. */
  exposure: number;
  /** Radial backdrop: centre colour, edge colour. */
  backdrop: { inner: string; outer: string };
  /** Scales how much the cubemap contributes to every PBR material. */
  envIntensity: number;
  ambient: number;
  direct: DirectLight[];
  panels: PanelSpec[];
  /** Contact-shadow strength under the board. */
  contactOpacity: number;
}

/** A bench LED strip running the board's length, at bench height beside the board. */
const bayStrip = (y: number): PanelSpec => ({
  form: 'rect',
  color: '#eef3ff',
  intensity: 8,
  position: [0, y, -0.4],
  scale: [18, 0.5],
});

/** The room itself, shared by both wall colours: only the walls and backdrop differ. */
const shapingBay = (wall: string, ceiling: string): StudioRig => ({
  exposure: 0.95,
  // The same cyclorama as the other rigs: only the lighting changes, not the backdrop.
  backdrop: { inner: '#243449', outer: '#0a1424' },
  envIntensity: 1,
  ambient: 0.04,
  panelGain: 0.75,
  // Walls all round the horizon, a dim ceiling above, a pale dusty floor below.
  dome: { zenith: ceiling, horizon: wall, ground: '#b8b3a8', intensity: 0.55 },
  direct: [{ direction: [0.15, -0.3, 1], intensity: 0.9, color: '#fff4e0', castShadow: true }],
  panels: [
    bayStrip(-8),
    bayStrip(8),
    // A softer glow line just above each strip, where the light spills up the wall.
    { ...bayStrip(-8.6), position: [0, -8.6, 1.6], intensity: 3, scale: [18, 5] },
    { ...bayStrip(8.6), position: [0, 8.6, 1.6], intensity: 3, scale: [18, 5] },
    // The single dim overhead fitting.
    { form: 'rect', color: '#f4f6ff', intensity: 3, position: [0, 0, 9], scale: [9, 5] },
    // Light off the pale floor, so the rails and bottom keep a soft fill.
    { form: 'rect', color: '#f3ece0', intensity: 1.1, position: [0, 0, -8], scale: [16, 12] },
  ],
  contactOpacity: 0.4,
});

export const STUDIO_RIGS: Record<LightingPreset, StudioRig> = {
  'shaping-bay': shapingBay('#0f2468', '#0b1230'),
  'shaping-bay-grey': shapingBay('#33363b', '#16171a'),
  studio: {
    exposure: 0.9,
    backdrop: { inner: '#243449', outer: '#0a1424' },
    envIntensity: 0.7,
    ambient: 0.05,
    panelGain: 0.72,
    dome: { zenith: '#b8cce8', horizon: '#e8e4dc', ground: '#1a1714', intensity: 0.28 },
    direct: [{ direction: [0.6, -1, 1.4], intensity: 0.64, color: '#fff8ee', castShadow: true }],
    panels: [
      // Warm key softbox, overhead and slightly in front.
      { form: 'rect', color: '#fff8ee', intensity: 1.8, position: [0, -5, 8], scale: [9, 6] },
      // Cool rim kicker from high on the far side: catches the rail apexes.
      { form: 'rect', color: '#dce8ff', intensity: 2.2, position: [0, 9, 4], scale: [14, 1.4] },
      // Tall window to each side, at different heights, so the rails pick up a
      // highlight from whichever side the board is turned towards.
      { form: 'rect', color: '#f4f8ff', intensity: 0.9, position: [-9, -3, 3], scale: [5, 7] },
      { form: 'rect', color: '#fff2e0', intensity: 0.7, position: [9, 2, 2], scale: [4, 6] },
      // Low strip along the horizon, so a side-on view always has a line to reflect.
      {
        form: 'rect',
        color: '#ffffff',
        intensity: 1.4,
        position: [0, -9.5, 0.8],
        scale: [18, 0.8],
      },
      // Floor bounce so the bottom contours stay legible from underneath.
      { form: 'rect', color: '#ffe9cc', intensity: 0.35, position: [0, 0, -8], scale: [16, 8] },
    ],
    contactOpacity: 0.38,
  },
  neutral: {
    exposure: 0.9,
    backdrop: { inner: '#2b3d57', outer: '#14233a' },
    envIntensity: 0.9,
    ambient: 0.25,
    panelGain: 0.8,
    dome: { zenith: '#ffffff', horizon: '#eef2f8', ground: '#5a5f68', intensity: 0.5 },
    direct: [{ direction: [1, 1, 1], intensity: 0.32, color: '#ffffff', castShadow: false }],
    panels: [
      { form: 'rect', color: '#ffffff', intensity: 1.2, position: [0, 0, 9], scale: [18, 18] },
      { form: 'rect', color: '#e8eef8', intensity: 0.6, position: [-9, 0, 2], scale: [10, 6] },
      { form: 'rect', color: '#e8eef8', intensity: 0.6, position: [9, 0, 2], scale: [10, 6] },
    ],
    contactOpacity: 0.3,
  },
  outdoor: {
    exposure: 0.85,
    // The same cyclorama as the other rigs: only the light changes, not the room.
    backdrop: { inner: '#243449', outer: '#0a1424' },
    envIntensity: 1.1,
    ambient: 0.12,
    panelGain: 0.7,
    dome: { zenith: '#6fa3e8', horizon: '#f3e6d0', ground: '#4a4034', intensity: 0.55 },
    // Low, warm sun raking across the deck from the side.
    direct: [{ direction: [-0.8, -1, 0.55], intensity: 1.44, color: '#ffd9a8', castShadow: true }],
    panels: [
      { form: 'circle', color: '#ffd9a8', intensity: 6, position: [-8, -9, 5], scale: [2.2, 2.2] },
      // Soft cloud bank high on the opposite side, for a second, gentler reflection.
      { form: 'rect', color: '#f4f7ff', intensity: 1.4, position: [7, 6, 6], scale: [9, 4] },
      { form: 'rect', color: '#f1e3cf', intensity: 0.5, position: [0, 0, -8], scale: [16, 8] },
    ],
    contactOpacity: 0.32,
  },
};

/** CSS for the viewport backdrop: a radial cyclorama behind a transparent canvas. */
export const backdropCss = (preset: LightingPreset): string => {
  const { inner, outer } = STUDIO_RIGS[preset].backdrop;
  return `radial-gradient(ellipse at 50% 42%, ${inner} 0%, ${outer} 100%)`;
};
