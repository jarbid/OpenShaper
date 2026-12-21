import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GRAPHICS, GRAPHICS_PRESETS, type GraphicsSettings } from '@openshaper/kernel';
import { parseBrd } from './brd-reader';
import { readBoardJson, writeBoardJson } from './board-json';

const golden = resolve(dirname(fileURLToPath(import.meta.url)), '../../../docs/specs/golden');
const { board } = parseBrd(readFileSync(resolve(golden, 'shortboard.brd'), 'utf8'));

const design: GraphicsSettings = {
  ...DEFAULT_GRAPHICS,
  enabled: true,
  opacity: 80,
  ...GRAPHICS_PRESETS.find((p) => p.id === 'sun-logo')!.make(),
};

describe('graphics in .board.json', () => {
  it('round-trips a design exactly', () => {
    const back = readBoardJson(writeBoardJson(board, undefined, undefined, design));
    expect(back.graphics).toEqual(design);
  });

  it('writes nothing for an empty design, so a board without graphics keeps its bytes', () => {
    const plain = writeBoardJson(board);
    expect(writeBoardJson(board, undefined, undefined, DEFAULT_GRAPHICS)).toBe(plain);
    expect(plain).not.toContain('graphics');
    expect(readBoardJson(plain).graphics).toBeUndefined();
  });

  it('checks and clamps a damaged design instead of failing the document', () => {
    const doc = JSON.parse(writeBoardJson(board, undefined, undefined, design));
    doc.graphics.opacity = 9999;
    doc.graphics.deck.color = 'not-a-colour';
    doc.graphics.layers[0].width = 1e9;
    doc.graphics.layers.push('nope', { kind: 'who-knows' });
    const back = readBoardJson(JSON.stringify(doc)).graphics!;
    expect(back.opacity).toBe(100);
    expect(back.deck.color).toBe(DEFAULT_GRAPHICS.deck.color);
    expect(back.layers).toHaveLength(design.layers.length);
    expect(back.layers[0]).toMatchObject({ width: 30 });
  });

  it('writes the stack as `layers` only, not the old stripes and decals arrays', () => {
    const doc = JSON.parse(writeBoardJson(board, undefined, undefined, design));
    expect(Array.isArray(doc.graphics.layers)).toBe(true);
    expect(doc.graphics.stripes).toBeUndefined();
    expect(doc.graphics.decals).toBeUndefined();
  });

  it('reads a document saved before the layer stack, stripes then decals', () => {
    const doc = JSON.parse(writeBoardJson(board, undefined, undefined, design));
    const [stripe, decal] = doc.graphics.layers;
    delete doc.graphics.layers;
    doc.graphics.stripes = [stripe];
    doc.graphics.decals = [decal];
    const back = readBoardJson(JSON.stringify(doc)).graphics!;
    expect(back.layers.map((l) => l.kind)).toEqual(['stripe', 'decal']);
    expect(back).toEqual(design);
  });
});
