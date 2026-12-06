import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { demoPlaylist } from "@/lib/demo";
import { isPlaylistText, parseM3u } from "@/lib/m3u";
import {
  DEFAULT_SETTINGS,
  type Channel,
  type HistoryItem,
  type Playlist,
  type Settings,
  type TabId,
} from "@/lib/types";

export type Library = {
  playlists: Playlist[];
  favorites: string[];
  hidden: string[];
  removed: string[];
  groupOverride: Record<string, string>;
  history: HistoryItem[];
  settings: Settings;
  logoEpoch: number;
  tab: TabId;
  sleepUntil: number | null;
};

type Session = {
  playingUrl: string | null;
  toast: string | null;
};

type Actions = {
  setTab: (tab: TabId) => void;
  play: (url: string) => void;
  stop: () => void;
  showToast: (text: string | null) => void;
  patchSettings: (patch: Partial<Settings>) => void;
  toggleFavorite: (url: string) => void;
  hideUrls: (urls: string[]) => void;
  unhideUrls: (urls: string[]) => void;
  removeUrls: (urls: string[]) => void;
  moveUrls: (urls: string[], group: string) => void;
  remember: (channel: Channel, position: number) => void;
  clearHistory: () => void;
  addPlaylist: (playlist: Playlist) => void;
  replacePlaylist: (id: string, playlist: Playlist) => void;
  renamePlaylist: (id: string, name: string) => void;
  removePlaylist: (id: string) => void;
  bumpLogos: () => void;
  setSleepUntil: (until: number | null) => void;
  resetAll: () => void;
};

export type MyTvState = Library & Session & Actions;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function libraryData(): Library {
  return {
    playlists: [demoPlaylist()],
    favorites: [],
    hidden: [],
    removed: [],
    groupOverride: {},
    history: [],
    settings: DEFAULT_SETTINGS,
    logoEpoch: 0,
    tab: "home",
    sleepUntil: null,
  };
}

function memoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  return {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
}

export function playlistFromText(input: {
  name: string;
  text: string;
  source: string;
  sourceKind: "url" | "file";
  fallbackUrl?: string;
}): { playlist: Playlist } | { error: "empty" | "bad" } {
  if (!isPlaylistText(input.text)) return { error: "bad" };
  const id = uid("pl");
  let channels = parseM3u(input.text, id);
  if (!channels.length && input.fallbackUrl && /^https?:\/\//i.test(input.fallbackUrl)) {
    channels = parseM3u(
      `#EXTM3U\n#EXTINF:-1,${input.name || "Stream"}\n${input.fallbackUrl}\n`,
      id,
    );
  }
  if (!channels.length) return { error: "empty" };
  return {
    playlist: {
      id,
      name: input.name.trim().slice(0, 80) || input.source.slice(0, 80),
      source: input.source,
      sourceKind: input.sourceKind,
      addedAt: Date.now(),
      channels,
    },
  };
}

export const useMyTv = create<MyTvState>()(
  persist(
    (set) => ({
      ...libraryData(),
      playingUrl: null,
      toast: null,
      setTab: (tab) => set({ tab }),
      play: (url) => set({ playingUrl: url }),
      stop: () => set({ playingUrl: null }),
      showToast: (text) => set({ toast: text }),
      patchSettings: (patch) =>
        set((state) => ({ settings: { ...state.settings, ...patch } })),
      toggleFavorite: (url) =>
        set((state) => ({
          favorites: state.favorites.includes(url)
            ? state.favorites.filter((item) => item !== url)
            : [url, ...state.favorites],
        })),
      hideUrls: (urls) =>
        set((state) => ({
          hidden: [...new Set([...state.hidden, ...urls])],
        })),
      unhideUrls: (urls) =>
        set((state) => {
          const drop = new Set(urls);
          return { hidden: state.hidden.filter((url) => !drop.has(url)) };
        }),
      removeUrls: (urls) =>
        set((state) => {
          const drop = new Set(urls);
          return {
            removed: [...new Set([...state.removed, ...urls])],
            favorites: state.favorites.filter((url) => !drop.has(url)),
            hidden: state.hidden.filter((url) => !drop.has(url)),
          };
        }),
      moveUrls: (urls, group) =>
        set((state) => {
          const next = { ...state.groupOverride };
          for (const url of urls) next[url] = group;
          return { groupOverride: next };
        }),
      remember: (channel, position) =>
        set((state) => {
          const item: HistoryItem = {
            url: channel.url,
            name: channel.name,
            group: channel.group,
            logo: channel.logo,
            kind: channel.kind,
            at: Date.now(),
            position: Number.isFinite(position) ? position : 0,
          };
          return {
            history: [item, ...state.history.filter((entry) => entry.url !== channel.url)].slice(
              0,
              40,
            ),
          };
        }),
      clearHistory: () => set({ history: [] }),
      addPlaylist: (playlist) =>
        set((state) => ({ playlists: [...state.playlists, playlist] })),
      replacePlaylist: (id, playlist) =>
        set((state) => ({
          playlists: state.playlists.map((item) =>
            item.id === id ? { ...playlist, id, addedAt: item.addedAt } : item,
          ),
        })),
      renamePlaylist: (id, name) =>
        set((state) => ({
          playlists: state.playlists.map((item) =>
            item.id === id ? { ...item, name: name.trim().slice(0, 80) || item.name } : item,
          ),
        })),
      removePlaylist: (id) =>
        set((state) => ({ playlists: state.playlists.filter((item) => item.id !== id) })),
      bumpLogos: () => set((state) => ({ logoEpoch: state.logoEpoch + 1 })),
      setSleepUntil: (until) => set({ sleepUntil: until }),
      resetAll: () => set({ ...libraryData(), playingUrl: null, toast: null }),
    }),
    {
      name: "mytv.v1",
      skipHydration: true,
      storage: createJSONStorage(() =>
        typeof window === "undefined" ? memoryStorage() : window.localStorage,
      ),
      partialize: (state) => ({
        playlists: state.playlists,
        favorites: state.favorites,
        hidden: state.hidden,
        removed: state.removed,
        groupOverride: state.groupOverride,
        history: state.history,
        settings: state.settings,
        logoEpoch: state.logoEpoch,
        tab: state.tab,
        sleepUntil: state.sleepUntil,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<Library>;
        return {
          ...current,
          ...saved,
          settings: { ...current.settings, ...saved.settings },
          playlists: saved.playlists ?? current.playlists,
          favorites: saved.favorites ?? [],
          hidden: saved.hidden ?? [],
          removed: saved.removed ?? [],
          groupOverride: saved.groupOverride ?? {},
          history: saved.history ?? [],
          playingUrl: null,
          toast: null,
        };
      },
    },
  ),
);

export function libraryOf(state: MyTvState): Library {
  return {
    playlists: state.playlists,
    favorites: state.favorites,
    hidden: state.hidden,
    removed: state.removed,
    groupOverride: state.groupOverride,
    history: state.history,
    settings: state.settings,
    logoEpoch: state.logoEpoch,
    tab: state.tab,
    sleepUntil: state.sleepUntil,
  };
}
