# Unletter

**Snap the letter. Get the next step.**

Unletter turns a confusing bill, form or official letter into a plain-language summary, the dates and amounts that matter, and a list of what to do.

## What it does

- Reads a photo, a PDF or pasted text, and explains it in one of 15 languages
- Shows the exact words behind each date and amount, highlighted in the letter text
- Flags quotes it can't find in the letter, and dates it had to work out or that could be read two ways
- Points out signs of a scam
- Drafts a reply, writes a phone script or explains a step more simply
- Adds dates to your calendar and reads the plan aloud

## Run it

You need Python 3.9 or newer. There is nothing to install.

```bash
GEMINI_API_KEY=your-key python3 server.py
```

Then open http://localhost:8010. Without a key, the example letter still works.

Run the tests with `python3 -m unittest`. They use a stand-in for Gemini, so they need no key.

| Setting | Default | What it does |
|---|---|---|
| `GEMINI_API_KEY` | none | Turns on letter reading |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Model to use |
| `HOURLY_PER_VISITOR` | `20` | Requests per visitor per hour |
| `DAILY_TOTAL` | `300` | Requests per day for everyone |
| `HOST`, `PORT` | `127.0.0.1`, `8010` | Where the server listens |
| `TRUST_PROXY` | off | Set to `1` only behind a proxy such as Render |

## Deploy it

**Vercel:** import the repo, add `GEMINI_API_KEY` as an environment variable, and deploy. `vercel.json` sets the rest. The usage limits above are counted separately by each running copy of a function, so also set a limit on your Gemini key.

**Render:** create a Blueprint from the repo. `render.yaml` sets the rest.

Files can be up to 3 MB. Photos are shrunk in the browser first.

## Privacy

Letters are sent to Google Gemini to be read, and Google's terms for your API key apply. The Unletter server doesn't store them. Saved plans, including the letter's text, stay in the visitor's own browser until they delete them.

## Limits

AI can misread letters. For photos and PDFs, quotes are checked against the AI's own transcript, so compare them with the original. Buttons and labels are in English only. Unletter doesn't give legal, medical or financial advice.
