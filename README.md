# Unletter

**Snap the letter. Get the next step.**

Unletter makes bills easier to read. It turns a confusing bill into a plain-language summary, the dates and amounts that matter, and a list of what to do. It reads other official letters too.

## What it does

**Understand it**
- Reads photos (up to 6 pages), a PDF or pasted text, and explains it in one of 15 languages
- Says what happens if you do nothing, and explains official words
- Answers questions about the letter
- Reads the plan aloud

**Trust it**
- Shows the exact words behind each date and amount, and where they are in the letter
- Flags quotes it can't find in the letter, and dates it had to work out or that could be read two ways
- Points out signs of a scam, and won't help you reply to one

**Act on it**
- A checklist you can tick off, or take one step at a time
- Draft replies and phone scripts
- Calendar reminders, sharing and printing
- My letters: saved letters with their next dates and your notes

**Use it your way**
- Six made-up bills and letters to practise on, clearly marked as practice
- A tutorial with a practice bill, photo tips and a scam quiz
- The whole app in 15 languages. Changing the language changes everything at once, including the letter that's open, and keeps your ticks and notes
- Photos, PDFs, Word, OpenDocument, web and text files, whole folders, the camera, pasted or typed text, and any mix of them in one letter
- A text size slider, wider spacing, dark mode and full keyboard use (except drawing over a photo)
- Can be installed on a phone, and saved letters open offline
- Private details in a photo can be covered before anything is sent

The practice letters work in every language without an API key: `/#example-bill`, `-parking`, `-rent`, `-school`, `-clinic` and `-scam`.

## Run it

You need Python 3.9 or newer. There is nothing to install.

```bash
GEMINI_API_KEY=your-key python3 server.py
```

Then open http://localhost:8010. Without a key, the practice letters still work.

Run the tests with `python3 -m unittest` and `node --test`. They use a stand-in for Gemini, so they need no key.

| Setting | Default | What it does |
|---|---|---|
| `GEMINI_API_KEY` | none | Turns on letter reading |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Model to use |
| `GEMINI_BACKUP_MODELS` | `gemini-3.5-flash-lite,gemini-3.6-flash,gemini-3.1-flash-lite` | Up to three models to try in order when the main one is busy or slow. Set it empty to turn this off |
| `HOURLY_PER_VISITOR` | `40` | Requests per visitor per hour |
| `DAILY_TOTAL` | `300` | Requests per day for everyone |
| `HOST`, `PORT` | `127.0.0.1`, `8010` | Where the server listens |
| `TRUST_PROXY` | off | Set to `1` only behind a proxy such as Render |

## Deploy it

**Vercel:** import the repo, add `GEMINI_API_KEY` as an environment variable, and deploy. `vercel.json` sets the rest. The usage limits above are counted separately by each running copy of a function, so also set a limit on your Gemini key.

**Render:** create a Blueprint from the repo. `render.yaml` sets the rest.

Files can be up to 3 MB. Photos are shrunk in the browser first.

## Privacy

Letters are sent to Google Gemini to be read, and Google's terms for your API key apply. The Unletter server doesn't store them. Saved letters stay in the visitor's own browser until they delete them, and include the text but not the photos. The letter that's open is also kept in that browser tab, so a refresh doesn't lose it.

## Limits

AI can misread letters. For photos and PDFs, quotes are checked against the AI's own transcript, so compare them with the original. The translations were made with AI and haven't been checked by native speakers. Unletter doesn't give legal, medical or financial advice.
