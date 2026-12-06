import type { Channel, ChannelKind } from "@/lib/types";

function hash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function attrsOf(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const quoted = /([A-Za-z0-9-]+)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = quoted.exec(raw))) attrs[m[1].toLowerCase()] = m[2];
  const single = /([A-Za-z0-9-]+)\s*=\s*'([^']*)'/g;
  while ((m = single.exec(raw))) {
    const key = m[1].toLowerCase();
    if (!attrs[key]) attrs[key] = m[2];
  }
  const bare = /([A-Za-z0-9-]+)\s*=\s*([^",\s]+)/g;
  while ((m = bare.exec(raw))) {
    const key = m[1].toLowerCase();
    if (!attrs[key]) attrs[key] = m[2];
  }
  return attrs;
}

function splitExtinf(body: string): { duration: number; attrs: string; title: string } {
  let i = 0;
  while (i < body.length && body[i] !== " " && body[i] !== ",") i++;
  const duration = Number(body.slice(0, i));
  const rest = body.slice(i).trim();
  let inQuote = false;
  let quote = "";
  let comma = -1;
  for (let j = 0; j < rest.length; j++) {
    const ch = rest[j];
    if (inQuote) {
      if (ch === quote) inQuote = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = true;
      quote = ch;
      continue;
    }
    if (ch === ",") {
      comma = j;
      break;
    }
  }
  if (comma < 0) return { duration, attrs: rest, title: rest.trim() };
  return {
    duration,
    attrs: rest.slice(0, comma),
    title: rest.slice(comma + 1).trim(),
  };
}

function kindFor(duration: number, url: string, group: string): ChannelKind {
  if (Number.isFinite(duration) && duration > 0) return "vod";
  if (/\.(mp4|mkv|avi|webm|mov|m4v)(\?|$)/i.test(url)) return "vod";
  if (/(film|movie|vod|кино|сериал|фильм)/i.test(group)) return "vod";
  return "live";
}

function headerValue(raw: string): { key: string; value: string } | null {
  const idx = raw.indexOf("=");
  if (idx < 0) return null;
  return { key: raw.slice(0, idx).trim().toLowerCase(), value: raw.slice(idx + 1).trim() };
}

export function parseM3u(text: string, playlistId: string): Channel[] {
  const cleaned = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (/#EXT-X-TARGETDURATION/i.test(cleaned)) return [];

  const lines = cleaned.split("\n");
  const channels: Channel[] = [];
  let pending: {
    duration: number;
    attrs: Record<string, string>;
    title: string;
    referrer: string;
    userAgent: string;
    group: string;
  } | null = null;

  const flush = (url: string) => {
    const target = url.trim();
    if (!/^https?:\/\//i.test(target)) {
      pending = null;
      return;
    }
    const meta = pending;
    pending = null;
    const attrs = meta?.attrs ?? {};
    const group = attrs["group-title"] || meta?.group || "";
    const name = (meta?.title || attrs["tvg-name"] || target).trim() || target;
    const duration = meta && Number.isFinite(meta.duration) ? meta.duration : -1;
    const referrer =
      meta?.referrer || attrs["http-referrer"] || attrs["referrer"] || "";
    const userAgent =
      meta?.userAgent || attrs["http-user-agent"] || attrs["user-agent"] || "";
    const index = channels.length;
    channels.push({
      id: `${playlistId}:${index}:${hash(target + "\n" + name)}`,
      name,
      group,
      logo: attrs["tvg-logo"] || "",
      tvgId: attrs["tvg-id"] || "",
      url: target,
      referrer,
      userAgent,
      kind: kindFor(duration, target, group),
      duration: duration > 0 ? duration : 0,
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      const parsed = splitExtinf(line.slice("#EXTINF:".length));
      pending = {
        duration: Number.isFinite(parsed.duration) ? parsed.duration : -1,
        attrs: attrsOf(parsed.attrs),
        title: parsed.title,
        referrer: "",
        userAgent: "",
        group: "",
      };
      continue;
    }
    if (/^#EXTGRP:/i.test(line)) {
      if (pending) pending.group = line.slice(line.indexOf(":") + 1).trim();
      continue;
    }
    if (/^#EXTVLCOPT:/i.test(line) || /^#KODIPROP:/i.test(line)) {
      const hv = headerValue(line.slice(line.indexOf(":") + 1));
      if (hv && pending) {
        if (hv.key === "http-referrer" || hv.key === "referer" || hv.key === "referrer") {
          pending.referrer = hv.value;
        } else if (hv.key === "http-user-agent" || hv.key === "user-agent") {
          pending.userAgent = hv.value;
        } else if (hv.key === "inputstream.adaptive.stream_headers") {
          const ref = /referer=([^&]+)/i.exec(hv.value);
          const ua = /user-agent=([^&]+)/i.exec(hv.value);
          if (ref && !pending.referrer) pending.referrer = decodeURIComponent(ref[1]);
          if (ua && !pending.userAgent) pending.userAgent = decodeURIComponent(ua[1]);
        }
      }
      continue;
    }
    if (line.startsWith("#")) continue;
    flush(line);
  }
  return channels;
}

export function isPlaylistText(text: string): boolean {
  return /#EXTM3U|#EXTINF:|https?:\/\//i.test(text);
}
