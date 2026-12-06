import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { fetchPlaylistText } from "@/lib/playlist.functions";
import { playlistFromText, useMyTv } from "@/lib/store";
import type { Decoder, Density, OrientationPref, Playlist } from "@/lib/types";

function Seg<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChange(option.id)}
          className={
            value === option.id
              ? "rounded-xl bg-accent px-3 py-2 text-sm font-medium text-ink"
              : "rounded-xl bg-raised px-3 py-2 text-sm text-fg"
          }
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsScreen() {
  const t = useI18n();
  const settings = useMyTv((s) => s.settings);
  const playlists = useMyTv((s) => s.playlists);
  const patchSettings = useMyTv((s) => s.patchSettings);
  const addPlaylist = useMyTv((s) => s.addPlaylist);
  const replacePlaylist = useMyTv((s) => s.replacePlaylist);
  const renamePlaylist = useMyTv((s) => s.renamePlaylist);
  const removePlaylist = useMyTv((s) => s.removePlaylist);
  const bumpLogos = useMyTv((s) => s.bumpLogos);
  const clearHistory = useMyTv((s) => s.clearHistory);
  const resetAll = useMyTv((s) => s.resetAll);
  const showToast = useMyTv((s) => s.showToast);
  const fetchText = useServerFn(fetchPlaylistText);
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [askReset, setAskReset] = useState(false);
  const [dropId, setDropId] = useState<string | null>(null);

  async function ingest(input: {
    label: string;
    text: string;
    source: string;
    sourceKind: "url" | "file";
    fallbackUrl?: string;
    replaceId?: string;
  }) {
    const parsed = playlistFromText({
      name: input.label,
      text: input.text,
      source: input.source,
      sourceKind: input.sourceKind,
      fallbackUrl: input.fallbackUrl,
    });
    if ("error" in parsed) {
      setError(parsed.error === "empty" ? t("playlistEmpty") : t("notM3u"));
      return;
    }
    if (input.replaceId) replacePlaylist(input.replaceId, parsed.playlist);
    else addPlaylist(parsed.playlist);
    setName("");
    setUrl("");
    setError("");
    showToast(t("playlistAdded"));
  }

  async function addByUrl() {
    const target = url.trim();
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      const result = await fetchText({
        data: { url: target, userAgent: settings.userAgent, referrer: settings.referrer },
      });
      if (!result.ok) {
        setError(result.error === "too-big" ? t("fileTooBig") : t("playlistBad"));
        return;
      }
      let label = name.trim();
      if (!label) {
        try {
          label = new URL(target).hostname;
        } catch {
          label = "M3U";
        }
      }
      await ingest({
        label,
        text: result.text,
        source: target,
        sourceKind: "url",
        fallbackUrl: target,
      });
    } finally {
      setBusy(false);
    }
  }

  async function refresh(playlist: Playlist) {
    if (playlist.sourceKind !== "url") return;
    setBusy(true);
    setError("");
    try {
      const result = await fetchText({
        data: {
          url: playlist.source,
          userAgent: settings.userAgent,
          referrer: settings.referrer,
        },
      });
      if (!result.ok) {
        setError(t("playlistBad"));
        return;
      }
      await ingest({
        label: playlist.name,
        text: result.text,
        source: playlist.source,
        sourceKind: "url",
        fallbackUrl: playlist.source,
        replaceId: playlist.id,
      });
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File) {
    if (file.size > 8_000_000) {
      setError(t("fileTooBig"));
      return;
    }
    const text = await file.text();
    await ingest({
      label: name.trim() || file.name.replace(/\.(m3u8?|txt)$/i, ""),
      text,
      source: `file:${file.name}`,
      sourceKind: "file",
    });
  }

  const sleep = [0, 15, 30, 45, 60, 90, 120];

  return (
    <div className="pb-nav px-4 pt-4">
      <h1 className="text-xl font-semibold">{t("settings")}</h1>

      <section className="mt-4 rounded-xl bg-surface p-4 ring-1 ring-line">
        <h2 className="font-medium">{t("playlists")}</h2>
        <label className="mt-3 block text-sm text-muted">
          {t("name")}
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 h-12 w-full rounded-xl bg-bg px-3 text-base text-fg ring-1 ring-line outline-none"
          />
        </label>
        <label className="mt-3 block text-sm text-muted">
          {t("url")}
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="https://"
            className="mt-1 h-12 w-full rounded-xl bg-bg px-3 text-base text-fg ring-1 ring-line outline-none"
          />
        </label>
        {error ? <p className="mt-2 text-sm text-accent">{error}</p> : null}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busy || !url.trim()}
            onClick={() => void addByUrl()}
            className="h-12 flex-1 rounded-xl bg-accent font-semibold text-ink disabled:opacity-40"
          >
            {busy ? t("loading") : t("add")}
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="h-12 flex-1 rounded-xl bg-raised font-medium"
          >
            {t("importFile")}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".m3u,.m3u8,text/plain,application/vnd.apple.mpegurl,audio/x-mpegurl"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void onFile(file);
            }}
          />
        </div>
        <ul className="mt-4 flex flex-col gap-3">
          {playlists.map((playlist) => (
            <li key={playlist.id} className="rounded-xl bg-bg p-3 ring-1 ring-line">
              <input
                defaultValue={playlist.name}
                key={playlist.name}
                aria-label={t("rename")}
                className="w-full bg-transparent font-medium outline-none"
                onBlur={(event) => renamePlaylist(playlist.id, event.target.value)}
              />
              <p className="mt-1 truncate text-xs text-muted">{playlist.source}</p>
              <p className="text-xs text-muted">
                {playlist.channels.length} {t("channelsShort")}
              </p>
              <div className="mt-2 flex gap-2">
                {playlist.sourceKind === "url" ? (
                  <button
                    type="button"
                    className="rounded-lg bg-raised px-3 py-2 text-sm"
                    onClick={() => void refresh(playlist)}
                  >
                    {t("refresh")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="rounded-lg bg-raised px-3 py-2 text-sm"
                  onClick={() => setDropId(playlist.id)}
                >
                  {t("remove")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-4 rounded-xl bg-surface p-4 ring-1 ring-line">
        <h2 className="font-medium">{t("uiSection")}</h2>
        <p className="mt-3 text-sm text-muted">{t("density")}</p>
        <div className="mt-2">
          <Seg<Density>
            value={settings.density}
            onChange={(density) => patchSettings({ density })}
            options={[
              { id: "compact", label: t("compact") },
              { id: "normal", label: t("normal") },
              { id: "wide", label: t("wide") },
            ]}
          />
        </div>
        <label className="mt-4 flex items-center justify-between gap-3 text-sm">
          {t("showNames")}
          <input
            type="checkbox"
            checked={settings.showNames}
            onChange={(event) => patchSettings({ showNames: event.target.checked })}
          />
        </label>
        <p className="mt-4 text-sm text-muted">{t("lang")}</p>
        <div className="mt-2">
          <Seg
            value={settings.lang}
            onChange={(lang) => patchSettings({ lang })}
            options={[
              { id: "ru" as const, label: "Русский" },
              { id: "en" as const, label: "English" },
            ]}
          />
        </div>
      </section>

      <section className="mt-4 rounded-xl bg-surface p-4 ring-1 ring-line">
        <h2 className="font-medium">{t("playbackSection")}</h2>
        <label className="mt-3 flex items-center justify-between gap-3 text-sm">
          {t("autoplay")}
          <input
            type="checkbox"
            checked={settings.autoplayNext}
            onChange={(event) => patchSettings({ autoplayNext: event.target.checked })}
          />
        </label>
        <label className="mt-3 flex items-center justify-between gap-3 text-sm">
          {t("reconnect")}
          <input
            type="checkbox"
            checked={settings.reconnect}
            onChange={(event) => patchSettings({ reconnect: event.target.checked })}
          />
        </label>
        <p className="mt-4 text-sm text-muted">{t("decoder")}</p>
        <div className="mt-2">
          <Seg<Decoder>
            value={settings.decoder}
            onChange={(decoder) => patchSettings({ decoder })}
            options={[
              { id: "auto", label: t("decAuto") },
              { id: "mse", label: t("decMse") },
              { id: "native", label: t("decNative") },
            ]}
          />
        </div>
        <p className="mt-4 text-sm text-muted">{t("orient")}</p>
        <div className="mt-2">
          <Seg<OrientationPref>
            value={settings.orientation}
            onChange={(orientation) => patchSettings({ orientation })}
            options={[
              { id: "auto", label: t("orientAuto") },
              { id: "landscape", label: t("orientLand") },
              { id: "portrait", label: t("orientPort") },
            ]}
          />
        </div>
        <p className="mt-4 text-sm text-muted">{t("sleep")}</p>
        <div className="mt-2">
          <Seg
            value={String(settings.sleepMinutes)}
            onChange={(id) => patchSettings({ sleepMinutes: Number(id) })}
            options={sleep.map((minutes) => ({
              id: String(minutes),
              label: minutes === 0 ? t("sleepOff") : `${minutes} ${t("minutes")}`,
            }))}
          />
        </div>
        <p className="mt-3 text-xs text-muted">{t("wake")}</p>
      </section>

      <section className="mt-4 rounded-xl bg-surface p-4 ring-1 ring-line">
        <h2 className="font-medium">{t("proxy")}</h2>
        <p className="mt-2 text-sm text-muted">{t("proxyHint")}</p>
        <label className="mt-3 block text-sm text-muted">
          {t("userAgent")}
          <input
            value={settings.userAgent}
            onChange={(event) => patchSettings({ userAgent: event.target.value })}
            className="mt-1 h-12 w-full rounded-xl bg-bg px-3 text-base text-fg ring-1 ring-line outline-none"
          />
        </label>
        <label className="mt-3 block text-sm text-muted">
          {t("referrer")}
          <input
            value={settings.referrer}
            onChange={(event) => patchSettings({ referrer: event.target.value })}
            className="mt-1 h-12 w-full rounded-xl bg-bg px-3 text-base text-fg ring-1 ring-line outline-none"
          />
        </label>
      </section>

      <section className="mt-4 rounded-xl bg-surface p-4 ring-1 ring-line">
        <button
          type="button"
          className="h-12 w-full rounded-xl bg-raised text-sm font-medium"
          onClick={() => {
            bumpLogos();
            showToast(t("clearLogosDone"));
          }}
        >
          {t("clearLogos")}
        </button>
        <button
          type="button"
          className="mt-2 h-12 w-full rounded-xl bg-raised text-sm font-medium"
          onClick={() => {
            clearHistory();
            showToast(t("saved"));
          }}
        >
          {t("clearHistory")}
        </button>
        <button
          type="button"
          className="mt-2 h-12 w-full rounded-xl bg-raised text-sm font-medium"
          onClick={() => setAskReset(true)}
        >
          {t("resetApp")}
        </button>
      </section>

      <section className="mt-4 mb-4 rounded-xl bg-surface p-4 ring-1 ring-line">
        <h2 className="font-medium">{t("about")}</h2>
        <p className="mt-2 text-sm text-muted">{t("aboutBody")}</p>
      </section>

      {askReset ? (
        <div className="fixed inset-0 z-30 flex items-end bg-bg/70 p-4">
          <div className="w-full rounded-xl bg-surface p-4 ring-1 ring-line">
            <p>{t("resetConfirm")}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="h-12 flex-1 rounded-xl bg-raised" onClick={() => setAskReset(false)}>
                {t("cancel")}
              </button>
              <button
                type="button"
                className="h-12 flex-1 rounded-xl bg-accent font-semibold text-ink"
                onClick={() => {
                  resetAll();
                  setAskReset(false);
                }}
              >
                {t("reset")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {dropId ? (
        <div className="fixed inset-0 z-30 flex items-end bg-bg/70 p-4">
          <div className="w-full rounded-xl bg-surface p-4 ring-1 ring-line">
            <p>{t("removePlaylistAsk")}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="h-12 flex-1 rounded-xl bg-raised" onClick={() => setDropId(null)}>
                {t("cancel")}
              </button>
              <button
                type="button"
                className="h-12 flex-1 rounded-xl bg-accent font-semibold text-ink"
                onClick={() => {
                  removePlaylist(dropId);
                  setDropId(null);
                }}
              >
                {t("remove")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
