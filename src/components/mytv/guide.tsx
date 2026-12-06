import { Search, Star } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { ChannelArt } from "@/components/mytv/art";
import { collectChannels, groupChannels, matchesQuery } from "@/lib/channels";
import { useI18n } from "@/lib/i18n";
import { libraryOf, useMyTv } from "@/lib/store";
import type { Channel, ChannelKind } from "@/lib/types";

type Filter = "all" | "favorites" | "history" | "hidden";

export function GuideScreen({ kind }: { kind: ChannelKind }) {
  const t = useI18n();
  const state = useMyTv();
  const play = useMyTv((s) => s.play);
  const toggleFavorite = useMyTv((s) => s.toggleFavorite);
  const showToast = useMyTv((s) => s.showToast);
  const hideUrls = useMyTv((s) => s.hideUrls);
  const unhideUrls = useMyTv((s) => s.unhideUrls);
  const removeUrls = useMyTv((s) => s.removeUrls);
  const moveUrls = useMyTv((s) => s.moveUrls);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [moving, setMoving] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [askDelete, setAskDelete] = useState(false);
  const longTimer = useRef(0);
  const longFired = useRef(false);

  const lib = libraryOf(state);
  const favoriteSet = useMemo(() => new Set(state.favorites), [state.favorites]);
  const base = useMemo(() => {
    if (filter === "hidden") return collectChannels(lib, { kind, hidden: "only" });
    return collectChannels(lib, { kind, hidden: "hide" });
  }, [state.playlists, state.hidden, state.removed, state.groupOverride, kind, filter]);

  const visible = useMemo(() => {
    let list = base.filter((channel) => matchesQuery(channel, query));
    if (filter === "favorites") list = list.filter((channel) => favoriteSet.has(channel.url));
    if (filter === "history") {
      const order = new Map(state.history.map((item, index) => [item.url, index]));
      list = list
        .filter((channel) => order.has(channel.url))
        .sort((a, b) => (order.get(a.url) ?? 0) - (order.get(b.url) ?? 0));
    }
    return list;
  }, [base, query, filter, favoriteSet, state.history]);

  const groups = useMemo(() => groupChannels(visible), [visible]);
  const knownGroups = useMemo(() => {
    const names = new Set<string>();
    for (const channel of collectChannels(lib, { hidden: "all" })) {
      if (channel.group) names.add(channel.group);
    }
    return [...names];
  }, [state.playlists, state.groupOverride, state.removed]);

  const emptyLabel =
    filter === "history"
      ? t("historyEmpty")
      : filter === "hidden"
        ? t("hiddenEmpty")
        : filter === "favorites"
          ? t("favEmpty")
          : kind === "live"
            ? t("liveEmpty")
            : t("vodEmpty");

  function togglePick(url: string) {
    setPicked((current) =>
      current.includes(url) ? current.filter((item) => item !== url) : [...current, url],
    );
  }

  function exitSelect() {
    setSelecting(false);
    setPicked([]);
    setMoving(false);
    setAskDelete(false);
  }

  function applyGroup(name: string) {
    const next = name.trim();
    if (!next || !picked.length) return;
    moveUrls(picked, next);
    showToast(t("moved"));
    exitSelect();
  }

  const chips: { id: Filter; label: string }[] = [
    { id: "all", label: t("all") },
    { id: "favorites", label: t("favorites") },
    { id: "history", label: t("history") },
    { id: "hidden", label: t("hidden") },
  ];

  return (
    <div className="pb-nav">
      <header className="sticky top-0 z-10 bg-bg/95 px-4 pt-4 pb-3 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">{kind === "live" ? t("live") : t("vod")}</h1>
          <button
            type="button"
            className="rounded-lg px-3 py-2 text-sm text-accent"
            onClick={() => (selecting ? exitSelect() : setSelecting(true))}
          >
            {selecting ? t("cancel") : t("select")}
          </button>
        </div>
        <label className="mt-3 flex items-center gap-2 rounded-xl bg-surface px-3 ring-1 ring-line">
          <Search className="h-4 w-4 shrink-0 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search")}
            className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted"
          />
        </label>
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => {
                setFilter(chip.id);
                exitSelect();
              }}
              className={
                filter === chip.id
                  ? "shrink-0 rounded-xl bg-accent px-3 py-2 text-sm font-medium text-ink"
                  : "shrink-0 rounded-xl bg-surface px-3 py-2 text-sm text-fg ring-1 ring-line"
              }
            >
              {chip.label}
            </button>
          ))}
        </div>
      </header>

      {groups.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">{emptyLabel}</p>
      ) : (
        <div className="px-4">
          {groups.map((group, index) => {
            const key = group.group || "__none";
            const expanded = open[key] ?? (query.trim() ? true : index === 0);
            return (
              <section key={key} className="border-b border-line">
                <button
                  type="button"
                  className="flex w-full items-center justify-between py-4 text-left"
                  onClick={() => setOpen((current) => ({ ...current, [key]: !expanded }))}
                  aria-expanded={expanded}
                >
                  <span className="font-medium">{group.group || t("noGroup")}</span>
                  <span className="text-sm text-muted">{group.items.length}</span>
                </button>
                {expanded ? (
                  <ul className="pb-3">
                    {group.items.map((channel) => (
                      <ChannelRow
                        key={channel.id}
                        channel={channel}
                        epoch={state.logoEpoch}
                        favorite={favoriteSet.has(channel.url)}
                        selecting={selecting}
                        picked={picked.includes(channel.url)}
                        onToggleFavorite={() => {
                          const on = favoriteSet.has(channel.url);
                          toggleFavorite(channel.url);
                          showToast(on ? t("favoriteOff") : t("favoriteOn"));
                        }}
                        onOpen={() => {
                          if (longFired.current) {
                            longFired.current = false;
                            return;
                          }
                          if (selecting) togglePick(channel.url);
                          else play(channel.url);
                        }}
                        onPointerDown={() => {
                          window.clearTimeout(longTimer.current);
                          longTimer.current = window.setTimeout(() => {
                            longFired.current = true;
                            setSelecting(true);
                            setPicked((current) =>
                              current.includes(channel.url) ? current : [...current, channel.url],
                            );
                          }, 420);
                        }}
                        onPointerUp={() => window.clearTimeout(longTimer.current)}
                        onPointerLeave={() => window.clearTimeout(longTimer.current)}
                      />
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </div>
      )}

      {selecting && picked.length > 0 ? (
        <div className="fixed inset-x-0 bottom-24 z-20 mx-auto flex w-full max-w-lg flex-wrap gap-2 px-4">
          <div className="flex w-full items-center justify-between rounded-xl bg-raised px-3 py-2 text-sm ring-1 ring-line">
            <span>
              {picked.length} {t("selected")}
            </span>
            <span className="flex gap-2">
              {filter === "hidden" ? (
                <button
                  type="button"
                  className="rounded-lg bg-surface px-3 py-2"
                  onClick={() => {
                    unhideUrls(picked);
                    showToast(t("unhiddenDone"));
                    exitSelect();
                  }}
                >
                  {t("unhide")}
                </button>
              ) : (
                <button
                  type="button"
                  className="rounded-lg bg-surface px-3 py-2"
                  onClick={() => {
                    hideUrls(picked);
                    showToast(t("hiddenDone"));
                    exitSelect();
                  }}
                >
                  {t("hide")}
                </button>
              )}
              <button type="button" className="rounded-lg bg-surface px-3 py-2" onClick={() => setMoving(true)}>
                {t("move")}
              </button>
              <button type="button" className="rounded-lg bg-surface px-3 py-2" onClick={() => setAskDelete(true)}>
                {t("delete")}
              </button>
            </span>
          </div>
        </div>
      ) : null}

      {moving ? (
        <div className="fixed inset-0 z-30 flex items-end bg-bg/70 p-4" onClick={() => setMoving(false)}>
          <div
            className="w-full rounded-xl bg-surface p-4 ring-1 ring-line"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">{t("newGroup")}</h2>
            <input
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder={t("groupPh")}
              className="mt-3 h-12 w-full rounded-xl bg-bg px-3 ring-1 ring-line outline-none"
            />
            <div className="mt-3 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
              {knownGroups.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="rounded-lg bg-raised px-3 py-2 text-sm"
                  onClick={() => applyGroup(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="mt-4 h-12 w-full rounded-xl bg-accent font-semibold text-ink"
              onClick={() => applyGroup(groupName)}
            >
              {t("apply")}
            </button>
          </div>
        </div>
      ) : null}

      {askDelete ? (
        <div className="fixed inset-0 z-30 flex items-end bg-bg/70 p-4">
          <div className="w-full rounded-xl bg-surface p-4 ring-1 ring-line">
            <p>{t("confirmDelete")}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="h-12 flex-1 rounded-xl bg-raised" onClick={() => setAskDelete(false)}>
                {t("cancel")}
              </button>
              <button
                type="button"
                className="h-12 flex-1 rounded-xl bg-accent font-semibold text-ink"
                onClick={() => {
                  removeUrls(picked);
                  showToast(t("deletedDone"));
                  exitSelect();
                }}
              >
                {t("delete")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ChannelRow({
  channel,
  epoch,
  favorite,
  selecting,
  picked,
  onOpen,
  onToggleFavorite,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
}: {
  channel: Channel;
  epoch: number;
  favorite: boolean;
  selecting: boolean;
  picked: boolean;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onPointerDown: () => void;
  onPointerUp: () => void;
  onPointerLeave: () => void;
}) {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
        onClick={onOpen}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onPointerCancel={onPointerLeave}
      >
        {selecting ? (
          <span
            className={
              picked
                ? "grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-accent text-xs font-semibold text-ink"
                : "h-6 w-6 shrink-0 rounded-lg ring-1 ring-line"
            }
            aria-hidden
          >
            {picked ? "✓" : ""}
          </span>
        ) : null}
        <span className="h-12 w-16 shrink-0 overflow-hidden rounded-lg">
          <ChannelArt
            name={channel.name}
            logo={channel.logo}
            epoch={epoch}
            className="h-full w-full text-sm"
            imgClassName="h-full w-full p-1"
          />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{channel.name}</span>
          {channel.tvgId ? <span className="block truncate text-xs text-muted">{channel.tvgId}</span> : null}
        </span>
      </button>
      <button
        type="button"
        className="grid h-11 w-11 shrink-0 place-items-center"
        onClick={onToggleFavorite}
        aria-pressed={favorite}
        aria-label="favorite"
      >
        <Star className={favorite ? "h-5 w-5 fill-accent text-accent" : "h-5 w-5 text-muted"} />
      </button>
    </li>
  );
}
