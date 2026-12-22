# Screen 10: Texts (Updog Texts)

**Sales OS home:** **Today** (*Handed to you* text rows) and **More › Settings › Texting**. The workflow is in `03-workflows.md` §12. The relay design is in `05-integrations-and-hard-parts.md`.
**Screenshot:** `img/updog-texts-blurred.jpg`

**As built (2026-12-21):** a row's **Send** opens a sheet with the message (editable), **Open in Messages** on a phone or **Copy message** on a computer, then "Did it send?" with **Mark sent**. It is a sheet instead of a toast, so it's still there after leaving the app. The STOP control is **Stop texting** beside the phone number on a Bayway record. Settings also picks which milestones text; the 50 limit isn't editable.

## What Updog shows (OBSERVED [ui:/texts 2026-12-19])
- **Set up texting:** "texts from the number they already know", and a tutorial link.
- **Start with the iPhone** (recommended), with a QR code and four steps:
  1. Get the app and sign in.
  2. Add the texting shortcut and turn on its automation (about 3 minutes).
  3. Turn on hands-free sending.
  4. Send a test text. The page turns green by itself.
- Group texts only go out from the iPhone.
- **Add a Mac** (optional): DogBot.
- A side column explains how texting works and what each device can do.
- After setup (INFERRED from [mcp:text_write, contact_texts]): a waiting list, a needs-attention list, and per-contact threads.

## Sales OS v1 (no relay)

### Today rows
- Text rows read: "Text ready · Sam R. · Just funded step 2".
- **Send** opens `sms:` with the body filled in. On desktop it shows the number and a **Copy** button.
- After the user comes back, a toast offers **Mark sent**. That runs the existing Log text action.
- **Skip** removes the row.
- After 3 days the row disappears with a done-area line: "1 text expired."

### Settings › Texting
- **Status:** "Texts open in Messages for you to send. Automatic sending needs the Mac relay (coming later)."
- **Quiet hours:** 8 AM–9 PM, editable.
- **Max waiting:** 50.
- **STOP list:** names with `no_text` set. **+ Add** marks someone by hand.

## Sales OS v2 (relay; for the record)
- Settings › Texting shows device status ("Mac relay · online · 12 sent today / 60") and pacing.
- Today text rows get **Send now**.
- Inbound texts show in Replied to you and the record timeline.

## Empty states
No texts waiting: nothing shows in Today.

## Phone
`sms:` works on iPhone, so phone is the main place texts get sent in v1.
