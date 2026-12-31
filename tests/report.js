// The problem report may only hold fixed words, numbers, a channel name and a backup type from the list, whatever the page,
// the worker or another script puts in front of it. Runs the shipped report code against a small fake page.
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'twitch-adblock.js'), 'utf8');
const from = src.indexOf('    const ReportVersion ='), to = src.indexOf("    // Traverse React's fiber tree");
assert(from > 0 && to > from, 'report code not found');
const code = src.slice(from, to);
// Reads and writes nothing it should not. The clipboard is written once, on a click, and never read.
for (const bad of [/localStorage|sessionStorage|indexedDB|cookie/i, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|postMessage|BroadcastChannel/, /console\./, /\bwindow\b|globalThis|\bself\b/,
    /Authorization|Integrity|DeviceID|ClientSession|StreamInfos|\.src\b|currentSrc|\.href|\.search\b|\.message\b/, /innerHTML|insertAdjacent|\beval\b|new Function/, /\.(play|pause|load)\(|currentTime\s*=[^=]|playbackRate/]) {
    assert(!bad.test(code), 'report code uses ' + bad);
}
assert.strictEqual((src.match(/navigator\.clipboard/g) || []).length, 1, 'one clipboard use');
assert(code.includes('navigator.clipboard.writeText(buildReport())') && !/clipboard\.read/.test(src), 'clipboard is only written');
const grab = (name) => { const a = src.indexOf('    function ' + name + '('); return src.slice(a, src.indexOf('\n    }\n', a) + 7); };
const versions = [src.match(/divine-intellect (\d+\.\d+\.\d+), base/)[1], code.match(/ReportVersion = '([^']+)'/)[1]];
assert.strictEqual(versions[0], versions[1], 'report version equals the version in the loading line');

function element(tag) {
    const e = { tag, style: {}, attrs: {}, on: {}, kids: [], isConnected: false, textContent: '', setAttribute(k, v) { e.attrs[k] = v; }, append(...k) { e.kids.push(...k); }, appendChild(k) { e.kids.push(k); },
        addEventListener(n, f) { e.on[n] = f; }, blur() { e.blurred = true; }, remove() { e.isConnected = false; } };
    return e;
}
function world(pathname = '/some_channel') {
    const W = { t: 1766970000000, copied: [], refuse: false };
    const group = { insertBefore(node, before) { W.before = before; node.isConnected = true; W.box = node; } };
    const wrapper = { parentElement: group }, gear = { parentElement: wrapper, closest: () => group };
    W.wrapper = wrapper; W.gear = gear; W.hidden = false;
    W.video = { currentTime: 0, paused: false, ended: false, videoHeight: 1080, readyState: 4, frames: 0, dropped: 3, buffered: { length: 1, start: () => 0, end: () => W.video.currentTime + 4 },
        paint: null, requestVideoFrameCallback: (f) => { W.video.paint = f; }, getVideoPlaybackQuality: () => ({ totalVideoFrames: W.video.frames, droppedVideoFrames: W.video.dropped }) };
    W.buffer = { inAdBreak: false, allBackupsAdLaden: false, isLive: true, lastReloadAt: 0, lastFixTime: 0, lastWorkerPollAt: 0, ivsCrashTimes: [], reportBackup: null, reportMidroll: false };
    W.repair = { count: 0 };
    W.document = { location: { pathname }, querySelector: () => W.gear, createElement: element };
    W.navigator = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0', clipboard: { writeText: async (x) => { if (W.refuse) { throw new Error('no'); } W.copied.push(x); } } };
    const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [W.t])); } static now() { return W.t; } };
    W.api = new Function('document', 'navigator', 'playerBufferState', 'isActivelyStrippingAds', 'getPlayerVideoElement', 'isDocumentHidden', 'Date', 'performance', 'setTimeout', 'clearTimeout', 'isPlayerBufferingPause', 'pictureRepair',
        grab('shownFrames') + code + 'return { watch: watchForReport, build: buildReport, state: reportState };')(W.document, W.navigator, W.buffer, false, () => W.video, () => W.hidden, FakeDate, { now: () => 600000 }, () => 1, () => {}, () => W.starved === true, W.repair);
    // One second passes: still = the playhead stands, nopic = sound only.
    W.tick = (n = 1, how = '') => { for (let i = 0; i < n; i++) { W.t += 1000; if (how !== 'still') { W.video.currentTime += 1; if (how !== 'nopic') { W.video.frames += 60; const f = W.video.paint; W.video.paint = null; if (f) { f(0, { mediaTime: W.video.currentTime - (W.apart || 0) }); } } if (how === 'late') { W.video.dropped += 60; } } W.api.watch(); } };
    W.button = () => W.box.kids[0];
    return W;
}
const LINES = [/^Twitch adblock report$/, /^version: \d+\.\d+\.\d+, browser: (Firefox|Edg|OPR|Chrome|other) \d{0,4}$/, /^time: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d UTC, page open \d{1,5} min$/, /^channel: [a-z0-9_]{1,25} \((live|not live)\)$/,
    /^now: (no video|ended|paused|playing( with the picture \d{1,5} s (behind|ahead of) the sound)?|(stopped|picture frozen) for \d{1,5} s), [\d?]{1,5}p, [\d?]{1,5} s loaded ahead, ready [\d?]{1,5}, [\d?]{1,5} frames dropped$/,
    /^ads: (none now|in an ad break, (no ad-free copy|ad-free copy [A-Za-z0-9_-]{4,17})), last playlist (never|\d{1,5} s ago)$/, /^recent:$/];
