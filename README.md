<img src="assets/icon.svg" width="64" height="64" alt="">

# ArchEnder

Ask how popular YouTube Shorts are made. Get a short answer, with the videos behind it.

- **Ask a question**, like "What spacing do story videos have?"
- **See the edit.** Each video has a strip that shows every moment when something new appears, plus its captions, sound, first line and ending.
- **Check your own video.** Choose a video file and see its cuts next to real Shorts. The video stays on your computer.
- **Make your own benchmark.** Choose 2 to 5 videos of any creator, in any niche, and compare your edits with theirs.
- **Find the weak spots.** Silent gaps, a flat opening and a picture that stands still are marked on a timeline.
- **See where viewers leave.** Paste your own retention numbers and see what happens in the video right before each drop.
- **See what the app covers.** Lay the buttons of TikTok, Reels or Shorts over your 9:16 video, and get the moments where they would cover your captions.
- **Time your first line.** How many words it has, how fast you say them, and what to change.
- **Rank your own videos.** One command, or your AI agent, puts 2 to 5 videos in order and names the first fix for each.
- **See what a new cut changed.** Give the old and the new version of a video, on the page or in the terminal: which problems are fixed, which are new, and every number before and after.
- **Put two videos side by side.** Your video and a real Short, another file, or a video from a pack. One button plays both at the same time.
- **Send a report to anyone.** Every report can be one web page that opens on a phone and without internet.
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

Choose **Check mine**, pick your video (up to 3 minutes) and what to compare it with: real Shorts from the library, a reference pack, or nothing. Your browser finds the cuts, and ArchEnder puts them next to the other videos, measured by the same code. This needs no AI and no key.

You also get:

- **A hook score and a pacing score**, from 0 to 100. The hook score uses the cuts in the first 3 seconds and the moment of the first cut. The pacing score uses the time between cuts and the longest shot. A score says how fast your video is cut next to the measured breakouts, normal videos and flops of the same kind, or to the videos in your pack. It does not say how good the video is or how many views it will get.
- **An edit timeline** with three lanes: cuts, sound and movement. Drag over any lane to move the player and see the time. Press a line to jump to that cut.
- **Flagged moments**: silence longer than 0.6 seconds, a flat sound in the first 3 seconds, a picture that stays the same for more than 4 seconds, 3 or more shots in a row with the same framing, and light that jumps back and forth between bright and dark from shot to shot. In a 9:16 video the same framing is flagged only when the shots are long and almost nothing moves. Press one to jump to it and read a tip.
- **Sound and movement in numbers**: loudness (LUFS), the biggest sound jump in the opening, dead air, and how much of the picture changes. It also estimates how soft the background is and how much motion blur there is.
- **App buttons**, for 9:16 videos: press TikTok, Reels or Shorts next to the player to see what the app puts over your video. ArchEnder finds your captions and titles and marks the moments where they would be covered.
- **Your opening line**: the words in it, when it ends, how many words you say in the first 3 seconds and how fast, if it leaves something open, and tips to rewrite it. With times you also see the longest pause in the talking, and pauses of 1.5 seconds or more are marked on the timeline. Type the line, or add your subtitles or a transcript (SRT, VTT or the JSON from Whisper) to get the times.
- **What to research & fix next**: an ordered list of edits with times, what each edit does to your score, Shorts to study for the same gap, and what the numbers can't tell.
- **A report** to save as a web page, Markdown or JSON. It is made on your computer. The web page is one file with the scores, the cut strip, the flags and a checklist. It opens on a phone and without internet, and it loads nothing.

**Two videos side by side**, at the top of the same page, shows two edits on one time scale: their scores, their numbers, their sound and movement, and the cuts in every 5 seconds. Pick a library video, a second file or a video from a pack. **Save as web page** works here too, next to Markdown and JSON.

The two videos play together. One button starts both, one slider moves both, and a line shows the same moment on both strips. Press or drag a strip to go there. You hear one video at a time and choose which. A library video or a video from a pack has only numbers, so only its line moves.

## What to research & fix next

This part of the report turns the measurements into a plan, by fixed rules and without AI.

