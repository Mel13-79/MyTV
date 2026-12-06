import type { Channel, ChannelKind, HistoryItem } from "@/lib/types";
import type { Library } from "@/lib/store";

export function collectChannels(
  lib: Library,
  opts?: { kind?: ChannelKind; hidden?: "hide" | "only" | "all" },
): Channel[] {
  const removed = new Set(lib.removed);
  const hidden = new Set(lib.hidden);
  const mode = opts?.hidden ?? "hide";
  const out: Channel[] = [];
  for (const playlist of lib.playlists) {
    for (const channel of playlist.channels) {
      if (removed.has(channel.url)) continue;
      const isHidden = hidden.has(channel.url);
      if (mode === "only" && !isHidden) continue;
      if (mode === "hide" && isHidden) continue;
      if (opts?.kind && channel.kind !== opts.kind) continue;
      const group = lib.groupOverride[channel.url] ?? channel.group;
      out.push(group === channel.group ? channel : { ...channel, group });
    }
  }
  return out;
}

export function groupChannels(list: Channel[]): { group: string; items: Channel[] }[] {
  const map = new Map<string, Channel[]>();
  for (const channel of list) {
    const key = channel.group || "";
    const bucket = map.get(key);
    if (bucket) bucket.push(channel);
    else map.set(key, [channel]);
  }
  return [...map.entries()].map(([group, items]) => ({ group, items }));
}

export function matchesQuery(channel: Channel, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    channel.name.toLowerCase().includes(q) ||
    channel.group.toLowerCase().includes(q) ||
    channel.tvgId.toLowerCase().includes(q)
  );
}

export function channelByUrl(lib: Library, url: string): Channel | null {
  return collectChannels(lib, { hidden: "all" }).find((channel) => channel.url === url) ?? null;
}

export function siblingChannel(lib: Library, url: string, dir: 1 | -1): Channel | null {
  const current = channelByUrl(lib, url);
  const list = collectChannels(lib, { kind: current?.kind, hidden: "hide" });
  if (!list.length) return null;
  const index = list.findIndex((channel) => channel.url === url);
  if (index < 0) return list[0] ?? null;
  return list[(index + dir + list.length) % list.length] ?? null;
}

export function historyChannels(lib: Library): { item: HistoryItem; channel: Channel | null }[] {
  const all = collectChannels(lib, { hidden: "all" });
  return lib.history.map((item) => ({
    item,
    channel: all.find((channel) => channel.url === item.url) ?? null,
  }));
}
