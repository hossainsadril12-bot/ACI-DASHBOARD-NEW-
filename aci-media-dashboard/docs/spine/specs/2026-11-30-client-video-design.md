# Phase 3 client explanation video

Approved by Sadril on 30 Nov 2026 (FRAME). The video is built on the captioned live demo in `demo/phase3-demo.spec.ts` (branch `phase3-demo`).

## Goal

The ACI client gets one MP4 that explains what Phase 3 delivers. It is recorded live from an empty store, using his own Excel files. He watches it on his own; we do not send him technical questions (memory: "client gets video, not questions").

## Decisions (FRAME)

- **Voice-over plus captions.** A spoken voice explains each step, and the captions stay on screen.
- **Language.** The voice is Bangla. The captions are Bangla and say the same as the voice. Names that appear on screen stay in English inside the Bangla text: page names, buttons, brands and businesses.
- **Voice.** Microsoft neural voice `bn-BD-PradeepNeural`, made through the local `openai-edge-tts` server (the `speak-text` skill). Sadril agreed that the script text may go to Microsoft's online speech service. Only narration text is sent: no files, no passwords.
- **Length and shape.** About 8 to 10 minutes. Each chapter opens with a short title card.
- **Last chapter: "Things to check in your files".** One screen per client data check, tracker items px-03 to px-09, worded calmly: "please have a look".
- **Format.** MP4 (H.264 video, AAC audio), 1440×900, made with FFmpeg. Sadril approved installing FFmpeg with `winget install Gyan.FFmpeg`.
- **Sync, audio first.**
  1. Each script line becomes one audio clip.
  2. The demo holds every caption on screen exactly as long as its clip.
  3. The demo writes a timing log with the start time of each caption in the video.
  4. FFmpeg places each clip at its start time and muxes the audio with the screen recording.
- **Script review.** The Bangla script is written as a document that shows each Bangla line next to its English meaning. Nothing is recorded until Sadril approves the script.
- **Assumed, not asked.** No background music and no logo. Viewport 1440×900. A light theme, apart from the dark-mode chapter.

## Chapters

1. **Intro card.** "ACI Media Dashboard · Phase 3": what this video shows.
2. **Starting point.** An empty store: Home with no data, then signing in. The admin sees "Upload it".
3. **His files, one by one.** After each upload, the page it feeds is checked:
   - FY spend: 3.2 and Home, 129.96.
   - Calendar: 3.1, Oct'26 39.33.
   - Channel cost: 4.x.
   - ATL: 2.1.
   - Digital: 2.2 and 2.4.
   - Billing: 5.1, 1,814.46.
   - OOH bills: 5.4, 169 bills.
4. **Campaign Performance.** 2.1 detail, 2.2 platform filter, 2.4.
5. **Media Spend and Channel Wise.** 3.1 Gantt and Sheet, 3.2 media, 4.1 to 4.3.
6. **Billing and Statement.** 5.1 to 5.4, including the Columns menu and the Not yet paid chip.
7. **Working with it.**
   - The Business filter.
   - A Manual Entry edit, then its undo in Upload History.
   - The USD rate set to 110 and back to 123.
8. **Anywhere.** Dark mode, phone width, and what a viewer sees.
9. **Things to check in your files.** The 7 checks; each one shows the place in the dashboard, and the caption says what his file shows:
   - px-03: OOH SL 29 has no amount.
   - px-04: OOH SL 27 and 28 run two years.
   - px-05: ATL Savlon Soap is blank for Jul to Sep'26.
   - px-06: Lux shows 7,087 GRP in Aug'26.
   - px-07: the FY summary says Press 4.13; his Press rows add to 3.43.
   - px-08: the Oct'26 calendar lists 26 TV channels; the footnote says 25.
   - px-09: billing Unbilled differs from PO minus Bill on 183 lines.
10. **Closing card.** What comes next: Phase 4, the OOH map.

## Also in scope: fixes from the demo review (2026-11-30)

- **I1.** The old `playwright.demo.config.ts` picks up the Phase 3 spec. Rename the spec so it no longer matches `*.spec.ts`, and give demo3 its own `testMatch`.
- **I2.** Add a `globalTeardown` that removes the run's temp store, using the same safe rule as `e2e/global-teardown.ts` `removeTempStore`, without Neon.
- **I3.** Videos always go into a new run subfolder, so Playwright cannot empty a folder that is kept.
- **M1.** Pass `NEON_EXPECTED_ENDPOINT` set to the dev endpoint, so the server refuses any other Neon branch.
- **M2.** Bind the server to 127.0.0.1.
- **M5.** Captions say only what the run checks.
- **M8.** The `failText` guard.

## Out of scope

- An English version.
- A hosted live link (Phase 6 packaging).
- Phase 4 pages.
- Music, logo, or hand editing after recording.

## Tests

- The demo keeps every number check from the live demo, and its expected values come from his files.
- A unit test for the timing and audio placement script: given the clip lengths and caption start times, it produces the right FFmpeg filter.
- After recording, the controller checks:
  - the MP4 plays;
  - its length is about 8 to 10 minutes;
  - the audio is present;
  - 5 sampled moments are in sync, by looking at frames at caption start times.

## Amendment, 1 Dec 2026: English version (approved by Sadril)

Sadril asked for the video in English only. These decisions replace the language and voice decisions above for the video we deliver.

- **Language.** The voice and captions are in English. There is no Bangla in this video. The script module keeps `bn` as an option. `DEMO_LANG=en` (the default for `video:phase3`) shows the `en` text.
- **English text.** Start from each line's English meaning on the review page and polish it so it sounds natural when spoken: short sentences, figures exactly as on screen. The chapter label reads "Chapter N / 10".
- **Voice.** Microsoft neural voice `en-US-AndrewNeural`. Clips go to `D:/ACI Dashboard Research/demo-videos/clips-en`, and only narration text is sent.
- **Checks.** The figure checks run on the `en` text for the English video. Every figure an English line says must appear there as a whole token.
- **Review.** Sadril checks an English script page before recording. The MP4 is named `phase3-client-en-<date>.mp4`.
