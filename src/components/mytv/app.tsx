import { Clapperboard, LayoutGrid, Settings, Tv } from "lucide-react";
import { useEffect, useRef } from "react";
import { GuideScreen } from "@/components/mytv/guide";
import { HomeScreen } from "@/components/mytv/home";
import { Player } from "@/components/mytv/player";
import { SettingsScreen } from "@/components/mytv/settings-screen";
import { channelByUrl } from "@/lib/channels";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { libraryOf, useMyTv } from "@/lib/store";
import type { TabId } from "@/lib/types";

const TABS: TabId[] = ["home", "live", "vod", "settings"];

export function MyTvApp() {
  useEffect(() => {
    void useMyTv.persist.rehydrate();
  }, []);
  return <Shell />;
}

function Shell() {
  const t = useI18n();
  const tab = useMyTv((s) => s.tab);
  const setTab = useMyTv((s) => s.setTab);
  const playingUrl = useMyTv((s) => s.playingUrl);
  const toast = useMyTv((s) => s.toast);
  const showToast = useMyTv((s) => s.showToast);
  const state = useMyTv();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const channel = playingUrl ? channelByUrl(libraryOf(state), playingUrl) : null;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => showToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast, showToast]);

  useEffect(() => {
    const previous = document.title;
    if (channel) document.title = `${channel.name} · MyTV`;
    else document.title = "MyTV";
    return () => {
      document.title = previous;
    };
  }, [channel]);

  const items: { id: TabId; label: string; icon: typeof Tv }[] = [
    { id: "home", label: t("home"), icon: LayoutGrid },
    { id: "live", label: t("live"), icon: Tv },
    { id: "vod", label: t("vod"), icon: Clapperboard },
    { id: "settings", label: t("settings"), icon: Settings },
  ];

  return (
    <div className="h-app bg-bg text-fg">
      <div
        className="h-full overflow-y-auto"
        onTouchStart={(event) => {
          const point = event.changedTouches[0];
          if (!point) return;
          if ((event.target as HTMLElement).closest("input, textarea")) return;
          touch.current = { x: point.clientX, y: point.clientY };
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start || playingUrl) return;
          const point = event.changedTouches[0];
          if (!point) return;
          const dx = point.clientX - start.x;
          const dy = point.clientY - start.y;
          if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
          const index = TABS.indexOf(tab);
          const next = TABS[index + (dx < 0 ? 1 : -1)];
          if (next) setTab(next);
        }}
      >
        {tab === "home" ? <HomeScreen /> : null}
        {tab === "live" ? <GuideScreen kind="live" /> : null}
        {tab === "vod" ? <GuideScreen kind="vod" /> : null}
        {tab === "settings" ? <SettingsScreen /> : null}
      </div>

      {channel ? null : (
        <nav className="nav-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface">
          <ul className="grid grid-cols-4">
            {items.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={cn(
                      "flex h-16 w-full flex-col items-center justify-center gap-1 text-xs",
                      active ? "text-accent" : "text-muted",
                    )}
                    onClick={() => setTab(item.id)}
                  >
                    <Icon className="h-5 w-5" />
                    {item.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {channel ? <Player channel={channel} /> : null}

      {toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4">
          <p className="rounded-xl bg-raised px-4 py-3 text-sm text-fg ring-1 ring-line">{toast}</p>
        </div>
      ) : null}
    </div>
  );
}
