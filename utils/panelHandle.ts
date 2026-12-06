/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The mounted GIF panel registers itself here so menus, drag-reorder and cache hydration can read
// its view and re-render it. All calls are no-ops while no panel is open.

import type { PanelView } from "./panelModel";

export interface PanelHandle {
    getView(): PanelView;
    rerender(): void;
}

let handle: PanelHandle | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

export function setPanelHandle(h: PanelHandle | null): void {
    handle = h;
}

export function getPanelView(): PanelView | null {
    return handle?.getView() ?? null;
}

export function rerenderPanel(): void {
    handle?.rerender();
}

// Coalesce the many "a gif just became locally available" callbacks (progressive hydration of a
// large favorites list) into one re-render per 120ms. The handle is resolved when the timer fires,
// so a panel closed in the meantime is simply skipped.
export function scheduleRerender(): void {
    if (timer) return;
    timer = setTimeout(() => {
        timer = null;
        handle?.rerender();
    }, 120);
}
