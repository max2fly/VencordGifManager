/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";

import {
    collectionTileId, failedProbes, FAVORITES_TILE_ID, filterFavorites, GridInputs, gridKeyFor, gridPropsFor, PanelTile, shouldSnapshotFavorites, TRASH_TILE_ID, viewForTile
} from "../utils/panelModel";

// --- viewForTile: tile id round-trip ---
assert.deepEqual(viewForTile(FAVORITES_TILE_ID), { kind: "favorites" });
assert.deepEqual(viewForTile(TRASH_TILE_ID), { kind: "trash" });
assert.deepEqual(viewForTile(collectionTileId("My: Stuff 🐸")), { kind: "collection", name: "My: Stuff 🐸" });
assert.deepEqual(viewForTile("tile-unknown"), { kind: "front" });

// --- filterFavorites: Discord's rule (query: lowercase, strip -_space; url: lowercase, strip -_) ---
const favs = [{ url: "https://x/Cat_Dance.gif" }, { url: "https://x/dog.gif" }];
assert.equal(filterFavorites(favs, ""), favs);
assert.deepEqual(filterFavorites(favs, "cat-dance"), [favs[0]]);
assert.deepEqual(filterFavorites(favs, "CAT DANCE"), [favs[0]]);
assert.deepEqual(filterFavorites(favs, "bird"), []);

// --- gridPropsFor: the results-grid contract per view ---
const tiles: PanelTile[] = [
    { categoryId: FAVORITES_TILE_ID, name: "Favorites", src: "a", format: 1 },
    { categoryId: collectionTileId("A"), name: "A", src: "b", format: 1 }
];
const items = [{ id: "1", url: "u1" }];
const search = { query: "q", resultQuery: "q2", items: [{ id: "s" }], suggestions: ["sug"] };
const inputs: GridInputs = { tiles, favorites: favs, favQuery: "", items, search };

const front = gridPropsFor({ kind: "front" }, inputs);
assert.equal(front.data, tiles);
assert.deepEqual(front.categoryTiles, { tiles, uncategorized: [] });
assert.equal(front.resultType, "Category");
assert.equal(front.query, "");
assert.equal(front.resultQuery, "");
assert.deepEqual(front.suggestions, []);

const fav = gridPropsFor({ kind: "favorites" }, { ...inputs, favQuery: "cat" });
assert.deepEqual(fav.data, [favs[0]]);
assert.equal(fav.categoryTiles, undefined);
assert.equal(fav.resultType, "Favorites");
assert.equal(fav.query, "cat");
// The local filter text must never reach the grid's scroll-triggered suggest fetch.
assert.equal(fav.resultQuery, "");
assert.deepEqual(fav.suggestions, []);

for (const view of [{ kind: "collection", name: "A" } as const, { kind: "trash" } as const]) {
    const p = gridPropsFor(view, inputs);
    assert.equal(p.data, items);
    assert.equal(p.categoryTiles, undefined);
    assert.equal(p.resultType, "Category");
    assert.equal(p.query, "");
    assert.equal(p.resultQuery, "");
    assert.deepEqual(p.suggestions, []);
}

const s = gridPropsFor({ kind: "search" }, inputs);
assert.equal(s.data, search.items);
assert.equal(s.query, "q");
assert.equal(s.resultQuery, "q2");
assert.equal(s.suggestions, search.suggestions);
assert.equal(s.resultType, "Search");
assert.equal(s.categoryTiles, undefined);
// --- gridKeyFor: each view gets its own grid instance (no scroll position carried across views) ---
const keys = [
    gridKeyFor({ kind: "front" }), gridKeyFor({ kind: "favorites" }), gridKeyFor({ kind: "trash" }),
    gridKeyFor({ kind: "search" }), gridKeyFor({ kind: "collection", name: "A" }), gridKeyFor({ kind: "collection", name: "B" })
];
assert.equal(new Set(keys).size, keys.length);
assert.equal(gridKeyFor({ kind: "collection", name: "A" }), gridKeyFor({ kind: "collection", name: "A" }));

// --- shouldSnapshotFavorites: an empty list before Discord loaded favorites is not "no favorites" ---
assert.equal(shouldSnapshotFavorites(0, false), false);
assert.equal(shouldSnapshotFavorites(0, true), true);
assert.equal(shouldSnapshotFavorites(3, false), true);
assert.equal(shouldSnapshotFavorites(3, true), true);

// --- failedProbes: a Discord piece counts as missing when its probe is falsy OR throws ---
assert.deepEqual(failedProbes({ ok: () => true, fn: () => () => 0 }), []);
assert.deepEqual(failedProbes({
    grid: () => undefined,
    store: () => { throw new Error("webpack.findStore found no module"); },
    bar: () => ({}),
    hook: () => false
}), ["grid", "store", "hook"]);

console.log("panelModel.test.ts passed");
