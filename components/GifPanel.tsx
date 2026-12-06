/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// GifManager's own classic GIF tab: search bar + one grid of tiles (Favorites, collections, Trash)
// that open into gif views. Mounted in place of Discord's GIF tab in both expression pickers.

import { isPluginEnabled, plugins } from "@api/PluginManager";
import { React, useEffect, useMemo, useReducer, useRef, UserSettingsProtoStore, useState, useStateFromStores } from "@webpack/common";

import * as CollectionManager from "../CollectionManager";
import { TRASH_CATEGORY_NAME } from "../constants";
import { FavoriteGifsHook, FRECENCY_SETTINGS_TYPE, GifActions, GIFPickerViewStore, GifResultsGrid, GifSearchBar } from "../utils/discordGif";
import { buildTiles, collectionItems, pickFavoritesCover, processFavorites, trashItems } from "../utils/panelData";
import { setPanelHandle } from "../utils/panelHandle";
import { gridKeyFor, gridPropsFor, PanelView, RESULT_TYPE, viewForTile } from "../utils/panelModel";

type Sender = { handleSelectGIF: (gif: any, opts?: unknown) => void; };

export interface GifPanelProps {
    onSelectGIF?: (gif: any, opts?: unknown) => void;
    hideFavorites?: boolean;
    guard: (gif: any, sender: Sender, opts?: unknown) => boolean;
    placeholderSrc: string;
}

const FRONT: PanelView = { kind: "front" };
const SEARCH_PLACEHOLDER = "Search GIFs";

function SearchBar(props: Record<string, any>) {
    // GifProviderSwitcher adds its provider dropdown by wrapping Discord's search bar; its own patch
    // can't reach our header, so hand it our bar the same way.
    const Wrapper = isPluginEnabled("GifProviderSwitcher") ? (plugins.GifProviderSwitcher as any)?.SearchWrapper : null;
    return Wrapper ? <Wrapper Component={GifSearchBar} {...props} /> : <GifSearchBar {...props} />;
}

function BackArrow() {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M3.3 11.3a1 1 0 0 0 0 1.4l7 7a1 1 0 0 0 1.4-1.4L6.42 13H20a1 1 0 1 0 0-2H6.41l5.3-5.3a1 1 0 0 0-1.42-1.4l-7 7Z" />
        </svg>
    );
}

