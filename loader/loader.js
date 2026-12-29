twitch-videoad.js text/javascript
(function() {
    // Signed-update loader. uBlock Origin loads this file from one fixed commit, so its content can never change.
    // It runs the newest release that carries a valid signature, else the copy built in below. The private key is
    // not on GitHub: control of the GitHub account alone cannot produce a release this file accepts.
    if ( /(^|\.)twitch\.tv$/.test(document.location.hostname) === false ) { return; }
    let nested = false;
    try { nested = window.frameElement !== null; } catch (e) { nested = true; }
    if (nested && !/^(player|embed)\.twitch\.tv$/.test(document.location.hostname) && !document.location.pathname.startsWith('/embed/')) { return; }
    const RELEASE_URL = 'https://raw.githubusercontent.com/ryryxd/divine-intellect/main/release.txt';
    const PUBLIC_KEY = 0x__MODULUS__n;
    const BUILT_IN = __NUMBER__;
    const STORE = 'divineIntellectRelease';
    const CHECKED = 'divineIntellectChecked';
    const CHECK_EVERY = 30 * 60 * 1000;
    const nativeFetch = window.fetch;
    function log(text) { console.log('[AD DEBUG] signed loader: ' + text); }
    function sha256(bytes) {
        const K = [], H = [];
        for (let n = 2; K.length < 64; n++) {
            let prime = true;
            for (let d = 2; d * d <= n; d++) { if (n % d === 0) { prime = false; break; } }
            if (!prime) { continue; }
            if (H.length < 8) { H.push((Math.sqrt(n) % 1) * 4294967296 | 0); }
            K.push((Math.cbrt(n) % 1) * 4294967296 | 0);
        }
        const size = ((bytes.length + 72) >> 6) << 6;
        const data = new Uint8Array(size);
        data.set(bytes);
        data[bytes.length] = 128;
        const view = new DataView(data.buffer);
        view.setUint32(size - 8, Math.floor(bytes.length / 536870912));
        view.setUint32(size - 4, (bytes.length * 8) >>> 0);
        const w = new Int32Array(64);
        for (let at = 0; at < size; at += 64) {
            for (let i = 0; i < 16; i++) { w[i] = view.getInt32(at + i * 4); }
            for (let i = 16; i < 64; i++) {
                const x = w[i - 15], y = w[i - 2];
                w[i] = w[i - 16] + w[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0;
            }
            let [a, b, c, d, e, f, g, h] = H;
            for (let i = 0; i < 64; i++) {
                const t = h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + w[i] | 0;
                const u = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
                h = g; g = f; f = e; e = d + t | 0; d = c; c = b; b = a; a = t + u | 0;
            }
            [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = H[i] + v | 0; });
        }
        return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
    }
    // Release: "divine-intellect <number> <signature hex>", a line break, then the script. The signature
    // (RSA-3072, PKCS#1 v1.5, SHA-256, exponent 65537) covers the number and the script.
    function verify(text) {
        const head = /^divine-intellect ([1-9][0-9]{0,8}) ([0-9a-f]{768})\n/.exec(text || '');
        if (!head) { return null; }
        const code = text.slice(head[0].length);
        const signature = BigInt('0x' + head[2]);
        if (signature >= PUBLIC_KEY) { return null; }
        let m = signature;
        for (let i = 0; i < 16; i++) { m = m * m % PUBLIC_KEY; }
        m = m * signature % PUBLIC_KEY;
        const hash = sha256(new TextEncoder().encode('divine-intellect ' + head[1] + '\n' + code));
        const want = '0001' + 'ff'.repeat(330) + '003031300d060960864801650304020105000420' + hash;
        return m.toString(16).padStart(768, '0') === want ? { number: Number(head[1]), code } : null;
    }
    function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
    let current = null;
    const stored = read(STORE);
    try { current = verify(stored); } catch (e) { log('check failed: ' + e.message); }
    if (stored && !current) { log('REFUSED the stored release: bad signature'); }
    if (current && current.number <= BUILT_IN) { current = null; }
    const running = current ? current.number : BUILT_IN;
    async function update() {
        const last = Number(read(CHECKED)) || 0;
        if (Date.now() - last < CHECK_EVERY && last <= Date.now()) { return; }
        const response = await nativeFetch.call(window, RELEASE_URL, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!response.ok) { log('update check got HTTP ' + response.status); return; }
        const text = await response.text();
        const release = verify(text);
        if (!release) { log('REFUSED a downloaded release: bad signature'); }
        else if (release.number > running) {
            localStorage.setItem(STORE, text);
            log('release ' + release.number + ' saved, runs from the next page load');
        }
        localStorage.setItem(CHECKED, String(Date.now()));
    }
    setTimeout(() => { update().catch((e) => log('update check failed: ' + e.message)); }, 8000);
    log('running release ' + running + (current ? '' : ' (built in)'));
    if (current) { (0, eval)(current.code); return; }
    // Built-in release from here on.
__BUILT_IN__
})();
