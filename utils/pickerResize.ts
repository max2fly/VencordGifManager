/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Two-dimensional resizing of the expression picker popup (classic and 2026-11 redesign alike).
// Neither picker's resize code is patched: we find the popup by its stable tab ids, add our own
// grips (left = width, top = height, top-left corner = both) and size it from CSS variables in an
// `!important` stylesheet, which beats Discord's inline sizing. Discord's own handles are hidden in
// a marked popup so there is a single owner.

import { boundsFor, clampSize, dragSize, Grip, Size } from "./resizeMath";

export interface SizeStore {
    get(): Partial<Size>; // only dimensions the user has set
    set(size: Partial<Size>): void; // 0 resets a dimension to Discord's default
}

const STYLE_ID = "gifmgr-resize-style";
const MARK = "data-gifmgr-resize";
const GRIPS: Grip[] = ["left", "top", "corner"];
const DIM_KEY = { width: "w", height: "h" } as const;

// Discord's emoji/sticker/soundboard grids pick their column count from the wrapper width only on
// mount or on a (debounced) window resize event, so tell them the width changed.
const REFLOW_THROTTLE_MS = 150;
let lastReflow = 0;
function reflowGrids(force = false) {
    const now = Date.now();
    if (!force && now - lastReflow < REFLOW_THROTTLE_MS) return;
    lastReflow = now;
    window.dispatchEvent(new Event("resize"));
}

let store: SizeStore | null = null;
let observer: MutationObserver | null = null;
let scheduled = false;

const CSS = `
section[${MARK}][data-gifmgr-h]{height:var(--gifmgr-h)!important}
section[${MARK}][data-gifmgr-w]>:first-child{width:var(--gifmgr-w)!important;max-width:none!important}
section[${MARK}]>:first-child,.gifmgr-grip{-webkit-app-region:no-drag}
section[${MARK}] [class*="resizeHandle"]{display:none!important}
.gifmgr-grip{position:absolute;z-index:5}
.gifmgr-grip-left{top:18px;bottom:0;left:-3px;width:9px;cursor:ew-resize}
.gifmgr-grip-top{left:18px;right:0;top:0;height:12px;cursor:ns-resize}
.gifmgr-grip-corner{top:0;left:-3px;width:21px;height:18px;cursor:nwse-resize}
.gifmgr-grip::after{content:"";position:absolute;box-sizing:border-box;pointer-events:none;border-radius:999px;background-color:var(--background-mod-strong,rgba(128,128,128,.4));transition:background-color .15s ease-out,width .15s ease-out,height .15s ease-out}
.gifmgr-grip-left::after{left:4px;top:50%;width:2px;height:48px;transform:translateY(-50%)}
.gifmgr-grip-top::after{top:6px;left:50%;width:48px;height:2px;transform:translate(-50%,-50%)}
.gifmgr-grip-corner::after{top:5px;left:8px;width:10px;height:10px;border-radius:5px 0 0 0;background:none;border-top:2px solid var(--background-mod-strong,rgba(128,128,128,.4));border-left:2px solid var(--background-mod-strong,rgba(128,128,128,.4))}
.gifmgr-grip-left:hover::after,.gifmgr-grip-left.gifmgr-grip-active::after{width:4px}
.gifmgr-grip-top:hover::after,.gifmgr-grip-top.gifmgr-grip-active::after{height:4px}
.gifmgr-grip-left:hover::after,.gifmgr-grip-top:hover::after{background-color:var(--icon-subtle,rgba(128,128,128,.7))}
.gifmgr-grip-corner:hover::after{border-color:var(--icon-subtle,rgba(128,128,128,.7))}
.gifmgr-grip-left.gifmgr-grip-active::after,.gifmgr-grip-top.gifmgr-grip-active::after{background-color:var(--icon-strong,rgba(128,128,128,.9))}
.gifmgr-grip-corner.gifmgr-grip-active::after{border-color:var(--icon-strong,rgba(128,128,128,.9))}
`;

function findPicker(): HTMLElement | null {
    const tab = document.getElementById("emoji-picker-tab")
        ?? document.getElementById("gif-picker-tab")
        ?? document.getElementById("sticker-picker-tab");
    return tab?.closest<HTMLElement>('section[role="dialog"]') ?? null;
}

const drawerOf = (section: HTMLElement) => section.firstElementChild as HTMLElement | null;

