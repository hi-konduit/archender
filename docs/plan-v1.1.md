# Plan: liquid glass, Hack Club AI and uploads

Status on 24 December 2026: steps 1, 2 and 4 are built. We chose look B (white with soft color) and no relay. Instead, `archender.mjs` runs on the user's own computer and calls Hack Club AI directly, so step 3 is dropped. Check mine (step 5) is built: cuts are counted in the browser, and AI ideas from about 12 stills are optional. The CDN upload is not built.

## Facts checked

- Hack Club AI gives each account $3 a day. It is for teens 18 and under. The day resets at 00:00 UTC.
- Its rules ban proxies that let people use the API without following the rules, and its docs say not to use keys in client-side code. We need to ask in the Hack Club Slack if our design is fine.
- Its server only accepts browser calls from its own sites (`cors` in `src/index.ts` of hackclub/ai). The CDN's upload address also failed our browser check. So a GitHub Pages site alone can't call either one.
- Hack Club CDN allows 10 MB per file and 50 MB in total for unverified accounts, and 100 MB per file and 50 GB in total for verified accounts. Anyone with the link can open a file, and links don't expire. Files can be deleted.
- True bending glass works in Chromium browsers. Other browsers get a blurred version.

## Build order

1. Look: use the Stitch layout, then add glass in code. Glass is only for floating controls. Answers stay on solid cards so they are easy to read.
2. Put the code on GitHub and the site online. This works without any key.
3. Relay: a small server that passes a request on with the user's own key. It never saves or logs a key, only talks to Hack Club AI and the CDN, only accepts calls from our site, and limits size and speed.
4. Ask with AI: the AI only gets our counted numbers. Every number in its answer is checked against the library. Without a key, the app works like version 1.
5. Check mine: people add their own video and compare its edit strip with breakouts.

## Upload options

- Frames only: the browser measures cuts and pauses itself and sends about 20 small pictures to the AI. The video stays on the person's computer.
- CDN: the whole video goes to the person's own CDN account so Gemini can watch it with sound. We warn that the link is public and delete the file after.
- Both: frames by default, CDN as a choice.

## Not tested yet

- Whether Hack Club AI accepts whole videos. Its docs show pictures only.
- The real price of checking one video.
