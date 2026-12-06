export type ChannelKind = "live" | "vod";

export type Channel = {
  id: string;
  name: string;
  group: string;
  logo: string;
  tvgId: string;
  url: string;
  referrer: string;
  userAgent: string;
  kind: ChannelKind;
  duration: number;
};

export type Playlist = {
  id: string;
  name: string;
  source: string;
  sourceKind: "url" | "file";
  addedAt: number;
  channels: Channel[];
};

export type HistoryItem = {
  url: string;
  name: string;
  group: string;
  logo: string;
  kind: ChannelKind;
  at: number;
  position: number;
};

export type Density = "compact" | "normal" | "wide";
export type Decoder = "auto" | "mse" | "native";
export type OrientationPref = "auto" | "landscape" | "portrait";
export type Lang = "ru" | "en";
export type TabId = "home" | "live" | "vod" | "settings";

export type Settings = {
  lang: Lang;
  density: Density;
  showNames: boolean;
  autoplayNext: boolean;
  orientation: OrientationPref;
  sleepMinutes: number;
  userAgent: string;
  referrer: string;
  decoder: Decoder;
  reconnect: boolean;
  volume: number;
};

export const DEFAULT_SETTINGS: Settings = {
  lang: "ru",
  density: "normal",
  showNames: true,
  autoplayNext: true,
  orientation: "auto",
  sleepMinutes: 0,
  userAgent: "",
  referrer: "",
  decoder: "auto",
  reconnect: true,
  volume: 1,
};