function setDim(section: HTMLElement, dim: keyof Size, px: number | undefined) {
    const k = DIM_KEY[dim];
    if (px == null) {
        section.removeAttribute(`data-gifmgr-${k}`);
        section.style.removeProperty(`--gifmgr-${k}`);
    } else {
        section.style.setProperty(`--gifmgr-${k}`, `${px}px`);
        section.setAttribute(`data-gifmgr-${k}`, "");
    }
}

// Applies the saved size, re-clamped to the room the popup currently has.
function applySaved(section: HTMLElement) {
    const drawer = drawerOf(section);
    if (!drawer || !store) return;
    // Measure Discord's own size: the override must not shrink the room we clamp against.
    setDim(section, "width", undefined);
    setDim(section, "height", undefined);
    const size = clampSize(store.get(), boundsFor(drawer.getBoundingClientRect()));
    setDim(section, "width", size.width);
    setDim(section, "height", size.height);
    return size;
}

function startDrag(e: PointerEvent, grip: Grip, el: HTMLElement, section: HTMLElement) {
    const drawer = drawerOf(section);
    if (e.button !== 0 || !drawer || !store) return;
    // Keep Discord's outside-click and text-selection handling out of the drag.
    e.preventDefault();
    e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    el.classList.add("gifmgr-grip-active");

    const rect = drawer.getBoundingClientRect();
    const start = { width: rect.width, height: rect.height };
    const bounds = boundsFor(rect);
    let last: Partial<Size> | null = null;

    const onMove = (ev: PointerEvent) => {
        last = dragSize(grip, start, ev.clientX - e.clientX, ev.clientY - e.clientY, bounds);
        if (last.width != null) {
            setDim(section, "width", last.width);
            reflowGrids();
        }
        if (last.height != null) setDim(section, "height", last.height);
    };
    const onUp = () => {
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerup", onUp);
        el.removeEventListener("pointercancel", onUp);
        el.classList.remove("gifmgr-grip-active");
        if (!last) return;
        store?.set(last);
        if (last.width != null) reflowGrids(true);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
}

function buildGrip(grip: Grip, section: HTMLElement): HTMLElement {
    const el = document.createElement("div");
    el.className = `gifmgr-grip gifmgr-grip-${grip}`;
    el.setAttribute("aria-hidden", "true");
    el.addEventListener("pointerdown", e => startDrag(e, grip, el, section));
    // Double-click resets the grip's dimension(s) to Discord's default.
    el.addEventListener("dblclick", e => {
        e.preventDefault();
        e.stopPropagation();
        store?.set({ ...(grip !== "top" && { width: 0 }), ...(grip !== "left" && { height: 0 }) });
        applySaved(section);
        if (grip !== "top") reflowGrids(true);
    });
    return el;
}

function inject() {
    const section = findPicker();
    const drawer = section && drawerOf(section);
    if (!section || !drawer) return;
    // Grips live in the drawer; check each pass in case React re-created it.
    for (const grip of GRIPS)
        if (!drawer.querySelector(`:scope > .gifmgr-grip-${grip}`)) drawer.appendChild(buildGrip(grip, section));
    if (!section.hasAttribute(MARK)) {
        section.setAttribute(MARK, "");
        if (applySaved(section)?.width != null) reflowGrids(true);
    }
}

// Coalesce the flood of unrelated DOM mutations down to one cheap check per frame.
function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
        scheduled = false;
        inject();
    });
}

function onWindowResize(e: Event) {
    // Our own reflow events are synthetic; only a real window resize changes the room we have.
    if (!e.isTrusted) return;
    const section = findPicker();
    if (section?.hasAttribute(MARK)) applySaved(section);
}

export function enablePickerResize(sizeStore: SizeStore) {
    if (observer) return;
    store = sizeStore;
    if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = CSS;
        document.head.appendChild(style);
    }
    observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", onWindowResize);
    inject(); // in case the picker is already open when the plugin starts
}

export function disablePickerResize() {
    observer?.disconnect();
    observer = null;
    window.removeEventListener("resize", onWindowResize);
    const section = findPicker();
    if (section) {
        section.removeAttribute(MARK);
        setDim(section, "width", undefined);
        setDim(section, "height", undefined);
    }
    document.querySelectorAll(".gifmgr-grip").forEach(el => el.remove());
    document.getElementById(STYLE_ID)?.remove();
    store = null;
}
