# Leave a note: the demo for "Agents Out of Context"

Status: approved. On 2026-12-31 three versions were tried (a panel, a note that unfolds, a chat bubble) and the bubble mixed with the unfolding note was picked. None of the prototype code is kept.

## Intent

The post says agents fix frontend well once they know what you're looking at. The demo lets readers feel "how easy it is to write a note directly on a component": they click something, write three words, and see how much the agent gets from it.

## Goals

- A first note takes one click, a few words and Enter, with nothing to learn first.
- What the agent gets shows right away: the words, component, file and line, and styles.
- It works with a mouse, a keyboard and touch, in light and dark.

## Non-goals

- No agent fix, no measuring, no before and after. It stops at the note.
- Not a copy of Hone's UI, and no mention of Hone. The post names it only at the end.
- Nothing is stored or sent. Notes are gone after a reload.

## Constraints

- It lives in this repo as `leave-a-note` in `src/components/demos/index.ts`, with the `plain` layout. An embed of `https://nublson.com/demos/leave-a-note` places it.
- A post can use a demo more than once, so no fixed ids.
- `DemoStage` clips what leaves the frame, so the note must always open inside it.
- No new dependencies.

## Approaches

1. **One small interface, click anything (picked).** Readers choose what to point at, so the note feels like theirs. It needs a card with several parts worth a note.
2. **A pricing card whose fix gets measured.** Closer to the whole product, but gethone.dev already has one, it promotes Hone in the middle of the post, and readers mostly watch.
3. **Keep it in Hone's repo and embed it.** It could share Hone's code, but it needs the embed allowlist and loads as an iframe, away from the site's theme and fonts.

## Design

**The card.** "Weekend in Porto": a header with a "Shared" badge, three photos, three guests and an Invite button. Each is a part, and so is the card itself. Small mistakes are planted: too much space under the header, a badge that sits too high, one square photo among rounded ones, and an Invite label that is hard to read.

**Pointing.** Hovering or focusing a part outlines it in blue and names its component. A click, a tap, Enter or Space opens the note. Clicking is always on, without Hone's V and C.

**The note.** A blue bubble opens where the reader clicked, asking "What's off?". Enter sends, and an empty note doesn't. Escape drops it. Pointing somewhere else keeps the words already typed. With a mouse the field takes focus, without scrolling the page. On touch screens only, two ready-made answers sit by the bubble, so a note takes two taps and no keyboard.

**After sending.** The bubble keeps the words, and a small card unfolds from it: "Your agent gets", then the note itself, the component, its source, its box and two styles. The names follow what Hone sends, leaving out its bookkeeping (id, status, priority, page and the like). The box and styles are read from the real element, so they are true. Closed, the bubble stays on its part, cut to one line. The part or the bubble opens it again, and "Remove" takes it away. Each part has one note.

**Placing.** The card opens under the bubble, or above it when there's no room, always inside the frame and never wider than it. Small parts stay in sight: their bubble sits just under them. The frame's height never changes, so the article never moves.

**Accessibility.** Every part is reachable by keyboard and has a name. Sending moves the focus to the words, which are described by what the agent gets. Dropping or removing a note gives it back to the part. Reduced motion turns the animations off.

## Caption

"Click anything that looks off and say what you'd change. Your agent gets the rest." On phones: "Tap anything" instead of "Click anything".

## Done when

- `leave-a-note.test.tsx` covers sending, an empty note, kept words, reopening, Remove, Escape, the keyboard alone, long notes on a narrow frame, and two copies on one page.
- Lint, type-check and the tests pass, and it is checked in a browser on `/dev/demos`: light and dark, desktop and phone size.
- `CLAUDE.md` lists it with the other client components.
- After the merge, the embed and its caption replace the callout on the post's Notion page.