- **Fix**: measured problems come first (no sound, a late first sound, silence, a still picture, light that jumps back and forth, text under the app's buttons). Shots with the same framing, long pauses in the talking and cutting speed come after that, as your choice. Cutting speed did not separate the breakouts from the others in our videos, and a pause can be good storytelling. Every step has the times, what to do and how to check it. Some steps have a question to ask first.
- **Research**: real Shorts from the library with the numbers to look at, the kind of video that does this most, and words to search for. For sound and movement it gives the middle of our breakouts, the middle of the others and your own number.
- **Estimates**: how soft your background is and how much motion blur your fast parts have, next to our library. They never become a step.
- **Not measured**: where viewers leave (unless you add it, see below), whether the blur looks good, whether a silence was planned, and the idea, story and captions. The plan says how to find out.

The same plan is in the Markdown and JSON reports (`next`). **Copy this plan for an AI** copies it for a chat.

An AI agent on your computer can also ask for it over MCP. Download this folder and add this to your agent's MCP settings:

```json
{ "mcpServers": { "archender": { "command": "node", "args": ["/path/to/archender/archender.mjs", "mcp"] } } }
```

It has four tools, and none of them needs a key:

- `what_next` gives the plan for a video file, a saved JSON report, or a length and a list of cuts. It also takes your retention numbers, your first line (`line`) and a transcript (`transcript`).
- `compare_videos` puts 2 to 5 videos or saved reports in order. It also takes a transcript for each (`transcripts`).
- `diff_videos` says what changed between an old cut (`old`) and a new cut (`new`), and names up to 3 next fixes. It also takes a transcript for each (`transcripts`).
- `ask_library` answers a question from the counted videos.

The same plan in your terminal, with or without what you say:

```
node archender.mjs check my-video.mp4 --kind story --transcript my-video.srt
```

`--line "In this town, nobody can lie."` works too, without the speed. `--json` gives JSON. `--html report.html` saves the whole report as one web page. Without a name it is called `archender-my-video.html`.

## Where viewers leave

Already posted the video? Under **Check mine**, open **Add your viewer retention** and type a few points from your YouTube Studio or Instagram graph, such as `0:03 68%, 0:12 42%`. You can also choose a CSV or JSON file with a time and a percentage in every row, or the answer of the YouTube Analytics API. The numbers stay on your computer.

The timeline gets a lane with your viewers, and every sharp drop is shaded over the cuts, the sound and the movement. The plan then starts with the biggest drop and what was measured from 2 seconds before it: dead air, a flat opening, a still picture, a late first cut or a long shot. If nothing was measured there, it says so. The numbers show when viewers leave, not why.

## Rank 2 to 5 videos

```
node archender.mjs compare one.mp4 two.mp4 three.mp4 --kind story
```

This prints a table with the hook and pacing scores, loudness, opening sound jump, dead air, movement and blur of each video, how often TikTok, Reels and Shorts would cover its text, the first fix for each, and which one has the strongest measured opener and pacing. `--kind` is `story`, `business` or `explainer`. Without it the videos are compared only with each other. `--json` gives JSON. To compare the opening lines too, give `--transcript FILE` once for each video, in the same order, with `-` for a video without one.

`--html report.html` saves one web page with the order, the edits of all videos on one time scale, the first fix for each and every number. Without a name it is called `archender-one-vs-two.html` for two videos and `archender-3-videos.html` for three.

`check`, `compare` and `diff` need Chrome or Chromium, and open it hidden. A sharp Short can take a minute or more the first time. After that the numbers (not the video) come from a cache folder, `~/.cache/archender` on Linux. You can delete it.

## Old cut, new cut

Under **Check mine**, choose **Old and new cut** and give both versions. Compare them with real Shorts, with your own pack, or with nothing. The two cuts play together, and every problem has buttons that jump to its moments. In the terminal:

```
node archender.mjs diff old.mp4 new.mp4 --kind story
```

The report starts with up to 3 things to fix next in the new cut, each with its times, the silent moments of both cuts, and the rows of shots with the same framing. Add `--transcript old.srt --transcript new.srt` (or choose the files on the page) to find pauses in the talking too.

This tells you if your edit helped. It checks six measured problems: missing sound, dead air, a flat opening sound, a picture that stands still, light that jumps back and forth, and text under the buttons of TikTok, Reels or Shorts. Each one is fixed, smaller, bigger, new, or still there. When something can't be measured in the new version, it says "Can't tell" and never "Fixed".

Below that is every number before and after: the scores, the cuts, the loudness, the opening sound, the movement, the soft background and the motion blur. A higher score is called faster, not better. `--json` and `--html report.html` work here too. Without `--kind` the terminal puts the scores next to story videos.

**Keys for the two players.** Press a video first, or go to the player with Tab. The keys work only there, so they never get in the way of the rest of the page.

| Key | What it does |
| --- | --- |
| `Space` or `K` | Play or pause both |
| `J` and `L` | 1 second back or forward |
| `←` and `→` | 1 frame back or forward |
| `1`, `2`, `3` | Sound of the old cut, of the new cut, or off |

A browser does not say how many frames a video has, so one frame here is always 1/30 of a second.

## Reference packs

At the top of **Check mine**, choose **Reference packs**. Give the pack a name, choose 2 to 5 video files and press **Measure and save**. A pack holds only numbers and file names, never the videos. It is saved in this browser. Save it as a `.json` file to use it in another browser or to share it. The file names are in that file too.

Open a pack and press **Change** to give it another name, take a video out or add one. It stays the same pack. **What these videos have in common** shows the middle, the lowest and the highest of every number.

There are 6 starter packs, made from the real Shorts in the library.

With a key you can also ask the AI for ideas when you compare with library Shorts. It then gets about 12 small still pictures, the numbers and the first line you typed. Nothing is sent before you press the button. The AI only writes guesses.

ArchEnder can't fetch a video from a YouTube link. Choose the file.

## How it works

1. `data/` lists 60 Shorts: 20 story, 20 small business and 20 explainers. Each genre has 5 breakouts, 5 from famous creators, 5 normal ones and 5 flops.
2. Gemini watched each video without seeing its views and described it. The notes are in `data/notes/`.
3. `tools/build.py` counts the edits, compares breakouts with normal videos and flops, and writes `site/library.js`.
4. `site/engine.js` matches a question to those counts. This part uses no AI.
5. `site/ai.js` and `archender.mjs` add the answers with your own key.
6. `site/framing.js` compares the pictures on both sides of every cut and finds shots that keep one view. `site/light.js` finds short shots that flip between bright and dark. `site/measure.js` finds the cuts and the movement in a video. `tools/measure.mjs` ran it, with the sound and the blur, on 57 of the 60 Shorts and saved `data/measured.json`. `site/check.js` compares yours with those.
7. `site/report.js` works out the scores and the side by side numbers. `site/panel.js` and `site/versus.js` draw them, `site/export.js` writes the report, and `site/html-report.js` makes the web page.
8. `site/sound.js` decodes the sound in the browser and counts its loudness (ITU-R BS.1770) and its silent gaps. `site/signals.js` turns sound and movement into numbers, flags and tips. `site/timeline.js` draws the lanes.
9. `site/packs.js` checks, saves and reads the packs, and `site/packs-page.js` draws their page.
10. `site/retention.js` reads the viewer numbers, finds the drops and looks up what was measured there.
11. `site/safe.js` finds rows of letters that stay in one place and compares them with the zones of each app. `site/hook.js` reads a transcript and counts the opening line. Neither uses AI.
12. `site/changes.js` says what changed between two cuts, and `site/changes-page.js` draws its page. `site/twin.js` plays two videos in step.
13. `films.mjs` measures files for `compare.mjs` (the ranking), `diff.mjs` (old and new cut) and `mcp.mjs` (the AI tools), with the same code as the page.
14. `site/glass.js` bends the background behind the menu and the question bar. Only Chromium browsers can do this. Others show blurred glass.

A difference is called a weak hint only if shuffling the videos gives one that big less than 5 times in 100. Even then it is marked "Guess".

## Limits

- 60 videos can't prove why something got popular.
- Times are good to about 1 second. Very fast cuts can be missed.
- Gemini wrote the notes in several chats, and some notes have more detail than others. That can change the number of cuts it lists.
- Talking speed is known for 32 videos, and for no story videos.
- Nobody has checked the music notes.
- Check mine can miss cuts: fades, slides, wipes and small jumps. Very fast movement and flashes can look like a cut. On 44 library videos labelled by eye (673 cuts in their first minute) it found 660 and added 15 that were not there. Small jumps in the same place were not counted as right or wrong. On 23 animated Roblox-style films with a known shot list it found 584 of 602 planned cuts. On 4 finished Reels from the same maker, checked picture by picture, it found all 131 cuts and added none. On one fast boxing film with punches, lamps and white flashes it found all 43 cuts and added none; a saved copy of its pictures gave one extra. We tuned it while looking at all of these videos, so expect it to do a little worse on new ones. A cut between two similar shots counts only when the background visibly moves, so it can still miss a cut where only the person changes.
- Chromium can't decode every video: some files downloaded from YouTube, and kinds such as ProRes or AVI. ArchEnder then shows the command that makes a fresh copy: `ffmpeg -i in.mp4 -c:v libx264 -pix_fmt yuv420p -c:a aac out.mp4`.
- In a 9:16 video, 3 or more shots with the same framing are flagged only when the row lasts 12 seconds or more, the shots are 4 seconds or longer on average, and less than 5% of the picture changes in a tenth of a second. One steady view through fast cuts is easy to follow. No film in our 73 had such a slow row, so we tested this part only with made-up numbers. We do not check if the subject is in the middle.
- Light that jumps back and forth means short shots (4.5 seconds or less) that flip between bright and dark at every cut: 5 shots in a row, or 4 when the top quarter of the picture flips too. We chose this rule with two versions of one film of ours, so it is young. In 73 other films it flagged one, and that one cuts between day on Earth and night in space on purpose. That is why the step first asks if every jump goes to another place or time. Flips that miss one cut, or that change only the colour, are not found.
- The same framing is an estimate. We labelled 192 pairs of neighbouring shots by eye and left out 51 that we were not sure about. On half of the rest we chose the rule. On the other half, from other films, it found 33 of 46 repeats and gave 1 false one. It needs 3 shots in a row, so A, B, A, B is not flagged. A zoom into the same place counts as another framing, and a small jump that the cut finder misses is not counted. A long row can come out as two rows, or as one, when the same video is saved again. It can't know if you repeat a view on purpose, and 2 famous creators in our library do it too. We have no framing numbers for the library videos, and we did not test whether more variety gets more views.
- The scores are about speed only. In our videos, fast openings and fast cuts did not separate the breakouts from the others in any of the three kinds.
- Soft background and motion blur are estimates. `site/focus.js` looks how wide the outlines are. Weak outlines, fog, smoke or a poor upload can fool it, and videos under 480 pixels wide are not judged.
- No app says how much of a normal post it covers. The zones are our estimate from several guides that do not agree (looked up on December 28, 2026), and they change with the phone and with long captions. The striped part is what each app asks to keep free in paid ads.
- The text finder does not read. We looked at it on 5 whole Reels and the first 12 seconds of 12 library videos. 11 of them have spoken captions: it found those of 10 and missed tiny ones in 1. It found nothing in the 3 videos without any text. It leaves out signs in the scene, most handwriting, and a title that shows in only one or two shots. A caption that moves away for one shot is still found when it has the colour, size and thickness of your other captions and stands in the middle. A caption shorter than 0.3 seconds can be missed. The watermark of another app counts as text. We tuned it on these same videos.
- Whether a first line leaves something open is a list of words, not understanding. The same list finds something in 9 of our 15 breakouts and 14 of 26 others, so it is no proof of views. Subtitles have times for lines, not for words, so their speed is an estimate.
- The flags are measured, but the tips are ordinary editing advice. We did not test whether they get more views. Silence or a still picture can be on purpose.
- Dead air means almost no sound at all. A pause in the talking with music under it is found only when you add subtitles or a transcript. We mark pauses of 1.5 seconds or more because they are rare in our own story videos: 6 of 4,307 gaps between two words. We did not test whether shorter pauses get more views.
- Two videos that play together can be a few hundredths of a second apart. After a jump one can need a moment to catch up.
- The plan can't see your video. It knows cuts, sound, movement, the place of the text and the words you give it, and it knows where viewers leave only from the numbers you give it. Two videos side by side have no plan.
- A small AI agent can still misread the plan. In our test, Claude Haiku 5.5 read 12 Markdown reports 3 times and gave 1,155 answers about the steps, their order, times, questions, scores and research. 1,153 were right. We improved the report with this same test, so expect a little worse on new videos.
- A viewer drop next to a silence or a long shot is a hint, no proof. The report says how many other moments of your video would match too.
- We found no official description of the columns in a YouTube Studio file, and tested with files we made ourselves. If yours is not read, type a few points.
- `compare` puts videos in order by cutting speed. It says nothing about which one is better or gets more views.
- `diff` calls small changes "about the same": under 0.5 dB of loudness, 1 dB in the opening, 2 points of movement and 5 points of blur. We chose these limits after saving two films again without editing them. It compares numbers, so it can't see if the new story, joke or picture is better.
- 2 to 5 videos show how somebody edits. They can't show why their videos get views.
- Packs belong to one browser and one address. The web page and the program on your computer do not share them.
- Check mine has no numbers for 1 breakout, because it could not be measured. It does not use famous videos in its claims or scores.

## Change it

```
python3 tools/build.py     # after changing anything in data/
node --test tests/*.mjs    # check the answers and the pages
```

The page tests need Node.js 22 or newer and Chromium or Chrome. Set `CHROMIUM` to its path if it is not found. Without a browser they are skipped.

The web page is the `site/` folder on the `gh-pages` branch. To update it: `git subtree push --prefix site origin gh-pages`.

ArchEnder is under the [MIT License](LICENSE). That covers our code and notes, not the YouTube videos.

The font is [Plus Jakarta Sans](site/fonts/OFL.txt), under the SIL Open Font License.

Created in [T3 Code](https://t3.codes).
