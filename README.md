# divine-intellect

An independently maintained Twitch ad-blocking script for uBlock Origin on Firefox.

## Install

1. uBlock Origin dashboard, My filters: `twitch.tv##+js(twitch-videoad)`
2. Settings, "I am an advanced user", cog icon: set `userResourcesLocation` to
   `https://raw.githubusercontent.com/ryryxd/divine-intellect/main/twitch-adblock.js`

3. Filter lists, Import: `https://raw.githubusercontent.com/ryryxd/divine-intellect/main/auto-update.txt`, then Apply changes

uBlock Origin downloads the script again whenever a filter list updates. The list in step 3 blocks nothing; it expires
every 4 hours, so new versions arrive within hours while Firefox is open. To update at once, click the clock icon next to it.

## Maintenance

`node tests/safety.js` must pass before anything reaches `main`. It checks that uBlock can load the
whole script and that no new host, network call or code-execution call has appeared.

## Origin

Started from the MIT-licensed vaft script in
[ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) 68.5.144 (commit `1d1fb24`), reviewed
2026-12-28. It does not follow that project's releases. See `LICENSE`.
