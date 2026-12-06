import { Play } from "lucide-react";
import { useMemo } from "react";
import { ChannelArt } from "@/components/mytv/art";
import { channelByUrl, collectChannels } from "@/lib/channels";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { libraryOf, useMyTv } from "@/lib/store";
import type { Channel, Density } from "@/lib/types";

function gridClass(density: Density): string {
  if (density === "compact") return "grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6";
  if (density === "wide") return "grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4";
  return "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6";
}

function Tile({
  channel,
  epoch,
  showName,
  onPlay,
}: {
  channel: Channel;
  epoch: number;
  showName: boolean;
  onPlay: () => void;
}) {
  return (
    <button type="button" onClick={onPlay} className="flex min-w-0 flex-col gap-2 text-left">
      <span className="relative block aspect-video overflow-hidden rounded-xl bg-surface ring-1 ring-line">
        <ChannelArt
          name={channel.name}
          logo={channel.logo}
          epoch={epoch}
          className="h-full w-full text-xl"
          imgClassName="h-full w-full p-3"
        />
        {channel.kind === "live" ? (
          <span className="absolute top-2 left-2 rounded-lg bg-bg/80 px-1.5 py-0.5 text-xs font-medium text-accent">
            LIVE
          </span>
        ) : null}
      </span>
      {showName ? (
        <span className="truncate text-center text-sm text-fg">{channel.name}</span>
      ) : (
        <span className="sr-only">{channel.name}</span>
      )}
    </button>
  );
}

export function HomeScreen() {
  const t = useI18n();
  const state = useMyTv();
  const play = useMyTv((s) => s.play);
  const setTab = useMyTv((s) => s.setTab);
  const lib = libraryOf(state);
  const channels = useMemo(() => collectChannels(lib), [state.playlists, state.hidden, state.removed, state.groupOverride]);
  const favoriteSet = useMemo(() => new Set(state.favorites), [state.favorites]);
  const favorites = channels.filter((channel) => favoriteSet.has(channel.url));
  const last = state.history[0];
  const lastChannel = last ? channelByUrl(lib, last.url) : null;
  const hero = lastChannel ?? (last
    ? {
        name: last.name,
        group: last.group,
        logo: last.logo,
        url: last.url,
        kind: last.kind,
      }
    : null);

  return (
    <div className="pb-nav">
      <header className="flex items-center justify-between px-4 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent text-sm font-semibold text-ink">
            M
          </span>
          <div>
            <p className="text-lg leading-none font-semibold">MyTV</p>
            <p className="text-xs text-muted">
              {channels.length} {t("channelsShort")}
            </p>
          </div>
        </div>
      </header>

      <div className="px-4">
        {hero ? (
          <button
            type="button"
            onClick={() => play(hero.url)}
            className="relative flex w-full items-center gap-4 overflow-hidden rounded-xl bg-surface p-4 text-left ring-1 ring-line"
          >
            <span className="h-24 w-24 shrink-0 overflow-hidden rounded-xl">
              <ChannelArt
                name={hero.name}
                logo={hero.logo}
                epoch={state.logoEpoch}
                className="h-full w-full text-2xl"
                imgClassName="h-full w-full p-2"
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="text-xs font-medium tracking-wide text-accent uppercase">
                {t("continueWatch")}
              </span>
              <span className="mt-1 block truncate text-lg font-semibold">{hero.name}</span>
              <span className="block truncate text-sm text-muted">
                {hero.group || t("noGroup")}
              </span>
            </span>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent text-ink">
              <Play className="h-5 w-5 fill-current" />
            </span>
          </button>
        ) : (
          <div className="rounded-xl bg-surface p-5 ring-1 ring-line">
            <p className="text-xs font-medium tracking-wide text-accent uppercase">{t("now")}</p>
            <h1 className="mt-2 text-2xl font-semibold">{t("stockTitle")}</h1>
            <p className="mt-2 max-w-md text-sm text-muted">{t("stockBody")}</p>
            <p className="mt-3 text-sm text-fg">{t("demoHint")}</p>
          </div>
        )}
      </div>

      {favorites.length ? (
        <section className="mt-6">
          <h2 className="px-4 pb-3 text-sm font-medium text-muted">{t("favorites")}</h2>
          <div className={cn("px-4", gridClass(state.settings.density))}>
            {favorites.map((channel) => (
              <Tile
                key={channel.id}
                channel={channel}
                epoch={state.logoEpoch}
                showName={state.settings.showNames}
                onPlay={() => play(channel.url)}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-6">
        <div className="flex items-center justify-between px-4 pb-3">
          <h2 className="text-sm font-medium text-muted">{t("channels")}</h2>
          <button type="button" className="text-sm text-accent" onClick={() => setTab("live")}>
            {t("live")}
          </button>
        </div>
        {channels.length ? (
          <div className={cn("px-4", gridClass(state.settings.density))}>
            {channels.map((channel) => (
              <Tile
                key={channel.id}
                channel={channel}
                epoch={state.logoEpoch}
                showName={state.settings.showNames}
                onPlay={() => play(channel.url)}
              />
            ))}
          </div>
        ) : (
          <div className="mx-4 rounded-xl bg-surface p-5 ring-1 ring-line">
            <p className="font-medium">{t("noChannels")}</p>
            <p className="mt-1 text-sm text-muted">{t("addPlaylistHint")}</p>
            <button
              type="button"
              className="mt-4 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-ink"
              onClick={() => setTab("settings")}
            >
              {t("openSettings")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
