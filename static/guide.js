import { startLanguage, t } from "./i18n.js";

const $ = (id) => document.getElementById(id);

// ---- practice letter ----
const PARTS = [
  ["who", "Who is it from?", "Look at the top and the signature. This one is from an energy company. Do you know them? If not, take extra care."],
  ["what", "What do they want?", "Find the sentence that affects you. Here, you still owe $62.40."],
  ["when", "By when?", "Look for a date, or words like “within” and “no later than”. Here it's 30 June. Put it in your calendar."],
  ["else", "What if you do nothing?", "Look for “if”, “failure to” or “will be”. Here, they'll add a $10 late charge."],
  [null, "Now you know the four questions", "Did you spot the last line? You can ask to pay in smaller amounts. Help is often tucked away at the end, and Unletter looks for it too."],
];
let at = 0;
function showPart(focus) {
  const [part, title, text] = PARTS[at];
  document.querySelectorAll("#practiceLetter [data-part]").forEach((s) => {
    s.classList.toggle("on", s.dataset.part === part);
  });
  $("practiceCount").textContent = part ? t("Question {n} of {total}", { n: at + 1, total: 4 }) : t("Finished");
  $("practiceTitle").textContent = t(title);
  $("practiceText").textContent = t(text);
  $("practiceNext").textContent = t(at === 4 ? "Start again" : at === 3 ? "Finish" : "Next question");
  $("practiceBack").hidden = at === 0;
  if (focus) $("practiceTitle").focus({ preventScroll: true });
}
$("practiceNext").onclick = () => { at = (at + 1) % PARTS.length; showPart(true); };
$("practiceBack").onclick = () => { at--; showPart(true); };

// ---- scam quiz ----
const QUIZ = [
  ["“Pay with gift cards and read us the numbers.”", true, "Real companies and governments don't ask for gift cards."],
  ["“If you can't pay in full, contact us to agree a payment plan.”", false, "Offering help is common in real letters. Still check who sent it."],
  ["“Do not tell your bank about this payment.”", true, "Anyone who asks you to keep a payment secret is trying to stop you getting help."],
  ["“Our bank details have changed. Pay into this new account.”", true, "This is a common trick. Call the company on a number you already have before you pay."],
  ["“Please quote your reference number when you contact us.”", false, "A reference number helps them find your account."],
];
const chosen = [];      // the answer given to each question, kept when the language changes
function showQuiz() {
  $("quiz").replaceChildren(...QUIZ.map(([line, isSign, why], i) => {
    const li = document.createElement("li");
    const row = Object.assign(document.createElement("div"), { className: "row" });
    const out = document.createElement("p");
    out.setAttribute("role", "status");
    const answer = () => {
      const right = chosen[i] === isSign;
      out.replaceChildren(Object.assign(document.createElement("span"), { className: right ? "right" : "error",
        textContent: t(right ? "That's right." : isSign ? "Not quite, this one is a warning sign." : "Not quite, this one is normal.") }), " ", t(why));
    };
    for (const [label, value] of [[t("Warning sign"), true], [t("Normal"), false]]) {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "button quiet", textContent: label });
      b.setAttribute("aria-label", `${label}: ${t(line)}`);
      b.onclick = () => { chosen[i] = value; answer(); };
      row.append(b);
    }
    if (i in chosen) answer();
    li.append(Object.assign(document.createElement("p"), { textContent: t(line) }), row, out);
    return li;
  }));
}
const draw = () => { showPart(false); showQuiz(); };
startLanguage(draw).then(draw);
