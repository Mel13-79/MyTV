import { createServerFn } from "@tanstack/react-start";

type FetchInput = { url: string; userAgent: string; referrer: string };

function readInput(input: unknown): FetchInput {
  if (!input || typeof input !== "object") throw new Error("bad");
  const raw = input as Record<string, unknown>;
  return {
    url: typeof raw.url === "string" ? raw.url.trim() : "",
    userAgent: typeof raw.userAgent === "string" ? raw.userAgent.slice(0, 300) : "",
    referrer: typeof raw.referrer === "string" ? raw.referrer.slice(0, 500) : "",
  };
}

function blockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    host === "0.0.0.0"
  ) {
    return true;
  }
  if (host === "::1" || host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")) {
    return true;
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export const fetchPlaylistText = createServerFn({ method: "POST" })
  .validator(readInput)
  .handler(async ({ data }): Promise<{ ok: true; text: string } | { ok: false; error: string }> => {
    let target: URL;
    try {
      target = new URL(data.url);
    } catch {
      return { ok: false, error: "bad-url" };
    }
    if (target.protocol !== "http:" && target.protocol !== "https:") {
      return { ok: false, error: "bad-url" };
    }
    if (blockedHost(target.hostname)) return { ok: false, error: "blocked" };
    const headers: Record<string, string> = {
      Accept: "application/vnd.apple.mpegurl, application/x-mpegurl, audio/x-mpegurl, text/plain, */*",
    };
    if (data.userAgent) headers["User-Agent"] = data.userAgent;
    if (data.referrer) headers.Referer = data.referrer;
    try {
      const response = await fetch(target, {
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return { ok: false, error: `http-${response.status}` };
      const declared = Number(response.headers.get("content-length") ?? "0");
      if (declared > 8_000_000) return { ok: false, error: "too-big" };
      const text = await response.text();
      if (text.length > 8_000_000) return { ok: false, error: "too-big" };
      return { ok: true, text };
    } catch {
      return { ok: false, error: "network" };
    }
  });
