// SPDX-License-Identifier: GPL-3.0-or-later
import type { BrowserContext } from '@playwright/test';

export declare const CLASSIC_SETTINGS_BLOB: {
  readonly version: number;
  readonly nurbsEngine: boolean;
  readonly surfaceEngine: 'sections' | 'rails';
};

export declare function pinClassicEditor(context: BrowserContext): Promise<void>;
