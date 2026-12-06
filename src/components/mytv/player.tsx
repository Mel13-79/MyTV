import {
  Captions,
  Cast,
  List,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Star,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ChannelArt } from "@/components/mytv/art";
import { collectChannels, groupChannels, siblingChannel } from "@/lib/channels";
import { useI18n } from "@/lib/i18n";
import { libraryOf, useMyTv } from "@/lib/store";
import type { Channel } from "@/lib/types";

type Opt = { id: number; label: string };
type Phase = "loading" | "playing" | "paused" | "reconnect" | "error";
type Sheet = "none" | "settings" | "list";

type RemoteVideo = HTMLVideoElement & {
  remote?: { prompt: () => Promise<void> };
  audioTracks?: {
    length: number;
    [index: number]: { label: string; language: string; enabled: boolean };
  };
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const s = whole % 60;
  const m = Math.floor(whole / 60) % 60;
  const h = Math.floor(whole / 3600);
  const pad = (n: number) => n.toString().padStart(2, "0");
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${m}:${pad(s)}`;
}

export function Player({ channel }: { channel: Channel }) {
  const t = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<{
    currentLevel: number;
    audioTrack: number;
    subtitleTrack: number;
    destroy: () => void;
    levels?: { height?: number; bitrate?: number }[];
    audioTracks?: { id: number; name?: string; lang?: string }[];
    subtitleTracks?: { id: number; name?: string; lang?: string }[];
  } | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [retrySec, setRetrySec] = useState(0);
  const [chrome, setChrome] = useState(true);
  const [sheet, setSheet] = useState<Sheet>("none");
  const [levels, setLevels] = useState<Opt[]>([]);
  const [level, setLevel] = useState(-1);
  const [audios, setAudios] = useState<Opt[]>([]);
  const [audioId, setAudioId] = useState(-1);
  const [subs, setSubs] = useState<Opt[]>([]);
  const [subId, setSubId] = useState(-1);
  const [syncMs, setSyncMs] = useState(0);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [audioOnly, setAudioOnly] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const syncRef = useRef(0);
  const settings = useMyTv((s) => s.settings);
  const favorites = useMyTv((s) => s.favorites);
  const logoEpoch = useMyTv((s) => s.logoEpoch);
  const sleepUntil = useMyTv((s) => s.sleepUntil);
  const playlists = useMyTv((s) => s.playlists);
  const hidden = useMyTv((s) => s.hidden);
  const removed = useMyTv((s) => s.removed);
  const groupOverride = useMyTv((s) => s.groupOverride);
  const [now, setNow] = useState(() => Date.now());

  const favorite = favorites.includes(channel.url);
  const vod = channel.kind === "vod";
  const showCenter = audioOnly || phase !== "playing";

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const state = useMyTv.getState();
    let cancelled = false;
    let silent = false;
    let timer = 0;
    let attempt = 0;
    let mediaRetries = 0;
    let retrying = false;
    let usedNative = false;
    let resumeAt =
      channel.kind === "vod"
        ? (state.history.find((item) => item.url === channel.url)?.position ?? 0)
        : 0;
    let savedAt = 0;
    video.volume = state.settings.volume;
    video.setAttribute("referrerpolicy", state.settings.referrer ? "origin" : "no-referrer");

    const publish = () => {
      const engine = hlsRef.current;
      if (engine?.levels) {
        setLevels(
          engine.levels.map((item, index) => ({
            id: index,
            label: item.height ? `${item.height}p` : `${Math.round((item.bitrate ?? 0) / 1000)} kbps`,
          })),
        );
        setLevel(engine.currentLevel);
      } else setLevels([]);
      if (engine?.audioTracks?.length) {
        setAudios(
          engine.audioTracks.map((item) => ({
            id: item.id,
            label: item.name || item.lang || `#${item.id + 1}`,
          })),
        );
        setAudioId(engine.audioTrack);
      } else {
        const native = (video as RemoteVideo).audioTracks;
        if (native && native.length > 1) {
          const opts: Opt[] = [];
          for (let i = 0; i < native.length; i++) {
            const track = native[i];
            opts.push({ id: i, label: track.label || track.language || `#${i + 1}` });
            if (track.enabled) setAudioId(i);
          }
          setAudios(opts);
        } else setAudios([]);
      }
      if (engine?.subtitleTracks?.length) {
        setSubs(
          engine.subtitleTracks.map((item) => ({
            id: item.id,
            label: item.name || item.lang || `#${item.id + 1}`,
          })),
        );
        setSubId(engine.subtitleTrack);
      } else {
        const tracks = [...video.textTracks];
        setSubs(
          tracks.map((track, index) => ({
            id: index,
            label: track.label || track.language || `#${index + 1}`,
          })),
        );
        const active = tracks.findIndex((track) => track.mode === "showing");
        setSubId(active);
      }
    };

    const destroyEngine = () => {
      silent = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.removeAttribute("src");
      video.load();
      silent = false;
    };

    const remember = () => {
      if (!Number.isFinite(video.currentTime)) return;
      resumeAt = video.currentTime;
      const stamp = Date.now();
      if (stamp - savedAt < 4000) return;
      savedAt = stamp;
      useMyTv.getState().remember(channel, video.currentTime);
    };

    const schedule = () => {
      if (cancelled || silent || retrying) return;
      if (!useMyTv.getState().settings.reconnect) {
        setPhase("error");
        return;
      }
      if (usedNative && /m3u8/i.test(channel.url)) {
        usedNative = false;
        void arm(true);
        return;
      }
      const delay = Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5));
      attempt += 1;
      retrying = true;
      setRetrySec(Math.round(delay / 1000));
      setPhase("reconnect");
      timer = window.setTimeout(() => {
        retrying = false;
        mediaRetries = 0;
        void arm(false);
      }, delay);
    };

    const arm = async (forceMse: boolean) => {
      if (cancelled) return;
      destroyEngine();
      if (cancelled) return;
      setPhase("loading");
      const decoder = useMyTv.getState().settings.decoder;
      const isHls = /m3u8(\?|$)/i.test(channel.url);
      const mod = isHls ? await import("hls.js") : null;
      if (cancelled) return;
      const Hls = mod?.default;
      const canMse = Boolean(Hls && Hls.isSupported());
      const wantMse = isHls && canMse && (forceMse || decoder === "mse" || decoder === "auto");
      if (wantMse && Hls) {
        usedNative = false;
        const engine = new Hls({
          enableWorker: true,
          lowLatencyMode: channel.kind === "live",
          capLevelToPlayerSize: true,
          manifestLoadingMaxRetry: 1,
          fragLoadingMaxRetry: 3,
        });
        hlsRef.current = engine;
        engine.on(Hls.Events.MANIFEST_PARSED, () => {
          publish();
          if (channel.kind === "vod" && resumeAt > 5) {
            try {
              video.currentTime = resumeAt;
            } catch {
              /* not seekable yet */
            }
          }
          void video.play().catch(() => setPhase("paused"));
        });
        engine.on(Hls.Events.AUDIO_TRACKS_UPDATED, publish);
        engine.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, publish);
        engine.on(Hls.Events.LEVEL_SWITCHED, publish);
        engine.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || cancelled) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
            mediaRetries += 1;
            engine.recoverMediaError();
            return;
          }
          schedule();
        });
        engine.loadSource(channel.url);
        engine.attachMedia(video);
        return;
      }
      usedNative = isHls;
      video.src = channel.url;
      void video.play().catch(() => setPhase("paused"));
    };

    video.onloadedmetadata = () => {
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      publish();
      if (
        channel.kind === "vod" &&
        resumeAt > 5 &&
        Number.isFinite(video.duration) &&
        resumeAt < video.duration - 8
      ) {
        video.currentTime = resumeAt;
      }
    };
    video.ontimeupdate = () => {
      setPosition(video.currentTime || 0);
      if (Number.isFinite(video.duration)) setDuration(video.duration);
      remember();
    };
    video.onplay = () => setPhase("playing");
    video.onplaying = () => {
      setPhase("playing");
      setAudioOnly(video.videoWidth === 0);
      attempt = 0;
    };
    video.onwaiting = () => {
      if (!video.paused) setPhase("loading");
    };
    video.onpause = () => {
      remember();
      setPhase("paused");
    };
    video.onended = () => {
      remember();
      const latest = useMyTv.getState();
      if (latest.settings.autoplayNext && channel.kind === "vod") {
        const next = siblingChannel(libraryOf(latest), channel.url, 1);
        if (next && next.url !== channel.url) {
          latest.play(next.url);
          return;
        }
      }
      setPhase("paused");
    };
    video.onerror = () => {
      if (!silent) schedule();
    };
    video.textTracks.onaddtrack = () => publish();

    const session = navigator.mediaSession;
    if (session) {
      session.metadata = new MediaMetadata({
        title: channel.name,
        artist: channel.group || "MyTV",
      });
      const safe = (fn: () => void) => {
        try {
          fn();
        } catch {
          /* unsupported action */
        }
      };
      safe(() => session.setActionHandler("play", () => void video.play()));
      safe(() => session.setActionHandler("pause", () => video.pause()));
      safe(() =>
        session.setActionHandler("previoustrack", () => {
          const next = siblingChannel(libraryOf(useMyTv.getState()), channel.url, -1);
          if (next) useMyTv.getState().play(next.url);
        }),
      );
      safe(() =>
        session.setActionHandler("nexttrack", () => {
          const next = siblingChannel(libraryOf(useMyTv.getState()), channel.url, 1);
          if (next) useMyTv.getState().play(next.url);
        }),
      );
      safe(() =>
        session.setActionHandler("seekbackward", () => {
          video.currentTime = Math.max(0, video.currentTime - 10);
        }),
      );
      safe(() =>
        session.setActionHandler("seekforward", () => {
          const cap = Number.isFinite(video.duration) ? video.duration : video.currentTime + 10;
          video.currentTime = Math.min(cap, video.currentTime + 10);
        }),
      );
    }

    let lock: WakeLockSentinel | null = null;
    const claim = () => {
      const wake = navigator.wakeLock;
      if (!wake) return;
      void wake
        .request("screen")
        .then((sentinel) => {
          lock = sentinel;
        })
        .catch(() => undefined);
    };
    const onVis = () => {
      if (document.visibilityState === "visible" && !video.paused) claim();
    };
    document.addEventListener("visibilitychange", onVis);
    claim();

    const pref = state.settings.orientation;
    if (pref !== "auto") {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      void orientation.lock?.(pref).catch(() => undefined);
    }

    void arm(false);

    return () => {
      cancelled = true;
      silent = true;
      window.clearTimeout(timer);
      remember();
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => undefined);
      try {
        screen.orientation.unlock();
      } catch {
        /* not locked */
      }
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.onerror = null;
      video.onended = null;
      if (session) {
        session.metadata = null;
        for (const action of [
          "play",
          "pause",
          "previoustrack",
          "nexttrack",
          "seekbackward",
          "seekforward",
        ] as const) {
          try {
            session.setActionHandler(action, null);
          } catch {
            /* ignore */
          }
        }
      }
    };
  }, [channel, reloadToken]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.volume = settings.volume;
  }, [settings.volume]);

  useEffect(() => {
    if (!chrome || phase !== "playing" || sheet !== "none") return;
    const timer = window.setTimeout(() => setChrome(false), 4000);
    return () => window.clearTimeout(timer);
  }, [chrome, phase, sheet, position]);

  useEffect(() => {
    const minutes = useMyTv.getState().settings.sleepMinutes;
    if (minutes > 0 && !useMyTv.getState().sleepUntil) {
      useMyTv.getState().setSleepUntil(Date.now() + minutes * 60_000);
    }
  }, [channel.url]);

  useEffect(() => {
    if (!sleepUntil) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [sleepUntil]);

  useEffect(() => {
    if (sleepUntil && now >= sleepUntil) {
      useMyTv.getState().setSleepUntil(null);
      useMyTv.getState().stop();
    }
  }, [now, sleepUntil]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const video = videoRef.current;
      if (!video) return;
      if (event.key === " ") {
        event.preventDefault();
        if (video.paused) void video.play();
        else video.pause();
      } else if (event.key === "Escape") {
        if (sheet !== "none") setSheet("none");
        else useMyTv.getState().stop();
      } else if (event.key === "ArrowRight" && vod) {
        const cap = Number.isFinite(video.duration) ? video.duration : video.currentTime + 10;
        video.currentTime = Math.min(cap, video.currentTime + 10);
      } else if (event.key === "ArrowLeft" && vod) {
        video.currentTime = Math.max(0, video.currentTime - 10);
      } else if (event.key === "f") {
        setChrome((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, vod]);

  function seekBy(seconds: number) {
    const video = videoRef.current;
    if (!video || !vod) return;
    const cap = Number.isFinite(video.duration) ? video.duration : video.currentTime + seconds;
    video.currentTime = Math.min(cap, Math.max(0, video.currentTime + seconds));
    setChrome(true);
  }

  function nudge(delta: number) {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.max(-15_000, Math.min(15_000, syncRef.current + delta));
    const step = (next - syncRef.current) / 1000;
    syncRef.current = next;
    setSyncMs(next);
    if (Number.isFinite(video.currentTime)) {
      try {
        video.currentTime = Math.max(0, video.currentTime + step);
      } catch {
        /* live window */
      }
    }
  }

  function chooseLevel(id: number) {
    const engine = hlsRef.current;
    if (engine) engine.currentLevel = id;
    setLevel(id);
  }

  function chooseAudio(id: number) {
    const engine = hlsRef.current;
    if (engine && audios.length) engine.audioTrack = id;
    else {
      const native = (videoRef.current as RemoteVideo | null)?.audioTracks;
      if (native) {
        for (let i = 0; i < native.length; i++) native[i].enabled = i === id;
      }
    }
    setAudioId(id);
  }

  function chooseSub(id: number) {
    const engine = hlsRef.current;
    if (engine && subs.length) engine.subtitleTrack = id;
    const video = videoRef.current;
    if (video) {
      [...video.textTracks].forEach((track, index) => {
        track.mode = index === id ? "showing" : "disabled";
      });
    }
    setSubId(id);
  }

  function go(dir: 1 | -1) {
    const next = siblingChannel(libraryOf(useMyTv.getState()), channel.url, dir);
    if (next) useMyTv.getState().play(next.url);
  }

  async function togglePip() {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) {
      useMyTv.getState().showToast(t("pipUnavailable"));
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      useMyTv.getState().showToast(t("pipUnavailable"));
    }
  }

  async function cast() {
    const remote = (videoRef.current as RemoteVideo | null)?.remote;
    if (!remote) {
      useMyTv.getState().showToast(t("castUnavailable"));
      return;
    }
    try {
      await remote.prompt();
    } catch {
      useMyTv.getState().showToast(t("castUnavailable"));
    }
  }

  const lib = libraryOf(useMyTv.getState());
  const list = collectChannels({ ...lib, playlists, hidden, removed, groupOverride }, { kind: channel.kind, hidden: "hide" });
  const grouped = groupChannels(list);
  const sleepLeft = sleepUntil ? Math.max(0, Math.ceil((sleepUntil - now) / 1000)) : 0;
  const clock = new Date().toLocaleTimeString(settings.lang === "ru" ? "ru-RU" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="fixed inset-0 z-40 bg-bg">
      <video
        ref={videoRef}
        className="h-full w-full bg-bg object-contain"
        playsInline
        onClick={() => setChrome((value) => !value)}
      />

      {showCenter ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-6">
          <div className="flex max-w-sm flex-col items-center gap-4 text-center">
            <div className="h-36 w-36 overflow-hidden rounded-xl ring-1 ring-line">
              <ChannelArt
                name={channel.name}
                logo={channel.logo}
                epoch={logoEpoch}
                className="h-full w-full text-3xl"
                imgClassName="h-full w-full p-4"
              />
            </div>
            {phase === "loading" || phase === "reconnect" ? <div className="spinner h-8 w-8" /> : null}
            {phase === "paused" ? (
              <button
                type="button"
                className="pointer-events-auto grid h-14 w-14 place-items-center rounded-xl bg-accent text-ink"
                onClick={() => void videoRef.current?.play()}
                aria-label={t("play")}
              >
                <Play className="h-6 w-6 fill-current" />
              </button>
            ) : null}
            {phase === "error" || phase === "reconnect" ? (
              <div className="pointer-events-auto">
                <p className="text-sm text-muted">
                  {phase === "reconnect" ? `${t("reconnecting")} · ${retrySec}s` : t("noSignal")}
                </p>
                <button
                  type="button"
                  className="mt-3 rounded-xl bg-raised px-4 py-3 text-sm"
                  onClick={() => setReloadToken((value) => value + 1)}
                >
                  {t("retry")}
                </button>
              </div>
            ) : null}
            {audioOnly && phase === "playing" ? <p className="text-sm text-muted">{t("audioOnly")}</p> : null}
          </div>
        </div>
      ) : null}

      {chrome ? (
        <>
          <div className="absolute inset-x-0 top-0 flex items-start gap-3 bg-bg/80 px-4 pt-4 pb-4">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg">
              <ChannelArt
                name={channel.name}
                logo={channel.logo}
                epoch={logoEpoch}
                className="h-full w-full text-sm"
                imgClassName="h-full w-full p-1"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold">{channel.name}</p>
              <p className="truncate text-sm text-muted">{channel.group || t("noGroup")}</p>
            </div>
            <div className="text-right">
              <p className="text-sm text-muted tabular-nums">{clock}</p>
              {sleepLeft > 0 ? <p className="text-xs text-accent tabular-nums">{formatTime(sleepLeft)}</p> : null}
            </div>
            <button
              type="button"
              className="grid h-11 w-11 place-items-center"
              onClick={() => useMyTv.getState().stop()}
              aria-label={t("close")}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="absolute inset-x-0 bottom-0 bg-bg/90 px-3 pt-4 pb-4">
            {vod && duration > 0 ? (
              <div className="mb-3 flex items-center gap-3 px-1">
                <span className="w-12 text-xs text-muted tabular-nums">{formatTime(position)}</span>
                <input
                  type="range"
                  min={0}
                  max={duration}
                  step={0.1}
                  value={Math.min(position, duration)}
                  aria-label={t("play")}
                  onChange={(event) => {
                    const video = videoRef.current;
                    if (!video) return;
                    video.currentTime = Number(event.target.value);
                  }}
                />
                <span className="w-12 text-right text-xs text-muted tabular-nums">{formatTime(duration)}</span>
              </div>
            ) : (
              <p className="mb-3 text-center text-xs font-medium tracking-wide text-accent uppercase">
                {t("liveBadge")}
              </p>
            )}

            <div className="flex items-center justify-center gap-1">
              {[60, 30, 10].map((step) => (
                <button
                  key={`b${step}`}
                  type="button"
                  disabled={!vod}
                  className="h-11 min-w-11 rounded-xl px-2 text-xs text-fg disabled:opacity-30"
                  onClick={() => seekBy(-step)}
                >
                  −{step}
                </button>
              ))}
              <button
                type="button"
                className="mx-1 grid h-14 w-14 place-items-center rounded-xl bg-accent text-ink"
                onClick={() => {
                  const video = videoRef.current;
                  if (!video) return;
                  if (video.paused) void video.play();
                  else video.pause();
                }}
                aria-label={phase === "playing" ? t("pause") : t("play")}
              >
                {phase === "playing" ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 fill-current" />}
              </button>
              {[10, 30, 60].map((step) => (
                <button
                  key={`f${step}`}
                  type="button"
                  disabled={!vod}
                  className="h-11 min-w-11 rounded-xl px-2 text-xs text-fg disabled:opacity-30"
                  onClick={() => seekBy(step)}
                >
                  +{step}
                </button>
              ))}
            </div>

            <div className="mt-3 flex items-center gap-2 px-1">
              <button
                type="button"
                className="grid h-11 w-11 place-items-center"
                aria-label={t("volume")}
                onClick={() => useMyTv.getState().patchSettings({ volume: settings.volume === 0 ? 1 : 0 })}
              >
                {settings.volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={settings.volume}
                aria-label={t("volume")}
                onChange={(event) => useMyTv.getState().patchSettings({ volume: Number(event.target.value) })}
              />
            </div>

            <div className="mt-2 flex items-center justify-between">
              <IconBtn label={t("prevChannel")} onClick={() => go(-1)}>
                <SkipBack className="h-5 w-5" />
              </IconBtn>
              <IconBtn label={t("nextChannel")} onClick={() => go(1)}>
                <SkipForward className="h-5 w-5" />
              </IconBtn>
              <IconBtn label={t("pip")} onClick={() => void togglePip()}>
                <PictureInPicture2 className="h-5 w-5" />
              </IconBtn>
              <IconBtn
                label={t("favorite")}
                pressed={favorite}
                onClick={() => {
                  useMyTv.getState().toggleFavorite(channel.url);
                  useMyTv.getState().showToast(favorite ? t("favoriteOff") : t("favoriteOn"));
                }}
              >
                <Star className={favorite ? "h-5 w-5 fill-accent text-accent" : "h-5 w-5"} />
              </IconBtn>
              <IconBtn label={t("playerSettings")} onClick={() => setSheet("settings")}>
                <Settings2 className="h-5 w-5" />
              </IconBtn>
              <IconBtn label={t("channelList")} onClick={() => setSheet("list")}>
                <List className="h-5 w-5" />
              </IconBtn>
              <IconBtn label={t("cast")} onClick={() => void cast()}>
                <Cast className="h-5 w-5" />
              </IconBtn>
            </div>
          </div>
        </>
      ) : null}

      {sheet !== "none" ? (
        <div className="absolute inset-0 z-20 flex items-end bg-bg/70" onClick={() => setSheet("none")}>
          <div
            className="max-h-[80%] w-full overflow-y-auto rounded-t-xl bg-surface p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{sheet === "settings" ? t("playerSettings") : t("channelList")}</h2>
              <button type="button" aria-label={t("close")} onClick={() => setSheet("none")}>
                <X className="h-5 w-5" />
              </button>
            </div>
            {sheet === "list" ? (
              grouped.map((group) => (
                <section key={group.group || "none"} className="mb-3">
                  <p className="mb-1 text-xs text-muted">{group.group || t("noGroup")}</p>
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={
                        item.url === channel.url
                          ? "flex w-full items-center gap-3 rounded-xl bg-raised px-2 py-2 text-left text-accent"
                          : "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left"
                      }
                      onClick={() => {
                        useMyTv.getState().play(item.url);
                        setSheet("none");
                      }}
                    >
                      <span className="h-8 w-12 overflow-hidden rounded-lg">
                        <ChannelArt
                          name={item.name}
                          logo={item.logo}
                          epoch={logoEpoch}
                          className="h-full w-full text-xs"
                          imgClassName="h-full w-full"
                        />
                      </span>
                      <span className="truncate">{item.name}</span>
                    </button>
                  ))}
                </section>
              ))
            ) : (
              <div className="flex flex-col gap-4">
                <TrackBlock title={t("quality")}>
                  <TrackButton active={level === -1} label={t("auto")} onClick={() => chooseLevel(-1)} />
                  {levels.map((opt) => (
                    <TrackButton key={opt.id} active={level === opt.id} label={opt.label} onClick={() => chooseLevel(opt.id)} />
                  ))}
                </TrackBlock>
                <TrackBlock title={t("audio")}>
                  {audios.length ? (
                    audios.map((opt) => (
                      <TrackButton key={opt.id} active={audioId === opt.id} label={opt.label} onClick={() => chooseAudio(opt.id)} />
                    ))
                  ) : (
                    <p className="text-sm text-muted">{t("auto")}</p>
                  )}
                </TrackBlock>
                <TrackBlock title={t("subs")}>
                  <TrackButton active={subId < 0} label={t("off")} onClick={() => chooseSub(-1)} />
                  {subs.map((opt) => (
                    <TrackButton key={opt.id} active={subId === opt.id} label={opt.label} onClick={() => chooseSub(opt.id)} />
                  ))}
                </TrackBlock>
                <div>
                  <p className="text-sm text-muted">
                    {t("delay")} · {(syncMs / 1000).toFixed(1)}s
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" className="h-11 flex-1 rounded-xl bg-raised" onClick={() => nudge(-500)}>
                      −0.5s
                    </button>
                    <button type="button" className="h-11 flex-1 rounded-xl bg-raised" onClick={() => nudge(500)}>
                      +0.5s
                    </button>
                  </div>
                </div>
                <div>
                  <p className="text-sm text-muted">{t("sleep")}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[0, 15, 30, 45, 60, 90].map((minutes) => (
                      <button
                        key={minutes}
                        type="button"
                        className="rounded-xl bg-raised px-3 py-2 text-sm"
                        onClick={() => {
                          useMyTv.getState().patchSettings({ sleepMinutes: minutes });
                          useMyTv.getState().setSleepUntil(minutes ? Date.now() + minutes * 60_000 : null);
                        }}
                      >
                        {minutes === 0 ? t("sleepOff") : `${minutes}`}
                      </button>
                    ))}
                  </div>
                </div>
                {channel.userAgent ? (
                  <p className="text-xs text-muted">
                    {t("uaNote")}: {channel.userAgent}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="flex h-12 items-center justify-center gap-2 rounded-xl bg-accent font-semibold text-ink"
                  onClick={() => {
                    syncRef.current = 0;
                    setSyncMs(0);
                    setReloadToken((value) => value + 1);
                    setSheet("none");
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                  {t("resetSync")}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function IconBtn({
  children,
  label,
  onClick,
  pressed,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className="grid h-11 w-11 place-items-center"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function TrackBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-sm text-muted">
        <Captions className="h-4 w-4" />
        {title}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function TrackButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active ? "rounded-xl bg-accent px-3 py-2 text-sm font-medium text-ink" : "rounded-xl bg-raised px-3 py-2 text-sm"
      }
    >
      {label}
    </button>
  );
}