export function GifPanel(props: GifPanelProps) {
    const [view, setView] = useState<PanelView>(FRONT);
    const [query, setQuery] = useState("");
    const [favQuery, setFavQuery] = useState("");
    const [tick, rerender] = useReducer((x: number) => x + 1, 0);
    const searchRef = useRef<HTMLInputElement>(null);

    const viewRef = useRef(view);
    viewRef.current = view;

    useEffect(() => {
        setPanelHandle({ getView: () => viewRef.current, rerender });
        void CollectionManager.refreshCacheCollection().then(rerender);
        return () => {
            setPanelHandle(null);
            GifActions.clear();
        };
    }, []);

    const favs = FavoriteGifsHook.useFavorites();
    const favsLoaded = useStateFromStores([UserSettingsProtoStore], () => UserSettingsProtoStore.hasLoaded(FRECENCY_SETTINGS_TYPE));
    const visibleFavs = useMemo(() => processFavorites(favs, favsLoaded), [favs, favsLoaded, tick]);

    // Favorites tile cover: picked once per mount, re-picked only to upgrade to a locally cached one.
    const coverRef = useRef<ReturnType<typeof pickFavoritesCover>>(null);
    if (!coverRef.current?.src.startsWith("blob:") && visibleFavs.length) {
        const picked = pickFavoritesCover(visibleFavs);
        if (!coverRef.current || picked?.src.startsWith("blob:")) coverRef.current = picked;
    }

    const resultItems = useStateFromStores([GIFPickerViewStore], () => GIFPickerViewStore.getResultItems());
    const resultQuery = useStateFromStores([GIFPickerViewStore], () => GIFPickerViewStore.getResultQuery());
    const suggestions = useStateFromStores([GIFPickerViewStore], () => GIFPickerViewStore.getSuggestions());

    const collection = view.kind === "collection" ? CollectionManager.cache_collections.find(c => c.name === view.name) : undefined;
    const items = view.kind === "trash" ? trashItems() : collection ? collectionItems(collection) : [];
    const tiles = view.kind === "front"
        ? buildTiles({
            collections: CollectionManager.cache_collections,
            favoritesCover: coverRef.current,
            hideFavorites: !!props.hideFavorites,
            placeholderSrc: props.placeholderSrc
        })
        : [];

    const gridProps = gridPropsFor(view, {
        tiles,
        favorites: visibleFavs,
        favQuery,
        items,
        search: { query, resultQuery: resultQuery ?? "", items: resultItems ?? [], suggestions: suggestions ?? [] }
    });

    const focusSearch = () => searchRef.current?.focus();

    const goFront = () => {
        setView(FRONT);
        setFavQuery("");
    };

    const clearSearch = () => {
        setQuery("");
        GifActions.clear();
        goFront();
        focusSearch();
    };

    // Never trim: GifProviderSwitcher re-runs a search by toggling a leading space.
    const onChange = (q: string) => {
        setQuery(q);
        if (q === "") {
            GifActions.clear();
            goFront();
            return;
        }
        setView({ kind: "search" });
        GifActions.search(q, RESULT_TYPE.SEARCH);
    };

    const onSelectSuggestion = (s: string) => {
        setQuery(s);
        setView({ kind: "search" });
        GifActions.search(s, RESULT_TYPE.SEARCH_SUGGESTION, true);
    };

    const back = () => (viewRef.current.kind === "search" ? clearSearch() : goFront());

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape" || e.defaultPrevented || viewRef.current.kind === "front") return;
            e.preventDefault();
            e.stopPropagation();
            back();
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, []);

    // A send held by the guard (CDN probe) is re-dispatched through `send`, so its second pass
    // re-enters the guard, which lets the already-probed gif through.
    const send = (gif: any, opts?: unknown) => {
        if (props.guard(gif, sender, opts)) return;
        props.onSelectGIF?.(gif, opts);
    };
    const sender: Sender = { handleSelectGIF: send };

    const title = view.kind === "favorites" ? "Favorites"
        : view.kind === "collection" ? view.name
            : view.kind === "trash" ? TRASH_CATEGORY_NAME
                : null;

    return (
        <div
            id="gif-picker-tab-panel"
            role="tabpanel"
            aria-labelledby="gif-picker-tab"
            className="gifmgr-panel"
            onClick={e => e.stopPropagation()}
        >
            <div className="gifmgr-panel-header">
                {title == null ? (
                    <div className="gifmgr-panel-search">
                        <SearchBar
                            query={query}
                            onChange={onChange}
                            onClear={clearSearch}
                            placeholder={SEARCH_PLACEHOLDER}
                            aria-label={SEARCH_PLACEHOLDER}
                            autoFocus={true}
                            ref={searchRef}
                        />
                    </div>
                ) : (
                    <>
                        <button type="button" className="gifmgr-panel-back" aria-label="Back" onClick={back}>
                            <BackArrow />
                        </button>
                        <span className="gifmgr-panel-title">{title}</span>
                        {view.kind === "favorites" && visibleFavs.length > 0 && (
                            <div className="gifmgr-panel-search">
                                <GifSearchBar
                                    query={favQuery}
                                    onChange={setFavQuery}
                                    onClear={() => setFavQuery("")}
                                    placeholder="Search favorites"
                                    aria-label="Search favorites"
                                    autoFocus={true}
                                />
                            </div>
                        )}
                    </>
                )}
            </div>
            <div className="gifmgr-panel-content">
                <GifResultsGrid
                    key={gridKeyFor(view)}
                    {...gridProps}
                    onSelectGIF={send}
                    onSelectCategoryTile={(id: string) => {
                        setFavQuery("");
                        setView(viewForTile(id));
                    }}
                    onSelectSuggestion={onSelectSuggestion}
                    searchOffset={0}
                    searchLimit={null}
                    searchTotalResults={gridProps.data.length}
                />
            </div>
        </div>
    );
}
