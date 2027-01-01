// Runs the shipped worker fetch hook against a Twitch that does not send the quality list (1.4.8).
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'twitch-adblock.js'), 'utf8');
const grab = (name) => { const a = src.search(new RegExp('    (async )?function ' + name + '\\(')); return src.slice(a, src.indexOf('\n    }\n', a) + 7); };
const names = ['hookWorkerFetch', 'fetchWithTimeout', 'getServerTimeFromM3u8', 'replaceServerTimeInM3u8', 'createStreamInfo', 'parseAttributes', 'videoCodecFamily'];
const MASTER = (t) => '#EXTM3U\n#EXT-X-TWITCH-INFO:SERVER-TIME="' + t + '"\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1920x1080,CODECS="avc1.64,mp4a",FRAME-RATE=60\nhttps://x.ttvnw.net/' + t + '.m3u8\n';
const URL1 = 'https://usher.ttvnw.net/api/channel/hls/chan.m3u8?token=1';
async function run({ change, answer, probe = 200, wait = 2600, abort }) {
    let mode = 'ok', serial = 1000;
    const fetch = (u) => {
        if (!String(u).includes('usher')) { return Promise.resolve(new Response('#EXTM3U', { status: probe })); }
        if (mode === 'ok') { return Promise.resolve(new Response(MASTER(serial++))); }
        return answer ? answer() : new Promise(() => {});
    };
    const self = { fetch };
    const env = new Function('self', 'fetch', 'console', 'window', 'PerformanceObserver', 'postMessage',
        'let StreamInfos = {}, StreamInfosByUrl = {}, V2API = false, HasTriggeredPlayerReload = false, ForceAccessTokenPlayerType = "", AlwaysReloadPlayerOnAd = false, SkipPlayerReloadOnHevc = false, AdSegmentCache = new Map(), CapturePlaylists = false;'
        + names.map(grab).join('') + 'hookWorkerFetch(); return { infos: StreamInfos, f: (...a) => (self.fetch === fetch0 ? fetch : self.fetch)(...a), reload: (v) => { HasTriggeredPlayerReload = v; } };'.replace('self.fetch === fetch0 ? fetch : self.fetch', 'fetch'));
    const e = env(self, fetch, { log() {} }, self, undefined, () => {});
    const first = await (await e.f(URL1)).text();
    assert.ok(first.includes('/1000.m3u8'));
    change(e, e.infos.chan);
    mode = 'slow';
    const ctl = new AbortController();
    if (abort) { setTimeout(() => ctl.abort(), 500); }
    const t0 = Date.now();
    const got = await Promise.race([e.f(URL1, { signal: ctl.signal }).then(async (r) => ({ text: await r.text(), status: r.status }), (err) => ({ err })), new Promise((r) => setTimeout(r, wait, null))]);
    return got && { ...got, ms: Date.now() - t0 };
}
const later = (ms, r) => () => new Promise((ok) => setTimeout(() => ok(r()), ms));
(async () => {
    const reload = (e) => e.reload(true), ad = (e, i) => { i.IsShowingAd = true; }, stamp = (ms) => (e, i) => { i.LastPlayerReload = Date.now() - ms; };
    const [r, a, s, old, dead, gone, quick, bad, late] = await Promise.all([
        run({ change: reload }), run({ change: ad }), run({ change: stamp(10000) }), run({ change: stamp(40000) }),
        run({ change: reload, probe: 404 }), run({ change: reload, abort: true }),
        run({ change: reload, answer: later(300, () => new Response(MASTER(2000))) }),
        run({ change: reload, answer: later(300, () => new Response('no', { status: 503 })) }),
        run({ change: () => {}, answer: later(2300, () => new Response(MASTER(3000))) }),
    ]);
    for (const x of [r, a, s]) {
        assert.ok(x && x.text.includes('/1000.m3u8'), 'the known list is used');
        assert.ok(x.ms >= 1900 && x.ms < 2500);
        assert.ok(Math.abs(+x.text.match(/SERVER-TIME="([\d.]+)"/)[1] - 1002) < 1, "Twitch's clock, not the computer's");
    }
    assert.strictEqual(old, null, 'no recent reload: wait as before');
    assert.strictEqual(dead, null, 'known list no longer answers: wait as before');
    assert.strictEqual(gone, null, 'request given up by the player');
    assert.ok(quick.ms < 1000 && quick.text.includes('SERVER-TIME="2000"'));
    assert.strictEqual(bad.status, 503);
    assert.ok(late.ms >= 2200 && late.text.includes('SERVER-TIME="3000"'));
    console.log('slow-list: all passed');
    process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
