# Map of twitch-adblock.js

Never read the whole file. Pick a name below, then `node tools/code.js NAME` prints just that function (a long one: its
outline, then read `FROM-TO`). `node tools/code.js -s TEXT` finds text and names the function it is in. No line numbers
here on purpose: they go stale. Names marked * are over 300 lines.

The script runs twice: in the page (player, buttons) and, pasted in as text, in Twitch's video worker (playlists).

| Problem or topic | Start at |
|---|---|
| Settings and defaults, backup order (`BackupPlayerTypes`) | `declareOptions`; stored overrides: `-s twitchAdSolutions_` |
| Getting into the worker, requests it makes | `hookWindowWorker`*, `hookWorkerFetch`, `handleWorkerFetchRequest` |
| One playlist poll, start to end: detect ad, pick backup, end the break | `processM3U8`* |
| Is this an ad? | `hasAdTags`, `getDeclaredAdWindow`, `getLiveMarkerAdOver`, `getHeldAdSegmentUrls` |
| Removing ad pieces | `stripAdSegments`, `removeClientSideAdSlotMarkers` |
| Opening a backup stream | `parseBackupCandidate`, `getAccessToken`, `gqlRequest`, `getStreamUrlForResolution` (quality match) |
| Twitch never sends the quality list after a reload (`slowListTimer`) | `hookWorkerFetch`; test `tests/slow-list.js` |
| Ending a break early | `earlyReleasePlaylist`, `applyEarlyAdRelease` |
| Video repeats or stalls when switching (numbering) | `readSegmentNumbers`, `alignBackupNumbering`, `mainNumberCorrection`, `shiftSegmentNumbers` |
| Sound and picture apart | `repairPictureLengths`, `hookVideoInput`, `restartWhenApart`, `measureDrift` |
| Freezes and buffering | `monitorPlayerBuffering`*, `shownFrames`, `noteFrozenPicture`, `nudgeStuckDecoder`, `seekPastBufferGap` |
| Reload or pause/play of the player | `doTwitchPlayerTask`*, `getPlayerAndState`, `getPlayerVideoElement`, `startDriftCorrection` |
| Paused in the background | `scheduleBackgroundResume`, `isDocumentHidden`, `isPlayerBufferingPause` |
| Login headers, player type changes | `hookFetch` |
| Ads in replays, ads placed by the page | `shouldBlockVodAdRequest`, `csaiAdRequestUrl`, `countCsaiRequest` |
| Hiding ad overlays, our banner | `hideTwitchAdOverlays`, `updateAdblockBanner` |
| "!" problem report | `ReportEvents`, `noteForReport`, `watchForReport`, `buildReport`, `createReportButton` |
| Start-up | `onContentLoaded` |

Log texts only: every function named `describe…` or `log…`, and the `capture…` ones (off by default).
