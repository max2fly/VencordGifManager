/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Size math for the expression-picker resize grips. The popup is pinned at its bottom-right, so
// dragging a grip left/up grows it. Pure: unit-tested.

export type Grip = "left" | "top" | "corner";

export const MIN_WIDTH = 498; // Discord's own minimum for the classic picker
export const MIN_HEIGHT = 300;
export const EDGE_MARGIN = 16;

export interface Size { width: number; height: number; }
export interface Bounds { maxWidth: number; maxHeight: number; }

const clamp = (v: number, min: number, max: number) => Math.round(Math.max(min, Math.min(v, max)));

// Each given dimension is clamped to [MIN, bound]; the minimum wins when the window is too small.
export function clampSize(size: Partial<Size>, b: Bounds): Partial<Size> {
    const out: Partial<Size> = {};
    if (size.width != null) out.width = clamp(size.width, MIN_WIDTH, b.maxWidth);
    if (size.height != null) out.height = clamp(size.height, MIN_HEIGHT, b.maxHeight);
    return out;
}

export function dragSize(grip: Grip, start: Size, dx: number, dy: number, b: Bounds): Partial<Size> {
    const next: Partial<Size> = {};
    if (grip !== "top") next.width = start.width - dx;
    if (grip !== "left") next.height = start.height - dy;
    return clampSize(next, b);
}

// Room the popup can grow into: left of its pinned right edge, above its pinned bottom edge.
export function boundsFor(rect: { right: number; bottom: number; }): Bounds {
    return { maxWidth: rect.right - EDGE_MARGIN, maxHeight: rect.bottom - EDGE_MARGIN };
}
