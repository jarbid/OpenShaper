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

/** Lighting rig. `shaping-bay` mimics fluorescent tubes running the length of the blank. */
export type LightingPreset = 'studio' | 'shaping-bay' | 'neutral' | 'outdoor';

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

export interface StudioRig {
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

/** Long, thin tubes laid along the stringer axis, left and right of the board. */
const bayTube = (y: number, z: number): PanelSpec => ({
  form: 'rect',
  color: '#ffffff',
  intensity: 4,
  position: [0, y, z],
  scale: [14, 0.45],
});

export const STUDIO_RIGS: Record<LightingPreset, StudioRig> = {
  'shaping-bay': {
    exposure: 1.05,
    backdrop: { inner: '#1a2433', outer: '#06101a' },
    envIntensity: 1,
    ambient: 0.05,
    direct: [{ direction: [0.2, -0.6, 1], intensity: 0.9, color: '#fff4e0', castShadow: true }],
    panels: [
      bayTube(-3.2, 8),
      bayTube(3.2, 8),
      { form: 'rect', color: '#dce8ff', intensity: 2.2, position: [0, 9, 3], scale: [14, 0.6] },
      { form: 'rect', color: '#ffe9cc', intensity: 0.35, position: [0, 0, -8], scale: [16, 8] },
    ],
    contactOpacity: 0.4,
  },
  studio: {
    exposure: 1.05,
    backdrop: { inner: '#243449', outer: '#0a1424' },
    envIntensity: 1,
    ambient: 0.1,
    direct: [{ direction: [0.6, -1, 1.4], intensity: 1.1, color: '#fff8ee', castShadow: true }],
    panels: [
      // Warm key softbox, overhead and slightly in front.
      { form: 'rect', color: '#fff8ee', intensity: 1.8, position: [0, -5, 8], scale: [9, 6] },
      // Cool rim kicker from high on the far side: catches the rail apexes.
      { form: 'rect', color: '#dce8ff', intensity: 2.2, position: [0, 9, 4], scale: [14, 1.4] },
      // Floor bounce so the bottom contours stay legible from underneath.
      { form: 'rect', color: '#ffe9cc', intensity: 0.35, position: [0, 0, -8], scale: [16, 8] },
    ],
    contactOpacity: 0.38,
  },
  neutral: {
    exposure: 1,
    backdrop: { inner: '#2b3d57', outer: '#14233a' },
    envIntensity: 0.9,
    ambient: 0.25,
    direct: [{ direction: [1, 1, 1], intensity: 0.4, color: '#ffffff', castShadow: false }],
    panels: [
      { form: 'rect', color: '#ffffff', intensity: 1.2, position: [0, 0, 9], scale: [18, 18] },
      { form: 'rect', color: '#e8eef8', intensity: 0.6, position: [-9, 0, 2], scale: [10, 6] },
      { form: 'rect', color: '#e8eef8', intensity: 0.6, position: [9, 0, 2], scale: [10, 6] },
    ],
    contactOpacity: 0.3,
  },
  outdoor: {
    exposure: 0.95,
    backdrop: { inner: '#f4f3ef', outer: '#e6e4dd' },
    envIntensity: 1.1,
    ambient: 0.12,
    // Low, warm sun raking across the deck from the side.
    direct: [{ direction: [-0.8, -1, 0.55], intensity: 1.8, color: '#ffd9a8', castShadow: true }],
    panels: [
      { form: 'circle', color: '#ffd9a8', intensity: 6, position: [-8, -9, 5], scale: [2.2, 2.2] },
      { form: 'rect', color: '#bcd6ff', intensity: 1.1, position: [0, 0, 9], scale: [20, 20] },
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
