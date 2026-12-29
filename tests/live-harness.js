// Measures one version of the script on a real Twitch channel. Not shipped and not run by CI. On https://www.twitch.tv/robots.txt:
//   (0, eval)(await (await fetch('https://raw.githubusercontent.com/ryryxd/divine-intellect/<commit>/tests/live-harness.js')).text());
//   await live('<channel>', '<commit of the version to test>', { lag: 0, playerType: '' });
// Then poll liveResult(). lag drops that many of the newest segments from every backup playlist. A hidden page is paused by
// the browser: keep calling it, and throw away runs where hidden > 0.
window.live = async (channel, ref, opt = {}) => {
    const NL = String.fromCharCode(10), t0 = performance.now(), now = () => +((performance.now() - t0) / 1000).toFixed(1);
    const R = window.__live = { channel, ref, log: [], polls: [], samples: [], events: [] };
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => 'visible' });
    Document.prototype.hasFocus = () => true;
    for (const e of ['visibilitychange', 'pagehide', 'freeze']) { window.addEventListener(e, (x) => x.stopImmediatePropagation(), true); }
    const html = await (await fetch('/' + channel)).text();
    const script = await (await fetch('https://raw.githubusercontent.com/ryryxd/divine-intellect/' + ref + '/twitch-adblock.js')).text();
    const id = 'live' + Math.random().toString(36).slice(2);
    const inWorker = (id, lag) => {
        const bc = new BroadcastChannel(id), w = Math.random().toString(36).slice(2, 5), NL = String.fromCharCode(10), cl = console.log;
        console.log = function (...a) { try { bc.postMessage({ w, l: a.join(' ') }); } catch {} return cl.apply(this, a); };
        const digest = (t) => { let q = null, n = 0, ads = 0, first = null, last = null; const live = [];
            for (const x of t.split(NL)) {
                if (x.startsWith('#EXT-X-MEDIA-SEQUENCE:')) { q = +x.slice(22); }
                else if (x.startsWith('#EXT-X-TWITCH-LIVE-SEQUENCE:')) { live.push(n + ':' + x.slice(28).trim()); }
                else if (x.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) { last = Date.parse(x.slice(25).trim()); if (first === null) { first = last; } }
                else if (x.startsWith('#EXTINF:')) { n++; if (!x.includes(',live')) { ads++; } }
            } return { q, n, ads, first, last, live: live.join() }; };
        const late = (f) => !lag ? f : async (...a) => { const r = await f(...a); if (r.status !== 200 || String(a[0]).includes('usher')) { return r; }
            const t = await r.text(), L = t.split(NL).filter((x) => !x.startsWith('#EXT-X-TWITCH-PREFETCH')), at = [];
            L.forEach((x, i) => { if (x.startsWith('#EXT-X-PROGRAM-DATE-TIME')) { at.push(i); } });
            return new Response(at.length < lag + 2 ? t : L.slice(0, at[at.length - lag]).join(NL) + NL); };
        const real = processM3U8;
        processM3U8 = async function (u, t, f) { const s = Date.now(), r = await real(u, t, late(f)); try { const i = StreamInfosByUrl[u];
            bc.postMessage({ w, ms: Date.now() - s, raw: digest(t), out: digest(r), b: i && i.ActiveBackupPlayerType, ad: !!(i && i.IsShowingAd), res: i && i.Urls[u] && i.Urls[u].Resolution }); } catch {} return r; };
    };
    const hook = '                    hookWorkerFetch();' + NL;
    const code = script.slice(script.indexOf(NL) + 1).replace(hook, () => '(' + inWorker.toString().replace(/[\\`$]/g, '\\$&') + ')(\'' + id + '\',' + (opt.lag || 0) + ');' + NL + hook);
    if (opt.playerType) { localStorage.setItem('twitchAdSolutions_playerType', opt.playerType); } else { localStorage.removeItem('twitchAdSolutions_playerType'); }
    history.replaceState(null, '', '/' + channel);
    window.__liveBc = new BroadcastChannel(id);
    window.__liveBc.onmessage = (e) => { const d = e.data; if (d.l) { R.log.push(now() + ' ' + d.w + ' ' + d.l); } else { d.t = now(); R.polls.push(d); } };
    (0, eval)(code);
    document.open(); document.write(html); document.close();
    const cl = console.log; console.log = function (...a) { try { R.log.push(now() + ' main ' + a.join(' ')); } catch {} return cl.apply(this, a); };
    setInterval(() => { const v = document.querySelector('video'); if (!v) { return; } v.muted = true;
        if (!v.__h) { v.__h = 1; for (const n of ['pause', 'play', 'emptied', 'error', 'waiting', 'seeking', 'ended']) { v.addEventListener(n, () => R.events.push(now() + ' ' + n + ' at ' + v.currentTime.toFixed(1))); } }
        let ahead = 0; for (let i = 0; i < v.buffered.length; i++) { if (v.currentTime >= v.buffered.start(i) - 0.1 && v.currentTime <= v.buffered.end(i)) { ahead = v.buffered.end(i) - v.currentTime; } }
        R.samples.push({ t: now(), c: v.currentTime, p: v.paused, h: v.videoHeight, a: +ahead.toFixed(1) }); }, 1000);
};
// Totals from 'from' seconds on, and one line per ad break: from 5s before its first ad poll to 20s after its last.
window.liveResult = (from = 0) => {
    const R = window.__live, S = R.samples, start = (S.find((x) => x.c > 0.2) || {}).t;
    const part = (a, b) => { const r = { secs: 0, stall: 0, worst: 0, skipped: 0, low: 0, minAhead: 99 }; let run = 0;
        for (let i = 1; i < S.length; i++) { const x = S[i - 1], y = S[i]; if (y.t < a || y.t > b || !(x.t >= start)) { continue; } const dt = y.t - x.t, adv = y.c - x.c; r.secs += dt;
            if (adv < dt * 0.5) { r.stall += dt - Math.max(0, adv); run += dt; r.worst = Math.max(r.worst, run); } else { run = 0; } if (adv > dt + 1.5) { r.skipped += adv - dt; } if (y.h && y.h < 700) { r.low += dt; } r.minAhead = Math.min(r.minAhead, y.a); }
        for (const k in r) { r[k] = +r[k].toFixed(1); } return r; };
    const breaks = []; for (const p of R.polls) { if (!p.ad) { continue; } const l = breaks[breaks.length - 1]; if (l && p.t - l.to < 25) { l.to = p.t; } else { breaks.push({ from: p.t, to: p.t }); } }
    return { ch: R.channel, ref: R.ref, now: S.length ? S[S.length - 1].t : 0, start, hidden: R.log.filter((l) => /page hidden|Hidden-tab|Twitch paused a hidden/.test(l)).length, total: part(from, 1e9),
        breaks: breaks.map((b) => { const P = R.polls.filter((p) => p.t >= b.from && p.t <= b.to); return { ...b, ...part(b.from - 5, b.to + 20), noPicture: P.filter((p) => p.out.n - p.out.ads <= 0).length, polls: P.length, served: [...new Set(P.map((p) => p.b))].join() }; }) };
};
