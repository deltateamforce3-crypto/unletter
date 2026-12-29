// Invented letters with plans written by hand. Dates are set relative to today.
import { isoDay, longDate } from "./lib.js";

export function buildExamples(now = new Date()) {
  const iso = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return isoDay(d); };
  const day = (n) => longDate(iso(n));
  const base = { example: true, language: "English", done: [], notes: "", fromText: true, warnings: [], unclear: [], terms: [], ifIgnored: "" };
  return {
    bill: {
      ...base, id: "example-bill", sender: "Northmere Water", urgency: "soon",
      title: "You have an unpaid water bill, and you can ask for help paying",
      summary: "The water company says you owe £186.40. You can pay it all, ask to pay in smaller amounts, or apply for a cheaper rate.",
      ifIgnored: "Someone may visit your home and add a £25 charge.",
      letter: `NORTHMERE WATER
Customer Accounts
${day(-6)}

Account reference: EXAMPLE-0042

Dear Customer,

NOTICE OF OUTSTANDING BALANCE

Further to our previous correspondence, our records indicate that the sum of £186.40 remains outstanding in respect of the above account. Payment in full must be received no later than ${day(8)}.

Should you be experiencing difficulty in meeting this liability, you may make application for a payment arrangement or for assessment under our Reduced Tariff Scheme. Applications must be received within 14 days of the date of this letter and be accompanied by evidence of household income.

In the absence of payment or contact, a field officer will attend the property on ${day(15)} and a visit charge of £25.00 may be applied to the account.

Yours faithfully,
Accounts Recovery Team`,
      deadlines: [
        { date: iso(8), what: "Pay the full amount, if you can", quote: `no later than ${day(8)}`, found: true, stated: true },
        { date: iso(8), what: "Apply for a payment plan or the cheaper rate", quote: "within 14 days of the date of this letter", found: true, stated: false },
        { date: iso(15), what: "Someone may visit if you haven't paid or been in touch", quote: `a field officer will attend the property on ${day(15)}`, found: true, stated: true },
      ],
      amounts: [
        { amount: "£186.40", what: "The unpaid bill", quote: "the sum of £186.40 remains outstanding", found: true },
        { amount: "£25.00", what: "Possible extra charge if they have to visit", quote: "a visit charge of £25.00 may be applied", found: true },
      ],
      steps: [
        { title: "Check that you owe this", detail: "Compare the amount with your last bill and any payments you've made." },
        { title: "Decide whether you can pay it all", detail: "If you can, pay using the details on a previous bill or the company's official website." },
        { title: "If you can't, ask for a payment plan", detail: "This lets you pay in smaller amounts. Contact them before the deadline." },
        { title: "Collect proof of your income", detail: "For example payslips or benefit letters. You need these for the cheaper rate." },
        { title: "Write down who you spoke to and when", detail: "You can use the notes box on this page." },
      ],
      terms: [
        { term: "outstanding", meaning: "Not paid yet." },
        { term: "liability", meaning: "Money you owe." },
        { term: "Reduced Tariff Scheme", meaning: "A cheaper rate for people on a low income." },
        { term: "field officer", meaning: "Someone from the company who visits homes." },
      ],
      unclear: ["The letter gives no phone number or address. Look on a previous bill.", "It doesn't say who can get the cheaper rate."],
    },
    school: {
      ...base, id: "example-school", sender: "Greenfield School", urgency: "soon",
      title: "Your child's class is going to the Science Museum",
      summary: "The school needs a signed form and $18.50 from you before the trip. If the cost is a problem, you can ask the office for help.",
      ifIgnored: "Your child won't be able to go on the trip.",
      letter: `GREENFIELD SCHOOL
Office of the Principal
${day(-1)}

Dear Parent or Guardian,

Your child's class will visit the Science Museum on ${day(24)}. The cost is $18.50 per pupil, inclusive of transportation and admission.

Kindly return the enclosed consent form, duly signed, together with payment to the school office no later than ${day(10)}. Pupils for whom consent has not been obtained will be unable to participate.

Families requiring financial assistance are invited to contact the office in confidence within 5 days of the date of this letter.

Pupils should bring a packed lunch and a waterproof coat.

Sincerely,
School Office`,
      deadlines: [
        { date: iso(4), what: "Ask the office if you need help with the cost", quote: "within 5 days of the date of this letter", found: true, stated: false },
        { date: iso(10), what: "Return the signed form and the money", quote: `no later than ${day(10)}`, found: true, stated: true },
        { date: iso(24), what: "The day of the trip", quote: `will visit the Science Museum on ${day(24)}`, found: true, stated: true },
      ],
      amounts: [{ amount: "$18.50", what: "Cost for one child, including travel and entry", quote: "The cost is $18.50 per pupil", found: true }],
      steps: [
        { title: "Find the consent form that came with the letter", detail: "If it's missing, ask the school office for another." },
        { title: "If the cost is a problem, contact the office", detail: "The letter says they keep this private." },
        { title: "Sign the form", detail: "Check your child's name and class are filled in." },
        { title: "Send the form and $18.50 to the school office", detail: "Ask for a receipt if you pay in cash." },
        { title: "On the day, pack lunch and a waterproof coat", detail: "" },
      ],
      terms: [
        { term: "consent form", meaning: "A paper you sign to say your child may go." },
        { term: "duly signed", meaning: "Signed properly by you." },
        { term: "in confidence", meaning: "They won't tell other people." },
      ],
      unclear: ["It doesn't say how to pay, such as cash or card."],
    },
    scam: {
      ...base, id: "example-scam", sender: "“Parcel Holding Centre” (not confirmed)", urgency: "urgent",
      title: "This parcel notice shows signs of a scam",
      summary: "It says a parcel is waiting and asks you to pay a $45 fee with gift cards. Real delivery companies don't take gift cards as payment.",
      ifIgnored: "It says the parcel will be destroyed and you'll be prosecuted. Threats like this are used to rush you.",
      letter: `*** FINAL NOTICE ***
PARCEL HOLDING CENTRE
${day(-2)}

Dear Resident,

A parcel addressed to you is being held at our facility. A release fee of $45.00 is payable immediately.

To avoid delay, purchase gift cards to the value of the fee and read the card numbers to our agent by telephone. Do not discuss this matter with your bank or the postal service, as this may delay release.

Failure to pay by ${day(1)} will result in destruction of the parcel and prosecution.

Claims Department`,
      warnings: [
        "It asks you to pay with gift cards.",
        "It tells you to keep this secret from your bank.",
        "It threatens you and gives you very little time.",
        "It doesn't use your name or give a tracking number.",
      ],
      deadlines: [{ date: iso(1), what: "The date they use to pressure you. You don't need to pay by then.", quote: `Failure to pay by ${day(1)}`, found: true, stated: true }],
      amounts: [{ amount: "$45.00", what: "The fee they want. Don't pay it.", quote: "A release fee of $45.00", found: true }],
      steps: [
        { title: "Don't pay, call or share any card numbers", detail: "Gift card payments are very hard to get back." },
        { title: "Expecting a parcel? Check it yourself", detail: "Use the shop's or delivery company's own website or app, not the details in this letter." },
        { title: "Tell someone you trust", detail: "Talking it through makes it easier to spot tricks." },
        { title: "Report it", detail: "Your postal service or consumer protection office can tell you how." },
        { title: "Already paid? Contact your bank and the gift card company now", detail: "Acting quickly gives you the best chance of stopping the payment." },
      ],
      terms: [{ term: "prosecution", meaning: "Being taken to court." }],
      unclear: ["Who sent it. The letter has no address, website or company number."],
    },
  };
}
