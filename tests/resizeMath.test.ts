/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";

import { boundsFor, clampSize, dragSize, MIN_HEIGHT, MIN_WIDTH } from "../utils/resizeMath";

const big = { maxWidth: 5000, maxHeight: 5000 };
const start = { width: 600, height: 500 };

// Dragging left/up grows; each grip only touches its own dimension(s).
assert.deepEqual(dragSize("left", start, -100, 50, big), { width: 700 });
assert.deepEqual(dragSize("top", start, 30, -80, big), { height: 580 });
assert.deepEqual(dragSize("corner", start, -10, -20, big), { width: 610, height: 520 });

// Shrinking past the minimum stops at the minimum; growing past the bound stops at the bound.
assert.deepEqual(dragSize("left", start, 400, 0, big), { width: MIN_WIDTH });
assert.deepEqual(dragSize("top", start, 0, 400, big), { height: MIN_HEIGHT });
assert.deepEqual(dragSize("corner", start, -900, -900, { maxWidth: 800, maxHeight: 700 }), { width: 800, height: 700 });

// A window too small for the minimum: the minimum wins (never negative / NaN).
assert.deepEqual(clampSize({ width: 900 }, { maxWidth: 400, maxHeight: 1000 }), { width: MIN_WIDTH });
assert.deepEqual(clampSize({ height: 900 }, { maxWidth: 1000, maxHeight: -20 }), { height: MIN_HEIGHT });
// A saved size larger than the current window is re-clamped to the bound.
assert.deepEqual(clampSize({ width: 1500, height: 1200 }, { maxWidth: 1000, maxHeight: 700 }), { width: 1000, height: 700 });
// Only the given dimensions come back; fractional values are rounded.
assert.deepEqual(clampSize({}, big), {});
assert.deepEqual(dragSize("corner", start, -10.4, -20.6, big), { width: 610, height: 521 });

// Bounds: space left of the right edge / above the bottom edge, minus the 16px margin.
assert.deepEqual(boundsFor({ right: 1000, bottom: 700 }), { maxWidth: 984, maxHeight: 684 });

console.log("resizeMath.test.ts passed");
