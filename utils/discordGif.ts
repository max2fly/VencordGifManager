/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Discord GIF-picker building blocks used by GifManager's own panel. Every lookup targets code the
// redesigned (2026-11) picker also uses, so it outlives the classic picker.

import { LazyComponent } from "@utils/lazyReact";
import { filters, findComponentByCodeLazy, findStoreLazy, mapMangledModuleLazy } from "@webpack";
import { UserSettingsProtoStore } from "@webpack/common";

import { failedProbes } from "./panelModel";

// Results masonry module exports: the tile class, the grid `(props)`, a label helper `(src, i)` and
// the media-pool hook `()` — the grid is the only non-class function of arity 1.
const ResultsModule = mapMangledModuleLazy("renderEmptyFavorite", {
    ResultsGrid: (m: any) => typeof m === "function" && m.length === 1 && !m.prototype?.isReactComponent
});
export const GifResultsGrid = LazyComponent<any>(() => ResultsModule.ResultsGrid);

export const GifSearchBar = findComponentByCodeLazy<any>('role:"searchbox"', "clearable:");

export const GifActions: {
    search(query: string, type: string, immediate?: boolean): void;
    clear(): void;
} = mapMangledModuleLazy('"GIF_PICKER_QUERY",query:""', {
    search: filters.byCode('"GIF_PICKER_QUERY",query:e'),
    clear: filters.byCode('"GIF_PICKER_QUERY",query:""')
});

export const GIFPickerViewStore = findStoreLazy("GIFPickerViewStore");

export const FavoriteGifsHook: { useFavorites(): any[]; } = mapMangledModuleLazy('.sortBy("order").reverse()', {
    useFavorites: filters.byCode('.sortBy("order")')
});

// Discord's UserSettingsTypes.FRECENCY_AND_FAVORITES_SETTINGS (UserSettingsProtoStore.hasLoaded key).
export const FRECENCY_SETTINGS_TYPE = 2;

let missing: string[] | null = null;

// Discord pieces the panel can't work without that a Discord update could no longer resolve. Checked
// once per session; when any is missing the GIF tab falls back to Discord's own.
export function missingGifPieces(): string[] {
    if (missing) return missing;
    missing = failedProbes({
        "results grid": () => GifResultsGrid.$$vencordGetWrappedComponent(),
        "search bar": () => GifSearchBar.$$vencordGetWrappedComponent(),
        "search actions": () => typeof GifActions.search === "function" && typeof GifActions.clear === "function",
        "GIFPickerViewStore": () => typeof GIFPickerViewStore.getResultItems === "function",
        "favorites hook": () => typeof FavoriteGifsHook.useFavorites === "function",
        "UserSettingsProtoStore": () => typeof UserSettingsProtoStore?.hasLoaded === "function"
    });
    if (missing.length)
        console.error("[GifManager] Discord changed; falling back to its own GIF tab. Missing:", missing.join(", "));
    return missing;
}
