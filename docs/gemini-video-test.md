# Can Gemini describe a YouTube Short from its link?

Tested on 24 December 2026 in the Gemini web app, model "Helium". Six Roblox story Shorts, three hit and flop pairs, one new chat per video. The prompt did not include views and told Gemini not to look them up.

## Result

| Video | Opened | Check |
|---|---|---|
| `zZyxSPopgTQ` | First try | Scenes match. Missed a red flash near 23.6 s. |
| `TE2TSoCaTKA` | First try | Scenes match. One cut was placed slightly early (2.7 s). |
| `vDBm76IjOjc` | First try | Scenes match. |
| `rBhhpFoY1Fs` | First try | Scenes match. |
| `wdIIBtW2ptI` | First try | Scenes match. |
| `jhF1n1fdmk4` | Second try | First try said it had no access to the video. Scenes match after the retry. |

The check compared 24 still frames per video with Gemini's scene list. It was done by an AI agent, not yet by a person.

## Limits

- Sound is not reliable. In one chat Gemini said it cannot hear audio. In others it described music. Those descriptions were not checked.
- Some answers took more than a minute.
- This tests description only. It does not test whether Gemini can explain why a video did well.

## Rules for ArchEnder

1. Use Gemini for what is on screen, the words and the cuts.
2. If it says it has no access, retry once, then mark the video as not analysed.
3. Mark sound notes as unchecked.
4. Never show Gemini the views before it writes the description.

## Task mode (24 December 2026)

First the same 6 videos, then the other 15 needed for the 20 story videos (three chats, five videos each).

- Subagents could not open YouTube. All six returned "cannot tell" for every item.
- The main Task chat could open the videos. It loaded all 21, with no retry needed. By its own account it sees about one frame per second, so very fast cuts can be missed.
- Every note for the 20 has all six parts. The first spoken sentence agrees with the saved YouTube captions in all 20, apart from small wording or number format differences.
- 3 of the 15 new videos (`4EClOEadgq0`, `AAlRg5QoZ34`, `GLOwBDz-jBY`, one per chat) were compared with 24 still frames each. The scenes match, with some times off by about a second. The other 12 were not compared with frames.
- Music was described for 10 of the 20. The rest say "cannot tell". None of it was checked by listening.
- One long answer looked cut off on the page. Reloading the chat showed all of it.

The notes are in `data/notes/story/`, one file per video.

Method for the next genres: Task mode, five videos per chat, three chats at once, no subagents.

## Small business and explainers (24 December 2026)

- Gemini named 32 channels. All 32 handles are real. Its subscriber sizes were not always right, so views always come from YouTube.
- "Normal" for these two genres is the middle of the views shown on the channel's Shorts page (about the newest 48, rounded by YouTube). The story genre used exact counts, so the two are close but not identical methods.
- The "famous" small business videos have about 89,000 to 745,000 views, much less than the famous story videos.
- Two breakout candidates from Katnipp were left out because they are marked as ads, and paid promotion could explain the views. Two kept videos are sponsored or gifted (`sponsored: true`).
- Small business: 20 of 20 described. 13 of the 14 first lines that could be checked against captions agree, apart from small differences. In the other (`VSqS1Oo_q3Y`), Gemini added its own remark after the quote. 2 videos were compared with frames: `ysUxnE5hqDc` matches; in `aHCi3dTmNK0` Gemini missed two short close-ups.
- Explainers: 20 of 20 described. All 20 have the 6 parts and scene times, and their first lines agree with the captions apart from small differences. 2 videos were compared with frames (`TM8JhXsPYTo`, `wKAipLtmlsM`): both match. Five were described twice, because the first answers had no scene times.
- Total: 60 videos chosen, 60 described. Music and sound notes are not checked.

### Google slowed us down

After about 13 Gemini chats and many YouTube requests in one hour, YouTube answered 429 (too many requests) to caption downloads, and Google showed an "unusual traffic" page when a new Gemini chat was opened. Work stopped there. A person has to pass that check.

Rules from this: two chats at a time, a pause between batches, and no bulk caption downloads. ArchEnder itself should use the official YouTube API for numbers.
