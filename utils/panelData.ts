/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Data the GIF panel renders: favorites/collection/trash items from the local cache, and the
// front-page tiles. Hydration callbacks re-render the panel via scheduleRerender.

import * as CollectionManager from "../CollectionManager";
import { TRASH_CATEGORY_NAME } from "../constants";
import { getObjectUrl, getObjectUrlSync } from "../gifCache";
import * as GifLibrary from "../GifLibrary";
import { Collection } from "../types";
import { regularCollectionKeys, sortedRegularCollections } from "./collectionOps";
import { cacheGif, healthCheck, rememberFreshUrl } from "./favorites";
import { getFormat } from "./getFormat";
import { classifyHost, getGifKey } from "./gifKey";
import { syncFavoritedUrls } from "./mediaStar";
import { scheduleRerender } from "./panelHandle";
import { collectionTileId, FAVORITES_TILE_ID, PanelTile, shouldSnapshotFavorites, TRASH_TILE_ID } from "./panelModel";
import { getOrphans, setFavoriteKeys } from "./trash";

const rerenderIfNew = (newly: boolean) => { if (newly) scheduleRerender(); };

// Maintains backup + health for ALL favorites and returns the ones to show: collection members are
// hidden (they live in their collection) and cached gifs render from the local blob. `loaded` is
// whether Discord has loaded the favorites settings yet (see shouldSnapshotFavorites).
export function processFavorites(favs: any[], loaded: boolean): any[] {
    const snapshot = shouldSnapshotFavorites(favs.length, loaded);
    // Reconcile the media-star's favorited-state set against the authoritative native favorites list
    // (catches favorites added/removed on another device).
    if (snapshot) syncFavoritedUrls(favs.map(f => f?.url).filter(Boolean));
    const inCol = regularCollectionKeys(CollectionManager.cache_collections);
    const favKeys = new Set<string>();
    const out: any[] = [];
    for (const fav of favs) {
        const key = getGifKey(fav.url);
        favKeys.add(key);
        // Collection members stay native favorites, so they are backed up here too, using the fresh
        // signed url Discord gives us.
        cacheGif(fav).then(rerenderIfNew);
        healthCheck(fav);
        // Stash the fresh signed url for the send-time probe (the tile's src becomes a local blob:).
        rememberFreshUrl(key, fav.src && !fav.src.startsWith("blob:") ? fav.src : fav.url);

        if (inCol.has(key)) continue;

        const local = getObjectUrlSync(key);
        out.push(local ? { ...fav, src: local } : fav);
    }
    // Snapshot what's favorited so the trashcan knows which cached gifs are orphaned.
    if (snapshot) setFavoriteKeys(favKeys);
    return out;
}

// Trash items are local-only by design: never emit a remote src (it would 404 on the dead cdn url).
// Only hydrated items render; the rest are read from disk (never downloaded) and appear next render.
export function trashItems(): any[] {
    return getOrphans().map(r => {
        const local = getObjectUrlSync(r.key);
        if (!local) {
            getObjectUrl(r).then(url => { if (url) scheduleRerender(); });
            return null;
        }
        // src is always a blob: here, so the cached file's extension is the only format signal.
        return { id: r.key, format: getFormat(r.url, r.localExt), src: local, url: r.url, width: r.width, height: r.height };
    }).filter(Boolean).reverse();
}

export function collectionItems(c: Collection): any[] {
    return c.gifs.map(g => {
        const key = getGifKey(g.url);
        const local = getObjectUrlSync(key);
        if (!local) cacheGif(g).then(rerenderIfNew);
        return {
            id: g.id,
            // A blob: src carries no extension, so hand getFormat the durable url + the cached file's
            // real extension. Never reuse a stored format (it's stale).
            format: getFormat(g.url, GifLibrary.getRecord(key)?.localExt),
            src: local ?? g.src,
            url: g.url,
            width: g.width,
            height: g.height
        };
    }).reverse();
}

const formatOf = (url: string) => getFormat(url, GifLibrary.getRecord(getGifKey(url))?.localExt);

// A random favorite as the Favorites tile cover, preferring one already cached locally.
export function pickFavoritesCover(visibleFavs: any[]): { src: string; format: number; } | null {
    const local = visibleFavs.filter(f => f?.src?.startsWith("blob:"));
    const pool = local.length ? local : visibleFavs;
    if (!pool.length) return null;
    const fav = pool[Math.floor(Math.random() * pool.length)];
    return { src: fav.src, format: formatOf(fav.url) };
}

export function buildTiles(o: {
    collections: Collection[];
    favoritesCover: { src: string; format: number; } | null;
    hideFavorites: boolean;
    placeholderSrc: string;
}): PanelTile[] {
    const tiles: PanelTile[] = [];
    if (!o.hideFavorites) {
        const cover = o.favoritesCover ?? { src: o.placeholderSrc, format: getFormat(o.placeholderSrc) };
        tiles.push({ categoryId: FAVORITES_TILE_ID, name: "Favorites", ...cover });
    }

    // Covers render from the local cache: the stored cover src is a signature-stripped CDN url that
    // 404s as an <img>, so prefer the local blob, else the durable (non-CDN) src or the placeholder.
    for (const c of sortedRegularCollections(o.collections)) {
        const cover = c.gifs[c.gifs.length - 1];
        if (!cover) {
            tiles.push({ categoryId: collectionTileId(c.name), name: c.name, src: c.src, format: getFormat(c.src) });
            continue;
        }
        const key = getGifKey(cover.url);
        const local = getObjectUrlSync(key);
        if (!local) cacheGif(cover).then(rerenderIfNew);
        const src = local ?? (classifyHost(cover.url) === "cdn" ? o.placeholderSrc : c.src);
        // Only the local blob shows the cover; a fallback is a different url, so classify that one.
        tiles.push({
            categoryId: collectionTileId(c.name),
            name: c.name,
            src,
            format: local ? getFormat(cover.url, GifLibrary.getRecord(key)?.localExt) : getFormat(src)
        });
    }

    const orphans = getOrphans();
    if (orphans.length) {
        const coverRec = orphans[orphans.length - 1];
        const coverBlob = getObjectUrlSync(coverRec.key);
        tiles.push({
            categoryId: TRASH_TILE_ID,
            name: TRASH_CATEGORY_NAME,
            src: coverBlob || o.placeholderSrc,
            format: coverBlob ? getFormat(coverRec.url, coverRec.localExt) : getFormat(o.placeholderSrc)
        });
    }
    return tiles;
}
