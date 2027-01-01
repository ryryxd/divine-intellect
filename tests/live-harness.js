// Measures one version of the script on a real Twitch channel. Not shipped and not run by CI. On https://www.twitch.tv/robots.txt:
//   (0, eval)(await (await fetch('https://raw.githubusercontent.com/ryryxd/divine-intellect/<commit>/tests/live-harness.js')).text());
//   await live('<channel>', '<commit of the version to test>', { lag: 0, playerType: '', mid: [25, 30], dirty: [60, 60] });
// mid labels 30s of the live main stream as an ad 25s after it starts: a repeatable break mid-stream. dirty gives the first
// backup sessions opened in that break ads of so many seconds; dirty: 6 gives every one the break 6s after it is opened, as
// Twitch does mid-stream. drift moves main's segment numbers ahead by that many, as earlier breaks on the page do.
// slip lets the mid break use that many more ad segments than the live video it covers, as real ones do.
// cut: [startSec, lenSec] holds back the video pieces for that long (needs av), and with a third value the playlists too.
// pre: secs makes the page open on an ad of that length, shaped like a real opening ad (one segment more than the live video, or slip).
// gone: [startSec, lenSec] is a streamer who drops out: no new video for that long, then live again that much later than before.
// av: true records in __live.av what is handed to the player: [time, A or V, start, length, offset, worker],
// and in __live.src what Twitch sent: [when, name, first and last sound time, sound frames, first and last picture time, pictures]. off: true serves Twitch's own playlists.
// Then poll liveResult(). lag drops that many of the newest segments from every backup playlist. A hidden page is paused by
// the browser: keep calling it, and throw away runs where hidden > 0.
window.live = async (channel, ref, opt = {}) => {
    const NL = String.fromCharCode(10), t0 = performance.now(), now = () => +((performance.now() - t0) / 1000).toFixed(1);
    const R = window.__live = { channel, ref, log: [], polls: [], samples: [], events: [], av: [], src: [] };
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => 'visible' });
    Document.prototype.hasFocus = () => true;
    for (const e of ['visibilitychange', 'pagehide', 'freeze']) { window.addEventListener(e, (x) => x.stopImmediatePropagation(), true); }
    const html = await (await fetch('/' + channel)).text();
    const script = await (await fetch('https://raw.githubusercontent.com/ryryxd/divine-intellect/' + ref + '/twitch-adblock.js')).text();
    const id = 'live' + Math.random().toString(36).slice(2);
    const inWorker = (id, lag, mid, dirty, drift, av, off, slip, cut, gone, pre) => {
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
        // Labels the segments dated from a0 to a1 as an ad, the way Twitch lists a break.
        const label = (t, a0, a1) => { const L = t.split(NL), head = [], segs = []; let live = NaN, cur = [];
            for (const x of L) { if (x.startsWith('#EXT-X-TWITCH-LIVE-SEQUENCE:')) { if (!Number.isFinite(live)) { live = +x.slice(28); } continue; }
                if (!segs.length && !cur.length && !x.startsWith('#EXT-X-PROGRAM-DATE-TIME') && !x.startsWith('#EXT-X-DISCONTINUITY') && !x.startsWith('#EXTINF')) { head.push(x); continue; }
                cur.push(x); if (x && !x.startsWith('#')) { segs.push(cur); cur = []; } }
            if (cur.some((x) => x.startsWith('#EXT-X-TWITCH-PREFETCH'))) { cur = cur.filter((x) => x); }
            let ads = 0, was = null; const out = [];
            segs.forEach((g, i) => { const d = Date.parse((g.find((x) => x.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) || '').slice(25)), ad = d >= a0 && d < a1; if (ad) { ads++; }
                if (was && !ad) { for (let k = 0; k < slip; k++) { out.push('#EXT-X-PROGRAM-DATE-TIME:' + new Date(a1 - 100).toISOString(), '#EXTINF:0.100,Amazon|1', 'https://ad.invalid/' + a0 + '-' + k + '.ts'); } }
                if (was !== null && ad !== was) { out.push('#EXT-X-DISCONTINUITY'); } if (!ad && was !== false && Number.isFinite(live)) { out.push('#EXT-X-TWITCH-LIVE-SEQUENCE:' + (live + i)); }
                out.push(...(ad ? g.map((x) => x.startsWith('#EXTINF:') ? x.slice(0, x.indexOf(',')) + ',Amazon|1' : x.startsWith('#') ? x : x + (x.includes('?') ? '&' : '?') + 'ad=1') : g)); was = ad; });
            if (!ads) { return slip && a0 && segs.length && Date.parse(((segs[0].find((x) => x.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) || '').slice(25))) >= a1 ? t.replace(/(#EXT-X-MEDIA-SEQUENCE:)(\d+)/, (x, a, n) => a + (+n + slip)) : t; }
            const dr = '#EXT-X-DATERANGE:ID="stitched-ad-' + a0 + '",CLASS="twitch-stitched-ad",START-DATE="' + new Date(a0).toISOString() + '",DURATION=' + ((a1 - a0) / 1000).toFixed(3) + ',X-TV-TWITCH-AD-ROLL-TYPE="MIDROLL"';
            return [...head.filter((x) => x), dr, ...(was ? [] : ['#EXT-X-DATERANGE:ID="source-' + a1 + '",CLASS="twitch-stream-source",START-DATE="' + new Date(a1).toISOString() + '",X-TV-TWITCH-STREAM-SOURCE="live"']), ...out, ...(was ? [] : cur)].join(NL) + NL; };
        const edgeOf = (t) => { const m = t.match(/#EXT-X-PROGRAM-DATE-TIME:(\S+)/g); return m ? Date.parse(m[m.length - 1].slice(25)) : 0; };
        const T1 = Date.now(), sessions = new Map(); let a0 = 0, a1 = 0;
        // pre: main as Twitch lists it with an opening ad: numbered from 0, only ads at first, and the whole ad kept in the list.
        const mine = new Map(); let p0 = 0;
        const preMain = (t) => { if (!pre) { return t; } const L = t.split(NL); let cur = [], live = NaN, n = 0;
            for (const x of L) { if (x.startsWith('#EXT-X-TWITCH-LIVE-SEQUENCE:')) { live = +x.slice(28); continue; } if (x.startsWith('#EXT-X-PROGRAM-DATE-TIME')) { cur = [x]; continue; } if (!cur.length) { continue; } cur.push(x);
                if (x && !x.startsWith('#')) { mine.set(Date.parse(cur[0].slice(25)), { g: cur, live: live + n++ }); cur = []; } }
            const all = [...mine].sort((a, b) => a[0] - b[0]); if (!p0) { p0 = all[all.length - 1][0]; } const p1 = p0 + pre * 1000, list = all.filter((x) => x[0] >= p0), ads = list.filter((x) => x[0] < p1), rest = list.filter((x) => x[0] >= p1);
            const extra = rest.length ? Array.from({ length: slip || 1 }, (_, k) => ['#EXT-X-PROGRAM-DATE-TIME:' + new Date(p1 - 100).toISOString(), '#EXTINF:0.100,Amazon|1', 'https://ad.invalid/p' + k + '.ts']).flat() : [];
            return [...L.slice(0, L.findIndex((x) => x.startsWith('#EXT-X-PROGRAM-DATE-TIME'))).filter((x) => x && !x.startsWith('#EXT-X-TWITCH-LIVE-SEQUENCE')).map((x) => x.startsWith('#EXT-X-MEDIA-SEQUENCE:') ? '#EXT-X-MEDIA-SEQUENCE:0' : x),
                '#EXT-X-DATERANGE:ID="stitched-ad-' + p0 + '",CLASS="twitch-stitched-ad",START-DATE="' + new Date(p0).toISOString() + '",DURATION=' + pre.toFixed(3) + ',X-TV-TWITCH-AD-ROLL-TYPE="PREROLL"',
                ...(rest.length ? ['#EXT-X-DATERANGE:ID="source-' + p1 + '",CLASS="twitch-stream-source",START-DATE="' + new Date(p1).toISOString() + '",X-TV-TWITCH-STREAM-SOURCE="live"'] : []), '#EXT-X-DISCONTINUITY',
                ...ads.flatMap((x) => x[1].g.map((l) => l.startsWith('#EXTINF:') ? l.slice(0, l.indexOf(',')) + ',Amazon|1' : l.startsWith('#') ? l : l + (l.includes('?') ? '&' : '?') + 'ad=1')), ...extra,
                ...(rest.length ? ['#EXT-X-DISCONTINUITY', '#EXT-X-TWITCH-LIVE-SEQUENCE:' + rest[0][1].live, ...rest.flatMap((x) => x[1].g)] : [])].join(NL) + NL; };
        const midMain = (t) => { if (!mid) { return t; } if (!a0 && Date.now() - T1 > mid[0] * 1000 && !t.includes('stitched')) { a0 = edgeOf(t); a1 = a0 + mid[1] * 1000; } return a0 ? label(t, a0, a1) : t; };
        const dirtied = (f) => !dirty ? f : async (...a) => { const r = await f(...a), u = String(a[0]); if (r.status !== 200 || u.includes('usher') || !a0) { return r; }
            const t = await r.text(); if (!t.includes('#EXTINF')) { return new Response(t); }
            if (!sessions.has(u)) { const secs = dirty[sessions.size] || 0, from = edgeOf(t) + (dirty > 0 ? dirty * 1000 : -4000); sessions.set(u, [from, from + (dirty > 0 ? 60 : secs) * 1000]); }
            const [b0, b1] = sessions.get(u); return new Response(b1 > b0 ? label(t, b0, b1) : t); };
        // av: the start, length and offset of every piece of sound and picture handed to the player (fragmented MP4).
        if (av && self.SourceBuffer) { const tracks = new WeakMap(), append = SourceBuffer.prototype.appendBuffer;
            const each = (d, a, b, f) => { while (a + 8 <= b) { let z = d.getUint32(a), h = 8; const k = String.fromCharCode(...[4, 5, 6, 7].map((i) => d.getUint8(a + i))); if (z === 1) { z = Number(d.getBigUint64(a + 8)); h = 16; } if (z < 8) { break; } f(k, a + h, Math.min(b, a + z)); a += z; } };
            SourceBuffer.prototype.appendBuffer = function (buf) { try { const d = ArrayBuffer.isView(buf) ? new DataView(buf.buffer, buf.byteOffset, buf.byteLength) : new DataView(buf), T = tracks.get(this) || {}, at = this.timestampOffset; tracks.set(this, T);
                const track = (a, b) => { let id = 0, scale = 1, type = ''; const walk = (k, a, b) => { if (k === 'tkhd') { id = d.getUint32(a + (d.getUint8(a) ? 20 : 12)); } else if (k === 'mdhd') { scale = d.getUint32(a + (d.getUint8(a) ? 20 : 12)); } else if (k === 'hdlr') { type = d.getUint8(a + 8) === 118 ? 'V' : 'A'; } else if (k === 'mdia') { each(d, a, b, walk); } }; each(d, a, b, walk); T[id] = { scale, type }; };
                const traf = (a, b) => { let id = 0, base = 0, start = 0, len = 0; each(d, a, b, (k, a) => { const fl = d.getUint32(a) & 0xffffff;
                    if (k === 'tfhd') { id = d.getUint32(a + 4); let p = a + 8 + (fl & 1 ? 8 : 0) + (fl & 2 ? 4 : 0); base = fl & 8 ? d.getUint32(p) : (T['d' + id] || 0); }
                    else if (k === 'tfdt') { start = d.getUint8(a) ? Number(d.getBigUint64(a + 4)) : d.getUint32(a + 4); }
                    else if (k === 'trun') { const n = d.getUint32(a + 4); let p = a + 8 + (fl & 1 ? 4 : 0) + (fl & 4 ? 4 : 0); const step = [0x100, 0x200, 0x400, 0x800].filter((x) => fl & x).length * 4; for (let i = 0; i < n; i++, p += step) { len += fl & 0x100 ? d.getUint32(p) : base; } } });
                    const t = T[id] || { scale: 1, type: '?' }; bc.postMessage({ av: [t.type, +(start / t.scale).toFixed(3), +(len / t.scale).toFixed(3), +at.toFixed(3), w] }); };
                each(d, 0, d.byteLength, (k, a, b) => { if (k === 'moov') { each(d, a, b, (k, a, b) => { if (k === 'trak') { track(a, b); } else if (k === 'mvex') { each(d, a, b, (k, a) => { if (k === 'trex') { T['d' + d.getUint32(a + 4)] = d.getUint32(a + 12); } }); } }); } else if (k === 'moof') { each(d, a, b, (k, a, b) => { if (k === 'traf') { traf(a, b); } }); } });
            } catch (e) { bc.postMessage({ av: ['error', String(e)] }); } return append.apply(this, arguments); }; }
        // The same pieces as Twitch sent them (MPEG-TS): first and last sound and picture times, and how many frames each.
        if (av) { const parse = (u8) => { const d = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), es = { A: [], V: [] }, out = { A: [], V: [], n: 0 };
                const ts = (p) => (u8[p] >> 1 & 7) * 1073741824 + (d.getUint16(p + 1) >> 1) * 32768 + (d.getUint16(p + 3) >> 1);
                for (let p = 0; p + 188 <= u8.length; p += 188) { if (u8[p] !== 0x47) { return null; } const start = u8[p + 1] & 0x40, afc = u8[p + 3] >> 4 & 3; let q = p + 4; if (afc & 2) { q += 1 + u8[q]; } if (!(afc & 1) || q >= p + 188) { continue; }
                    const pid = (u8[p + 1] & 31) << 8 | u8[p + 2];
                    if (start && u8[q] === 0 && u8[q + 1] === 0 && u8[q + 2] === 1) { const id = u8[q + 3], T = id >= 0xe0 && id < 0xf0 ? 'V' : id >= 0xc0 && id < 0xe0 ? 'A' : ''; if (T) { es[T].pid = pid; const f = u8[q + 7] >> 6; out[T].push((f === 3 ? ts(q + 14) : ts(q + 9)) / 90000); q += 9 + u8[q + 8]; } }
                    if (pid === es.A.pid) { es.A.push(u8.subarray(q, p + 188)); } }
                const all = new Uint8Array(es.A.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of es.A) { all.set(x, o); o += x.length; }
                for (let i = 0; i + 7 < all.length;) { if (all[i] !== 0xff || (all[i + 1] & 0xf0) !== 0xf0) { i++; continue; } const l = (all[i + 3] & 3) << 11 | all[i + 4] << 3 | all[i + 5] >> 5; if (l < 7) { break; } out.n++; i += l; }
                return out; };
            const tag = (u) => { try { const x = new URL(u); return x.host.split('.').slice(0, 2).join('.') + ' ' + (x.pathname.match(/\.\w+$/) || [''])[0] + ' ' + x.pathname.slice(1, 9) + (x.search ? ' ?' + [...x.searchParams.keys()].join() : ''); } catch { return '?'; } };
            self.tasAfterHook = () => { const f = self.fetch, F0 = Date.now(); self.fetch = async function (u) {
                const lost = cut && !/gql|\.wasm|\.js|usher/.test(String(u && u.url || u)) && (cut[2] || !/\.m3u8/.test(String(u && u.url || u))), left = () => F0 + (cut[0] + cut[1]) * 1000 - Date.now();
                if (lost && Date.now() > F0 + cut[0] * 1000 && left() > 0) { await new Promise((x) => setTimeout(x, left())); }
                const r = await f.apply(this, arguments); try { const url = String(u && u.url || u); if (r.ok && !/\.m3u8|gql|\.wasm|\.js/.test(url)) { const at = Date.now(); r.clone().arrayBuffer().then((b) => { const o = parse(new Uint8Array(b)); bc.postMessage({ src: o ? [at, w + ' ' + tag(url), o.A[0], o.A[o.A.length - 1], o.n, o.V[0], o.V[o.V.length - 1], o.V.length] : [at, w + ' ' + tag(url), 'not TS', b.byteLength] }); }).catch(() => {}); } } catch {} return r; }; }; }
        const real = off ? async (u, t) => t : processM3U8;
        const past = []; processM3U8 = async function (u, t, f) { if (gone) { const at = Date.now(); past.push([at, t]); if (at - T1 > gone[0] * 1000) { t = past.filter((x) => x[0] <= Math.max(T1 + gone[0] * 1000, at - gone[1] * 1000)).pop()[1]; } } if (drift) { t = t.replace(/(#EXT-X-MEDIA-SEQUENCE:)(\d+)/, (x, a, n) => a + (+n + drift)); } t = preMain(midMain(t)); const s = Date.now(), r = await real(u, t, dirtied(late(f))); try { const i = StreamInfosByUrl[u];
            bc.postMessage({ w, ms: Date.now() - s, raw: digest(t), out: digest(r), b: i && i.ActiveBackupPlayerType, ad: !!(i && i.IsShowingAd), res: i && i.Urls[u] && i.Urls[u].Resolution }); } catch {} return r; };
    };
    const hook = '                    hookWorkerFetch();' + NL;
    const code = script.slice(script.indexOf(NL) + 1).replace(hook, () => '(' + inWorker.toString().replace(/[\\`$]/g, '\\$&') + ')(\'' + id + '\',' + [opt.lag || 0, opt.mid || null, opt.dirty || null, opt.drift || 0, !!opt.av, !!opt.off, opt.slip || 0, opt.cut || null, opt.gone || null, opt.pre || 0].map((x) => JSON.stringify(x)).join() + ');' + NL + hook + 'self.tasAfterHook && self.tasAfterHook();' + NL);
    if (opt.playerType) { localStorage.setItem('twitchAdSolutions_playerType', opt.playerType); } else { localStorage.removeItem('twitchAdSolutions_playerType'); }
    history.replaceState(null, '', '/' + channel);
    window.__liveBc = new BroadcastChannel(id);
    window.__liveBc.onmessage = (e) => { const d = e.data; if (d.av) { R.av.push([now(), ...d.av]); } else if (d.src) { R.src.push(d.src); } else if (d.l) { R.log.push(now() + ' ' + d.w + ' ' + d.l); } else { d.t = now(); R.polls.push(d); } };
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
