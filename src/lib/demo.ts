import { parseM3u } from "@/lib/m3u";
import type { Playlist } from "@/lib/types";

export const DEMO_PLAYLIST_ID = "demo";

export const DEMO_M3U = `#EXTM3U
#EXTINF:-1 tvg-id="akamai.test" tvg-name="Akamai Live" group-title="Демоэфир",Akamai Live
#EXTVLCOPT:http-user-agent=MyTV/1.0
https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8
#EXTINF:600 tvg-id="apple.bipbop" group-title="Тест дорожек" tvg-logo="",Bipbop · несколько дорожек
https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8
#EXTINF:596 tvg-id="bbb.hls" group-title="Открытое кино",Big Buck Bunny · HLS
https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8
#EXTINF:734 tvg-id="sintel.hls" group-title="Открытое кино",Sintel · HLS
https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8
#EXTINF:734 tvg-id="tears.hls" group-title="Открытое кино",Tears of Steel · HLS
https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8
#EXTINF:596 tvg-id="bbb" group-title="Открытое кино",Big Buck Bunny
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4
#EXTINF:888 tvg-id="sintel" group-title="Открытое кино",Sintel
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4
#EXTINF:734 tvg-id="tears" group-title="Открытое кино",Tears of Steel
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4
#EXTINF:653 tvg-id="elephants" group-title="Открытое кино",Elephants Dream
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4
#EXTINF:15 tvg-id="blazes" group-title="Ролики",For Bigger Blazes
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4
#EXTINF:15 tvg-id="escapes" group-title="Ролики",For Bigger Escapes
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4
#EXTINF:60 tvg-id="fun" group-title="Ролики",For Bigger Fun
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4
#EXTINF:15 tvg-id="joy" group-title="Ролики",For Bigger Joyrides
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4
#EXTINF:15 tvg-id="melt" group-title="Ролики",For Bigger Meltdowns
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4
#EXTINF:596 tvg-id="subaru" group-title="Ролики",Subaru Outback
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4
`;

export function demoPlaylist(): Playlist {
  return {
    id: DEMO_PLAYLIST_ID,
    name: "Демо MyTV",
    source: "builtin",
    sourceKind: "file",
    addedAt: 0,
    channels: parseM3u(DEMO_M3U, DEMO_PLAYLIST_ID),
  };
}
