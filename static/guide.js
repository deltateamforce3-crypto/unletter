import { language, startLanguage } from "./i18n.js";

const $ = (id) => document.getElementById(id);

// ---- practice letter ----
const PARTS = [
  ["who", "Who is it from?", "Look at the top and the signature. This one is from a library. Do you know them? If not, take extra care."],
  ["what", "What do they want?", "Find the sentence that affects you. Here, you still have two items to give back."],
  ["when", "By when?", "Look for a date, or words like “within” and “no later than”. Here it's 30 June. Put it in your calendar."],
  ["else", "What if you do nothing?", "Look for “if”, “failure to” or “will be”. Here, they'll charge you to replace the items."],
  [null, "Now you know the four questions", "Did you spot the last line? You can ask for more time. Help is often tucked away at the end, and Unletter looks for it too."],
];
let at = 0;
function showPart(focus) {
  const [part, title, text] = PARTS[at];
  document.querySelectorAll("#practiceLetter [data-part]").forEach((s) => {
    const on = s.dataset.part === part;
    s.replaceChildren(on ? Object.assign(document.createElement("mark"), { textContent: s.textContent }) : s.textContent);
  });
  $("practiceCount").textContent = part ? `Question ${at + 1} of 4` : "Finished";
  $("practiceTitle").textContent = title;
  $("practiceText").textContent = text;
  $("practiceNext").textContent = part ? (at === 3 ? "Finish" : "Next question") : "Start again";
  $("practiceBack").hidden = at === 0;
  if (focus) $("practiceTitle").focus({ preventScroll: true });
}
$("practiceNext").onclick = () => { at = (at + 1) % PARTS.length; showPart(true); };
$("practiceBack").onclick = () => { at--; showPart(true); };
showPart(false);

// ---- scam quiz ----
const QUIZ = [
  ["“Pay with gift cards and read us the numbers.”", true, "Real companies and governments don't ask for gift cards."],
  ["“If you can't pay in full, contact us to agree a payment plan.”", false, "Offering help is common in real letters. Still check who sent it."],
  ["“Do not tell your bank about this payment.”", true, "Anyone who asks you to keep a payment secret is trying to stop you getting help."],
  ["“Our bank details have changed. Pay into this new account.”", true, "This is a common trick. Call the company on a number you already have before you pay."],
  ["“Please quote your reference number when you contact us.”", false, "A reference number helps them find your account."],
];
QUIZ.forEach(([line, isSign, why]) => {
  const li = document.createElement("li");
  const p = Object.assign(document.createElement("p"), { textContent: line });
  const row = Object.assign(document.createElement("div"), { className: "row" });
  const out = document.createElement("p");
  out.setAttribute("role", "status");
  for (const [label, value] of [["Warning sign", true], ["Normal", false]]) {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "button quiet", textContent: label });
    b.setAttribute("aria-label", `${label}: ${line}`);
    b.onclick = () => {
      const verdict = document.createElement("span");
      verdict.className = value === isSign ? "right" : "error";
      verdict.textContent = value === isSign ? "That's right. " : `Not quite, this one is ${isSign ? "a warning sign" : "normal"}. `;
      out.replaceChildren(verdict, why);
    };
    row.append(b);
  }
  li.append(p, row, out);
  $("quiz").append(li);
});

const englishNote = () => { $("englishOnly").hidden = language === "English"; };
startLanguage(englishNote).then(englishNote);
