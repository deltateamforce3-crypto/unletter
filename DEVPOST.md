## Inspiration

Important letters are often hard to read. A bill, school form or government notice can hide one deadline in a page of dense language, and missing it can be costly. That's hardest on people reading in a second language, older adults, and anyone who finds paperwork overwhelming.

[ADD: 1-2 sentences about a real letter or person that made you care about this.]

We wanted to go from **"what does this mean?"** to **"what do I do next?"**

## What it does

Add a photo, a PDF or pasted text. Unletter gives you:

- **A plain-language summary** in one of 15 languages
- **Dates and amounts**, each with the exact words from the letter
- **A checklist** of what to do, in order
- **Help with each step**: a draft reply, a phone script or a simpler explanation
- **Scam warnings**, calendar reminders and read-aloud

## How we built it

The backend is a small Python server that uses only the standard library. The frontend is plain HTML, CSS and JavaScript. Google Gemini reads the letter and returns structured data, which our server checks before anyone sees it. We built it with help from Claude Code, an AI coding assistant.

Unletter's server doesn't store letters. Saved plans stay in the user's own browser.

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
- Clear wording and large, readable text are features, not finishing touches.

## What's next

- Test with people who struggle with paperwork, and measure accuracy on real letters
- Translate the buttons and labels as well as the explanations
- Suggest trusted local advice services
