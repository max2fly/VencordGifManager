/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Pure view model of GifManager's own classic GIF panel (no Discord/Vencord imports: unit-tested).

export type PanelView =
    | { kind: "front"; }
    | { kind: "favorites"; }
    | { kind: "collection"; name: string; }
    | { kind: "trash"; }
    | { kind: "search"; };

// Discord's GIF result-type enum values (the results grid keys its empty states off these).
export const RESULT_TYPE = {
    FAVORITES: "Favorites",
    CATEGORY: "Category",
    SEARCH: "Search",
    SEARCH_SUGGESTION: "Search Suggestion"
} as const;

export const FAVORITES_TILE_ID = "gifmgr-favorites";
export const TRASH_TILE_ID = "gifmgr-trash";
const COLLECTION_TILE_PREFIX = "gifmgr-col:";

export const collectionTileId = (name: string): string => COLLECTION_TILE_PREFIX + name;

export interface PanelTile {
    categoryId: string;
    name: string;
    src: string;
    format: number;
}

export function viewForTile(categoryId: string): PanelView {
    if (categoryId === FAVORITES_TILE_ID) return { kind: "favorites" };
    if (categoryId === TRASH_TILE_ID) return { kind: "trash" };
    if (categoryId.startsWith(COLLECTION_TILE_PREFIX)) return { kind: "collection", name: categoryId.slice(COLLECTION_TILE_PREFIX.length) };
    return { kind: "front" };
}

// Same matching rule as Discord's own favorites filter.
export function filterFavorites<T extends { url: string; }>(items: T[], query: string): T[] {
    if (query === "") return items;
    const q = query.toLowerCase().replace(/[-_ ]/g, "");
    return items.filter(({ url }) => url.toLowerCase().replace(/[-_]/g, "").includes(q));
}

export interface GridInputs {
    tiles: PanelTile[];
    favorites: any[];
    favQuery: string;
    items: any[];
    search: { query: string; resultQuery: string; items: any[]; suggestions: string[]; };
}

export interface GridProps {
    data: any[];
    categoryTiles?: { tiles: PanelTile[]; uncategorized: never[]; };
    resultType: string;
    query: string;
    resultQuery: string;
    suggestions: string[];
}

// The grid keys its masonry on resultQuery+resultType, which is identical for front, collections and
// trash, so it would reuse one scroller (and its scroll offset) across them. Key it per view instead.
export function gridKeyFor(view: PanelView): string {
    return view.kind === "collection" ? collectionTileId(view.name) : view.kind;
}

// Before Discord has loaded the favorites settings an empty list means "unknown", not "none":
// snapshotting it would turn every backed-up favorite into trash.
export const shouldSnapshotFavorites = (count: number, loaded: boolean): boolean => count > 0 || loaded;

// Outside search, resultQuery is "" (=== query except in favorites) so empty views show "no results"
// instead of a loading skeleton, and "" keeps the grid's scroll-triggered suggest fetch from sending our names anywhere.
export function gridPropsFor(view: PanelView, inputs: GridInputs): GridProps {
    switch (view.kind) {
        case "front":
            // Tiles mode only renders when data is non-empty; the grid reads nothing but its length.
            return {
                data: inputs.tiles,
                categoryTiles: { tiles: inputs.tiles, uncategorized: [] },
                resultType: RESULT_TYPE.CATEGORY, query: "", resultQuery: "", suggestions: []
            };
        case "favorites":
            return {
                // resultQuery stays "": the grid sends it to the suggest endpoint on scroll. Empty
                // favorites are handled before the grid compares it, so no skeleton results.
                data: filterFavorites(inputs.favorites, inputs.favQuery),
                resultType: RESULT_TYPE.FAVORITES, query: inputs.favQuery, resultQuery: "", suggestions: []
            };
        case "collection":
        case "trash":
            return { data: inputs.items, resultType: RESULT_TYPE.CATEGORY, query: "", resultQuery: "", suggestions: [] };
        case "search":
            return {
                data: inputs.search.items,
                resultType: RESULT_TYPE.SEARCH,
                query: inputs.search.query,
                resultQuery: inputs.search.resultQuery,
                suggestions: inputs.search.suggestions
            };
    }
}

// Names of the probes that fail: a falsy result or a throw (dev builds throw on a missing module).
export function failedProbes(probes: Record<string, () => unknown>): string[] {
    return Object.entries(probes).filter(([, probe]) => {
        try {
            return !probe();
        } catch {
            return true;
        }
    }).map(([name]) => name);
}
