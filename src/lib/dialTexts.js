// The texts the dialer offers after a call (spec: Texts). Short and plain, the
// way the owner texts. {first} is the lead's first name; {me} is the sender's. Keys: a1 / a3 / a5
// = after attempts 1, 3 and 5 (the cadence stops at 5; a6 is kept but no
// step offers it); nurture (nurture and cold calls);
// credit_repair (Bayway parked in Credit Repair); and the Bayway weekday
// themes (dialThemes.js): new_realtor, loan_status, past_client,
// pre_approved, top_partner; agent_update (a buyer's / seller's agent on a
// Tuesday loan, {borrower} = the borrower's name); after_missed /
// after_talked (the post-call pop-up, PostCallHost).
export const TEXTS = {
  bay: {
    a1: "Hi {first}, this is {me} with Bayway. Just tried calling about your home loan. When's a good time to talk?",
    a3: 'Hey {first}, {me} again. Still happy to help with your loan. Do you have 10 min today or tomorrow?',
    a5: '{first}, quick check in. Are you still looking at a loan, or should I check back later?',
    a6: "Hi {first}, I'll stop reaching out for now. If anything changes just text me here.",
    nurture: 'Hey {first}, {me} here. Just checking in, anything I can help with on the home search?',
    credit_repair: 'Hi {first}, checking in on how the credit is coming along. Happy to take another look anytime.',
    new_realtor: 'Hey {first}, {me} with Bayway. Good to connect. Anything I can help your buyers with this week?',
    loan_status: 'Hi {first}, {me} here with a quick update on your loan. Got a minute to talk today?',
    past_client: 'Hey {first}, {me} with Bayway. Hope the house is treating you well. Anything I can help with?',
    pre_approved: 'Hi {first}, checking in on the house hunt. Found anything you like yet?',
    top_partner: 'Hey {first}, {me} here. Just checking in, anything I can help with on your deals?',
    agent_update: "Hi {first}, {me} with Bayway. Quick check in on {borrower}'s loan. Anything you need from me?",
    after_missed: "Hi {first}, this is {me} with Bayway. Just tried calling. When's a good time to connect?",
    after_talked: 'Great talking with you, {first}. Text me here anytime if anything comes up.',
  },
  mpg: {
    a1: "Hi {first}, this is {me} with Media Payments Group. Just tried calling about your card processing. When's a good time?",
    a3: 'Hey {first}, {me} again. Got a few minutes this week to look at your processing rates?',
    a5: '{first}, quick check in. Still want to look at lowering your fees, or should I check back later?',
    a6: "Hi {first}, I'll stop reaching out for now. Text me here if you want to pick it back up.",
    nurture: 'Hey {first}, {me} with MPG checking in. Anything I can help with on the processing side?',
    after_missed: "Hi {first}, this is {me} with Media Payments Group. Just tried calling. When's a good time to connect?",
    after_talked: 'Great talking with you, {first}. Text me here anytime if anything comes up.',
  },
}

export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there'

// Who the text says it's from when the sender's name isn't known.
const NO_NAME = { bay: 'your loan officer', mpg: 'your account rep' }

export function textFor(book, key, name, { borrower, me } = {}) {
  const t = key ? TEXTS[book]?.[key] : null
  if (!t) return null
  return t
    .replaceAll('{first}', firstName(name))
    .replaceAll('{borrower}', String(borrower || '').trim() || 'your buyer')
    .replaceAll('{me}', String(me || '').trim() || NO_NAME[book] || 'me')
}

// Opens Messages on an iPhone / Mac (iMessage when the other person has it,
// SMS otherwise) with the number and text filled in. "?&body=" works on iOS
// and Android alike.
export function smsHref(phone, body) {
  const num = String(phone || '').replace(/[^\d+]/g, '')
  return num ? `sms:${num}?&body=${encodeURIComponent(body || '')}` : null
}
