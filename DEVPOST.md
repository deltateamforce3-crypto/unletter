## Inspiration

Important letters are often hard to read. A bill, school form or government notice can hide one deadline in a page of dense language, and missing it can be costly. That's hardest on people reading in a second language, older adults, and anyone who finds paperwork overwhelming.

[ADD: 1-2 sentences about a real letter or person that made you care about this.]

We wanted to go from **"what does this mean?"** to **"what do I do next?"**

## What it does

Unletter makes bills easier to read, and works for other official letters too. Add photos, files or pasted text, and it helps you:

- **Understand it.** A plain-language summary in one of 15 languages, what happens if you do nothing, and official words explained. You can ask questions or have it read aloud.
- **Trust it.** Every date and amount comes with the exact words from the letter. Anything Unletter had to work out or couldn't match is flagged.
- **Act on it.** A checklist you can take one step at a time, with draft replies, phone scripts and calendar reminders.
- **Stay safe.** It points out signs of a scam and won't help you reply to one. You can black out private details in a photo before sending it.

**My letters** keeps your saved letters and their next dates on your own device, even offline. Six made-up **practice** bills and letters, and a short tutorial, let you try it without using your own mail.

## How we built it

The backend is a small Python server that uses only the standard library. The frontend is plain HTML, CSS and JavaScript. Google Gemini reads the letter and returns structured data, which our server checks before anyone sees it. We built it with help from Claude Code, an AI coding assistant.

Unletter's server doesn't store letters. Saved letters stay in the user's own browser. We tested it on desktop and phone sizes, in light and dark mode, with large text, offline and with server failures.

## Challenges we faced

**Not trusting the AI blindly.** A wrong deadline is worse than none. For each date we ask for the quote behind it, then look for that quote in the letter. With \\(q\\) as the quote, \\(L\\) as the letter and \\(n(\cdot)\\) keeping only letters and digits, we require:

$$
|n(q)| \ge 4 \quad \text{and} \quad n(q) \subseteq n(L)
$$

where \\(\subseteq\\) means "appears inside". If the check fails, the app tells the user.

**Dates that aren't really dates.** "Within 14 days" has to be worked out, and 03/04 could be March or April. We mark these so people know to check them.

**Letters that talk to the AI.** A letter could contain hidden instructions. We tell the model to treat it as data, limit the format of its answer, and display everything as plain text.

## What we learned

- Showing the evidence matters as much as giving the answer.
- Saying "couldn't tell from the letter" is more useful than guessing.
- Seven steps at once can feel like too much, so we added a way to see just one.
- Clear wording and large, readable text are features, not finishing touches.

## What's next

- Test with people who struggle with paperwork, and measure accuracy on real letters
- Have native speakers check our translations
- Suggest trusted local advice services