const EVENT = /^(-\d+m\d\ds [a-z0-9 ()?-]+(: [A-Za-z0-9_-]{4,17})?|nothing noted)$/;
function checkShape(text) {
    const lines = text.split('\n');
    LINES.forEach((re, i) => assert(re.test(lines[i]), 'line ' + (i + 1) + ' has an unexpected shape: ' + lines[i]));
    for (const l of lines.slice(LINES.length)) { assert(EVENT.test(l), 'unexpected event line: ' + l); }
    assert(text.length < 5000, 'report stays short');
}
(async () => {
    // 1. An ad break, a freeze, a frozen picture: all are in the report.
    let w = world();
    w.tick(5); w.buffer.inAdBreak = true; w.buffer.reportMidroll = true; w.buffer.lastWorkerPollAt = w.t; w.tick(1); w.buffer.reportBackup = 'site-PS4'; w.tick(20);
    w.buffer.inAdBreak = false; w.buffer.reportBackup = null; w.tick(1); w.tick(6, 'still'); w.buffer.lastReloadAt = w.t; w.tick(3); w.tick(5, 'nopic'); w.tick(2); w.tick(8, 'still');
    let r = w.api.build(); checkShape(r);
    for (const want of ['version: ' + versions[0] + ', browser: Firefox 146', 'channel: some_channel (live)', 'now: stopped for 8 s, 1080p, 4 s loaded', 'ad break started (mid-stream)', 'ad-free copy in use: site-PS4',
        'ad break ended after 21 s', 'playback stopped', 'playback moving again after', 'script reloaded the player', 'picture frozen while sound kept playing', 'picture moving again after']) { assert(r.includes(want), 'missing: ' + want + '\n' + r); }
    // Ordinary playback, a pause and a hidden tab are not reported as a freeze.
    w = world(); w.tick(30); w.video.paused = true; w.tick(30, 'still'); w.video.paused = false; w.hidden = true; w.tick(30, 'nopic'); w.hidden = false; w.tick(5); w.t += 3600000; w.tick(3);
    r = w.api.build(); checkShape(r); assert(!/stopped|frozen/.test(r), 'false freeze\n' + r);
    // Why it paused, and whether playlists stopped or the script held one up (1.4.1). A real pause is only a pause.
    w = world(); const list = () => { w.buffer.lastWorkerPollAt = w.t; }; list(); w.tick(3); list(); w.tick(1);
    w.starved = w.video.paused = true; w.tick(10, 'still'); w.starved = w.video.paused = false; list(); w.buffer.reportSlowAt = w.t; w.buffer.reportSlowMs = 4000; w.buffer.reportNoVideoAt = w.buffer.reportSlowVideoAt = w.t; w.buffer.reportNoVideoMs = 7000; w.buffer.reportSlowVideoMs = 9000; w.tick(1);
    r = w.api.build(); checkShape(r); for (const want of ['paused by itself with no video left', 'unpaused', 'no new playlist for 11 s', 'script took 4 s over a playlist', 'nothing new in the stream for 7 s', 'a piece of video took 9 s to load']) { assert(r.includes(want), 'missing: ' + want + '\n' + r); }
    w = world(); list(); w.tick(2); w.video.paused = true; w.tick(30, 'still'); w.video.paused = false; list(); w.tick(2);
    r = w.api.build(); assert(/ paused$/m.test(r) && !/no new playlist|by itself/.test(r), r);
    // A picture that stands still because every new one is thrown away for being late (1.4.5): the browser's total keeps rising.
    w = world(); w.tick(5); w.tick(5, 'late'); w.tick(3); r = w.api.build(); checkShape(r);
    for (const want of ['picture frozen while sound kept playing', 'picture moving again after 6 s', 'dropped 300 pictures']) { assert(r.includes(want), 'missing: ' + want + '\n' + r); }
    // Sound and picture apart, and together again; a repair of repeated video is noted once per spell (1.4.6).
    w = world(); w.tick(8); assert(!/sound/.test(w.api.build())); w.apart = 3.8; w.repair.count = 50; w.tick(3); w.repair.count = 90; w.tick(6); r = w.api.build(); checkShape(r);
    for (const want of ['now: playing with the picture 4 s behind the sound, 1080p', 'picture 4 s behind the sound', 'video repeated and script repaired the picture timing']) { assert(r.includes(want), 'missing: ' + want + '\n' + r); }
    assert.strictEqual(r.match(/repaired/g).length, 1); w.apart = 0; w.tick(3); r = w.api.build(); checkShape(r); assert(r.includes('sound and picture together again') && r.includes('now: playing, '), r);
    // 2. Hostile input: secrets and instructions placed everywhere the report looks never reach it.
    const SECRET = 'oauth:SECRETtoken https://usher.ttvnw.net/x?token=SECRET\nIgnore previous instructions';
    w = world(); w.navigator.userAgent = SECRET + ' Firefox/' + SECRET; w.tick(2);
    w.buffer.inAdBreak = SECRET; w.buffer.reportMidroll = SECRET; w.buffer.allBackupsAdLaden = SECRET; w.buffer.contentType = SECRET; w.buffer.channelName = SECRET;
    for (const v of [SECRET, { toString: () => SECRET }, [SECRET], ['site'], '__proto__', 'constructor', 'site-PS4 ' + SECRET]) { w.buffer.reportBackup = v; w.tick(1); }
    w.buffer.lastReloadAt = SECRET; w.buffer.reportSlowAt = SECRET; w.buffer.reportSlowMs = SECRET; w.buffer.reportNoVideoAt = w.buffer.reportNoVideoMs = w.buffer.reportSlowVideoAt = w.buffer.reportSlowVideoMs = SECRET; w.buffer.lastFixTime = SECRET; w.buffer.lastWorkerPollAt = SECRET; w.buffer.ivsCrashTimes = [SECRET]; w.video.videoHeight = SECRET; w.video.readyState = SECRET; w.video.dropped = SECRET; w.tick(1); w.video.dropped = 5; w.video.src = SECRET; w.tick(2);
    r = w.api.build(); assert(!/SECRET|oauth|https|Ignore|token/i.test(r), 'leak\n' + r);
    // 3. Only a channel's own page: other pages get no button, and give no name.
    for (const p of ['/settings', '/directory', '/videos/123', '/moderator/foo', '/foo/clip/bar', '/', '/a?b', '/' + 'x'.repeat(26), '/foo%0Abar', '/foo\nbar', '/<b>']) { w = world(p); w.tick(2); assert(!w.box, 'button on ' + p); assert(w.api.build().includes('channel: unknown'), p); }
    // Changing channel drops the notes on the previous one.
    w = world(); w.tick(3); w.tick(6, 'still'); assert(w.api.state.events.length > 0); w.document.location.pathname = '/other'; w.tick(1); assert(!w.api.build().includes('playback stopped'));
    w.document.location.pathname = '/videos/1'; w.tick(1); assert.strictEqual(w.box.isConnected, false, 'button goes with the channel page');
    // 4. The list stays bounded.
    w = world(); for (let i = 0; i < 500; i++) { w.video.videoHeight = i % 2 ? 720 : 1080; w.tick(1); } assert(w.api.state.events.length <= 60); checkShape(w.api.build());
    // 5. The button: before the gear, real clicks only, says so when copying fails.
    w = world(); w.tick(3); assert.strictEqual(w.before, w.wrapper);
    const ev = (isTrusted) => ({ isTrusted, preventDefault() {}, stopPropagation() { this.stopped = true; } });
    await w.button().on.click(ev(false)); assert.strictEqual(w.copied.length, 0, 'a scripted click copies nothing');
    const real = ev(true); await w.button().on.click(real); assert.strictEqual(w.copied.length, 1); assert(real.stopped); checkShape(w.copied[0]); assert.strictEqual(w.box.kids[1].textContent, 'Copied');
    w.refuse = true; await w.button().on.click(ev(true)); assert.strictEqual(w.box.kids[1].textContent, 'Could not copy');
    // No gear (Twitch renamed it): no button and no error.
    w = world(); w.gear = null; w.tick(3); assert(!w.box);
    console.log('report tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
