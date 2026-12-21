// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Every tolerance and convention of the surface-analysis fields, in one file
 * (CLAUDE.md: "One tolerance budget end to end, stated in one named file").
 * `docs/design/surface-analysis.md` explains each one. Never loosen one to pass a test.
 */

/** Vertices closer than this (cm) are the same point: the seam of a cutout's two half-shells. */
export const WELD_EPS = 1e-4;

/** A triangle whose area is below `ZERO_AREA_REL * (median edge)^2` is zero-area. */
export const ZERO_AREA_REL = 1e-6;

/** Bottom ends at the "tuck": where the section profile has turned this far (deg) from flat. */
export const TUCK_ANGLE_DEG = 45;

/** Concave depth fades to zero over this much profile arc length (cm) past the tuck. */
export const TUCK_FADE_CM = 1.0;

/** Analysis meshes are never coarser than this target face size (cm) — see the resolution rule. */
export const MIN_ANALYSIS_FACE_CM = 0.9;

/**
 * Curvature relative error budget for the analytic oracles (see surface-analysis.test.ts):
 * sphere / cylinder on regular and board-like irregular triangulations, interior vertices.
 */
export const ORACLE_CURVATURE_REL = 0.05;

/** Absolute budget for a quantity whose true value is zero, as a fraction of 1/R. */
export const ORACLE_ZERO_ABS_REL = 0.05;

/** Concave-depth oracle budget (cm): flat bottom → 0, parabolic section → closed form. */
export const CONCAVE_ORACLE_CM = 0.01;
