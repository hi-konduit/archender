<img src="assets/icon.svg" width="64" height="64" alt="">

# ArchEnder

Ask how popular YouTube Shorts are made. Get a short answer, with the videos behind it.

- **Ask a question**, like "What spacing do story videos have?"
- **See the edit.** Each video has a strip that shows every moment when something new appears, plus its captions, sound, first line and ending.
- **Check your own video.** Choose a video file and see its cuts next to real Shorts. The video stays on your computer.
- **Put two videos side by side.** Your video and a real Short, or two files of yours.
- **Know what is real.** Every claim is marked "Proven" (counted from the videos) or "Guess" (what the numbers may mean).

## Try it

Open **https://hi-konduit.github.io/archender/**. There is nothing to install. It answers from the counted videos, without AI.

You can also download this folder and open `site/index.html`.

## Use your own Hack Club AI key

With a key you can ask in your own words. [Hack Club AI](https://ai.hackclub.com) is free for teens 18 and under: $3 a day. One question costs about 3 cents.

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Run `npx --allow-git=root github:hi-konduit/archender`. ArchEnder opens in your browser. (If you downloaded this folder, `node archender.mjs` does the same.)
3. Choose **Connect AI** and paste your key.

Hack Club AI does not accept calls from other websites. That is why this part runs on your computer. Your key goes straight from there to Hack Club. It stays in memory until you close ArchEnder, and it is never saved. You can also set `HACKCLUB_AI_KEY` before you start.

The AI picks which counted facts fit your question, and writes the guesses. It can't write a "Proven" line. A guess is thrown away if it names no real video, or has a number that is not in those videos.

## Check mine

Choose **Check mine**, pick your video (up to 3 minutes) and say what kind it is. Your browser finds the cuts, and ArchEnder puts them next to library videos measured by the same code. This needs no AI and no key.

You also get:

- **A hook score and a pacing score**, from 0 to 100. The hook score uses the cuts in the first 3 seconds and the moment of the first cut. The pacing score uses the time between cuts and the longest shot. A score says how fast your video is cut next to the measured breakouts, normal videos and flops of the same kind. It does not say how good the video is or how many views it will get.
- **A cut timeline.** Press a line to jump to that cut in your video. The arrow keys move between the lines.
- **A report** to save as Markdown or JSON. It is made on your computer.

**Two videos side by side**, at the top of the same page, shows two edits on one time scale: their scores, their numbers and the cuts in every 5 seconds. Pick a library video or a second file.

With a key you can also ask the AI for ideas. It then gets about 12 small still pictures, the numbers and the first line you typed. Nothing is sent before you press the button. The AI only writes guesses.

ArchEnder can't fetch a video from a YouTube link. Choose the file.

## How it works

1. `data/` lists 60 Shorts: 20 story, 20 small business and 20 explainers. Each genre has 5 breakouts, 5 from famous creators, 5 normal ones and 5 flops.
2. Gemini watched each video without seeing its views and described it. The notes are in `data/notes/`.
3. `tools/build.py` counts the edits, compares breakouts with normal videos and flops, and writes `site/library.js`.
4. `site/engine.js` matches a question to those counts. This part uses no AI.
5. `site/ai.js` and `archender.mjs` add the answers with your own key.
6. `site/measure.js` finds the cuts in a video. `tools/measure.mjs` ran it on 59 of the 60 Shorts and saved `data/measured.json`. `site/check.js` compares yours with those.
7. `site/report.js` works out the scores and the side by side numbers. `site/panel.js` and `site/versus.js` draw them, and `site/export.js` writes the report.
8. `site/glass.js` bends the background behind the menu and the question bar. Only Chromium browsers can do this. Others show blurred glass.

A difference is called a weak hint only if shuffling the videos gives one that big less than 5 times in 100. Even then it is marked "Guess".

## Limits

- 60 videos can't prove why something got popular.
- Times are good to about 1 second. Very fast cuts can be missed.
- Gemini wrote the notes in several chats, and some notes have more detail than others. That can change the number of cuts it lists.
- Talking speed is known for 32 videos, and for no story videos.
- Nobody has checked the music notes.
- Check mine can miss cuts: fades, slides, wipes and small jumps. Very fast movement and flashes can look like a cut. On 44 library videos labelled by eye (673 cuts in their first minute) it found 660 and added 18 that were not there. On 12 of those that were kept apart until the end it found 176 of 179 and added none. Small jumps in the same place were not counted as right or wrong. On 23 animated Roblox-style films with a known shot list it found 563 of 602 planned cuts. Most of the ones it misses are between two similar shots in the same place.
- The scores are about speed only. In our videos, fast openings and fast cuts did not separate the breakouts from the others in any of the three kinds.
- Check mine has no numbers for 1 breakout, because it could not be measured. It does not use famous videos in its claims or scores.

## Change it

```
python3 tools/build.py     # after changing anything in data/
node --test tests/*.mjs    # check the answers and the pages
```

The page tests need Node.js 22 or newer and Chromium or Chrome. Set `CHROMIUM` to its path if it is not found. Without a browser they are skipped.

The web page is the `site/` folder on the `gh-pages` branch. To update it: `git subtree push --prefix site origin gh-pages`.

The font is [Plus Jakarta Sans](site/fonts/OFL.txt), under the SIL Open Font License.

Created in [T3 Code](https://t3.codes).
