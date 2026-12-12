<p align="center"><img src="docs/screenshots/zajel-logo.png" alt="The Zajel Mail logo, a pigeon folded from paper" width="140"></p>

<h1 align="center">zajel.</h1>

<p align="center"><strong>Your mail, calendar and contacts in one fast, self-hosted workspace, with an AI agent that works for you and never behind your back.</strong></p>

<p align="center"><sub>Formerly ameera.</sub></p>

<p align="center">
  <a href="https://github.com/odaiameera/zajel-mail/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/odaiameera/zajel-mail/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-blue.svg"></a>
  <img alt="SvelteKit 2 · Svelte 5" src="https://img.shields.io/badge/SvelteKit%202-Svelte%205-ff3e00">
  <img alt="JMAP + CalDAV" src="https://img.shields.io/badge/JMAP%20%2B%20CalDAV-Stalwart-4c6ef5">
</p>

![The Zajel Mail inbox: Inbox tabs, folders and labels with their own icons, and a message open in the reading pane](docs/screenshots/inbox.png)

Zajel Mail is one SvelteKit application that speaks **JMAP** for mail and contacts and **CalDAV** for calendars. It sits in front of your own [Stalwart](https://stalw.art) server, so every part of the stack stays under your control, including the AI.

It's built to feel quick and calm:
- **Inbox tabs** keep mail you need apart from notices, newsletters and offers.
- A **composer** can send later, even after you close the tab.
- **Zajel**, the AI agent, reads your mailbox and calendar and tells you what needs you today.
- **Jev**, an optional decision model, sorts new mail into the tabs and gives a second opinion on spam.

> Every screenshot in this README is the real app, running against a mock mail server filled with fictional people and companies.

---

## Contents

- [Why Zajel Mail](#why-zajel-mail)
- [Highlights](#highlights)
- [A tour](#a-tour)
  - [Mail](#mail)
  - [The composer](#the-composer)
  - [Zajel, the AI agent](#zajel-the-ai-agent)
  - [Connect Claude](#connect-claude)
  - [Jev: an Inbox that sorts itself](#jev-an-inbox-that-sorts-itself)
  - [Calendar](#calendar)
  - [Contacts](#contacts)
  - [Make it yours](#make-it-yours)
  - [On your phone](#on-your-phone)
- [Security and privacy](#security-and-privacy)
- [Installation](#installation)
  - [Quick start (development)](#quick-start-development)
  - [Docker (production)](#docker-production)
  - [Upgrading](#upgrading)
  - [Installing with Jev](#installing-with-jev)
  - [Setting up Zajel](#setting-up-zajel)
- [Configuration](#configuration)
- [Contributing](#contributing)
- [Roadmap](#roadmap)
- [License](#license)

---

## Why Zajel Mail

Most webmail gives you a good client with no intelligence, or an intelligent client that reads your mail on someone else's servers. Zajel Mail is the third option. Mail, calendar, contacts and an assistant share one interface and one trust boundary: yours.

Three principles shape it:

**Your server is the source of truth.** Mail, contacts and calendars live in Stalwart, over JMAP and CalDAV. The app keeps no shadow copy that drifts from the rest of your setup, so a change made in Apple Mail or a CardDAV client shows up here, and the other way round.

**The assistant proposes; you decide.** Zajel never sends a reply, creates a task or changes your calendar on its own. Drafts wait for your review. Calendar and task changes appear as confirmation cards that name exactly what will happen, and they apply only when you click. A proposed deletion shows the event's title and date, not an opaque id.

**Credentials stay on the server.** Mail passwords are encrypted at rest. AI, Jev and task-app tokens are read only in server-side modules and never reach the browser.

---

## Highlights

- 📬 **Several mail accounts under one sign-in.** Each account has its own colour, photo and unread badges.
- 🗂️ **Inbox tabs** (Important, Updates, Newsletters, Promotions). Sort by hand, by dragging, by pinning a sender to a tab, or with Jev.
- 🪶 **Zajel, the AI agent.** It searches your whole mailbox and calendar, summarises your day and drafts replies. On **Claude** it also files, archives, labels and snoozes mail for you, while anything that leaves your account waits for your click. It runs on **Claude**, **OpenAI GPT-5.6** or any **Ollama** model, chosen in Settings.
- 🔎 **Search that understands what you mean.** Keyword search plus semantic search, from a small model on your own Ollama, in Arabic and English.
- 🔌 **A connector for Claude.** Your mailbox as a remote MCP server: Claude searches and reads your mail and calendars, organises mail and saves drafts, and never sends. Off until you switch it on.
- 💬 **Zajel on Telegram.** Urgent mail and reminders reach your phone, and scheduled jobs send digests or tidy the Inbox.
- ⏰ **Send later and Undo send, handled by the server.** A scheduled message goes out on time even with every tab closed.
- 🔑 **Sign-in codes detected**, with a one-click **Copy code** that can also send the email to Trash.
- 📅 **CalDAV calendars**: month, week, work week, 3-day and day views, invitations, reminders and keyboard shortcuts.
- 👥 **Contacts with lists**, plus vCard and CSV import from Apple and Google that previews every row before writing anything.
- 🎨 **Icons and colours for folders and labels**, picked from the full Lucide set of about 1,900 icons.
- 🌗 **Dark and light themes**, two densities and a reading pane you can turn off.
- 📱 **Built for phones too.** It installs as a PWA, with a bottom tab bar and drawers.
- 🔒 **Secure by default**: two-step sign-in, passkeys, scrypt-hashed master password, AES-256-GCM encrypted mail credentials, sandboxed message rendering and a remote-image proxy.

---

## A tour

### Mail

The inbox is built for getting through mail, not just reading it.

**Conversations.** A message and its replies are one row in the list and one page when opened, your own replies from Sent included. The row names who wrote ("Dana, me, Sam") and how many messages there are; opened, the messages you've read fold to a line each and the new ones are open, with the text each reply quotes tucked behind "•••". Archive, Trash, Move and Mark as read act on the whole conversation; each message keeps its own Reply, Star and Trash. Turn it off in Settings → Messages → Conversation view to list every message by itself. The design is in [docs/conversations-plan.md](docs/conversations-plan.md).

**Inbox tabs.** Messages split into **Important**, **Updates**, **Newsletters** and **Promotions**, each with its own unread count. A tab only changes where you see a message; it stays in your Inbox on the server. You can sort mail yourself:
- drag a message onto a tab,
- use **Move to tab**, or
- **pin a sender**, or a whole `@domain`, to a tab in Settings → Inbox tabs, so its new mail always lands there. Pins need tabs, not Jev.

**Folders and labels.** Folders are real JMAP mailboxes and can nest. Labels are mailboxes too, grouped under a `Labels` parent, so they show up cleanly in any other client. A message is in exactly one folder and can have any number of labels, and every way of filing mail keeps it so: moving it by hand, a rule, Zajel, a job or Telegram.
- **Move to…** lists the Inbox, Archive, Junk and Trash, then your folders as a tree, and your labels in their own section. Picking a folder moves the message there: it leaves whatever folder it was in and keeps its labels. Picking a label adds the label and leaves the message where it is. Dropping a message on a label in the sidebar does the same.
- Taking a message's last label off, when it is in no folder, puts it in Archive, and an open message shows it there straight away.
- Remind Me Later and Scheduled belong to the app: mail can't be moved into them by hand, and they can't be renamed, moved or deleted.
- Folders and labels can have a colour and an icon, kept per mail account; a colour can be cleared again. Drag a folder or label in the sidebar to reorder it or nest it under another; the order is stored on the server, so other clients that honour it see the same arrangement. Settings → Folders & labels does the same: drag a row by the handle at its start, with a mouse or a finger, onto another to reorder it or drop it inside; the arrow keys on a focused handle move it one place. It shows beside each folder and label the rules that file into it, with **Add rule** to start one there, and **All rules, in order** is dragged the same way.

**Search** sits at the top of every page (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd>, or <kbd>/</kbd>). It looks across every folder, and active filters show as chips you can clear. Operators narrow it down: `from:`, `to:`, `cc:`, `subject:`, `body:`, `in:`, `label:`, `is:unread`, `has:attachment`, `before:` and `after:`, and `tab:` (`important`, `updates`, `newsletters` or `promotions`) for Inbox mail in that tab.

With **semantic search** switched on in Settings → Assistant, it also finds mail by meaning. For example, *"the plumber's quote from spring"* finds the estimate for the leaking pipe, in Arabic or English.
- Keyword and meaning results are merged, so a message both find comes first. A match has to stand out from the rest of the mailbox, so a mailbox with fewer than ten messages, or a folder where nothing does, gets keyword results alone.
- The embedding model runs on **your own Ollama**. Mail text never goes to the chat AI's endpoint.
- Each account is indexed in the background, newest mail first. Until its index is complete, and for a minute at most after a restart while the index is read back into memory, search is keyword-only. Results found by meaning are shown best match first.

![Search results for "Northpeak", with the matching contract email open](docs/screenshots/search.png)

**Reading mail**
- The reading pane can be toggled, and it stays put when a filter has no results.
- The message header keeps the subject and its labels on one line, with who and when beneath. On a phone and in the reading pane it starts folded; a tap opens the sender, recipients, date and spam score.
- Attachments show as cards. Inline `cid:` images render.
- Remote images load through a **server-side proxy**, so the sender's image host sees your server's address, not yours. You choose whether they load: never, for contacts only (the default), or always. When they're held back, a bar above the message offers to load them for that one message.
- **Sender trust** comes from your address book and the message's authentication results. Stalwart's spam score sits beside every message, and flagged mail says why it was flagged.
- **One-click unsubscribe** appears for mailing lists that support it.
- **Add to calendar** turns an email about a dinner or a meeting into an event.

**Sign-in codes are found for you.** The code appears above the message with a **Copy code** button, which can also move the email to Trash once you've used it.

![A sign-in code email showing the detected code and a Copy code button](docs/screenshots/signin-code.png)

**Staying on top of things**
- **Remind Me Later** snoozes a message until later today, tomorrow morning or evening, this weekend or next week.
- **Starred** keeps the mail you flagged in one place.
- **Archive** works even when your server has no folder with the archive role: it uses your top-level `Archive` folder.
- **Trash can empty itself** after 7 or 30 days. Pressing Trash deletes a message for good only in the Trash folder itself; anywhere else (a label, Search, Starred) it moves the message to Trash, and a message already there stays put.
- **Bulk actions** say how many messages couldn't be changed, if any, and do the rest.
- **Rules** match mail exactly, by sender, recipient, subject, body, size or attachment, and file it in **one** place: a folder, a label, Trash, Archive or Junk (or nowhere). A rule can also mark the mail read, star it, or stop the rules after it. Rules live in Settings → Folders & labels, under the folder or label they file into, and all of them under **All rules, in order**. Rules run in the order of that list, which you change with **move up / move down** (a rule waiting under **Needs your attention** keeps its place): labels add up, and the first rule that moves a message decides its folder; the message leaves every other folder it was in and keeps its labels. Each rule is saved on its own with **Save**, and checked by the server, which says what is wrong beside the field. Rules belong to the mail account: unlinking it deletes them (the confirmation says how many), and deleting a folder or label deletes the rules that only file into it (a rule that also marks read, stars or stops later rules is kept, filing nowhere; the confirmation says how many of each). A rule never picks an Inbox tab; a sender pin does that. Rules run on the server within seconds of mail landing (the server listens to the mail server's push channel; if that is down, within a minute), so they keep filtering with every tab closed. While a rule that moves mail out of the Inbox is switched on, a new message waits, a second or two and never more than two minutes, until the rules have had it, so mail a rule files never shows in the Inbox first. Saving such a rule never hides mail that is already in the Inbox: only mail that arrives after it waits. A rule that only labels, stars or marks as read holds nothing back. A message the mail server can't read for the rules doesn't hold up the others; it is tried again on later passes (at most once a minute) and after five tries is let through without the rules. A rule never undoes a move you made: if you move a message before its rule acts, it stays where you put it. A live count shows how many of your newest Inbox messages a rule matches, counted exactly as **Save & apply** then sorts them.
- **Out of office** replies (Settings → Messages & composer) are sent by Zajel itself, with optional start and end dates and one setting for all your linked accounts. Replies go to the sender's own address (never a Reply-To), and each person gets at most one a day across all your accounts; newsletters, mailing lists, automatic mail, delivery reports, spam, mail that fails the sender checks and mail from before you switched it on get none. Replies go out only while Zajel is running, within seconds of the mail arriving, and the settings page lists the latest ones.
- **Sender avatars** come from BIMI, site favicons and Gravatar. They're cached on the server, so every device shares one lookup. Lookups that find nothing are remembered too, instead of being retried on every render.

### The composer

![The composer open in the corner, replying to Daniel, with the Send later menu showing](docs/screenshots/compose.png)

The composer opens in the bottom-right corner above the **+** button. It stays out of the way while you read the message you're replying to.

- **Rich text** formatting:
  - bold, italic, underline and strikethrough
  - text colour and highlight
  - bulleted and numbered lists, quotes and alignment
  - links and an emoji picker
- **Recipients** become chips as you type, with autocomplete over the people you've emailed. Cc and Bcc are one click away.
- **Attachments**, **importance** and **signatures** for each identity sit in the footer.
- **Send later.** Pick tomorrow morning, tomorrow afternoon or Monday morning, or choose any date and time. The **server** sends the message, so it goes out on time even if you close every tab.
- **Undo send.** You get 5 to 30 seconds to change your mind after pressing Send.
- **Drafts save automatically**, on an interval you choose. Closing a message that has anything in it saves it as a draft.
- **Minimize** and **full screen** are in the title bar. The default font and size are your choice.

The **+** button is one place to start anything: a message, an event or a contact, from any page.

<p align="center"><img src="docs/screenshots/plus-menu.png" alt="The + menu open, offering Message, Event and Contact" width="330"></p>

### Zajel, the AI agent

![Zajel summarising today's mail: three things need a reply, plus what's good to know](docs/screenshots/agent.png)

<img src="docs/screenshots/zajel-bird.webp" alt="Zajel, drawn as a low-poly blue bird" width="140" align="right">

Zajel lives in the corner next to **+**. Ask it anything about your mail or calendar.

- **"Summarize today's mail."** Zajel reads what came in and tells you what needs a reply, what's good to know and what can wait.
- **"What's on tomorrow?"** Zajel walks your calendar and helps you prepare for each meeting.
- **"Summarize this email."** Bullet points, with what's asked of you and by when.
- **"Did the accountant ever send the Q3 figures?"** Zajel doesn't do one fixed search. Each round it picks a tool:
  - search the mail, across every folder, including archived mail
  - open a message to read it in full
  - look at the calendar

  It stops as soon as it can answer.
- **Draft replies** for you to review and send. Each one quotes the original message underneath, the way the app's own Reply does. When Zajel summarises your mail, it drafts replies to the messages that need one and lists what it drafted. Where a reply needs a decision only you can make, it lists the message for you instead of guessing. It writes one draft per message: while a draft is still in Drafts, it doesn't write another.
- **Calendar proposals.** Zajel proposes events, and even deletions, as cards that name the event and date. Nothing changes until you confirm. The card shows the calendar, the time, every invitee and the description that goes out.
- **Persistent conversations** with history. Answers are rendered in Markdown.

**On Claude, Zajel acts.** With `ANTHROPIC_API_KEY` set, Zajel runs on **Claude Opus 5.5** for the agent and **Claude Haiku 5.5** for writing, with native tool use.
- **Your own mailbox:** it marks, stars, archives, moves, labels and snoozes mail, saves drafts (to anyone; a draft stays in Drafts until you send it) and sets Telegram reminders. These changes are reversible, happen straight away and are logged. Limits per request:
  - archive or move: 100 messages
  - move to Trash: 30 messages
  - save: 10 drafts
  - set: 3 reminders

  For more, Zajel asks you.
- **Anything that leaves your account or changes your calendar** (sending, adding or deleting an event, invitations, scheduling a job) becomes a card you confirm. Zajel never sends on its own. A send you confirm waits for your **Undo send** time (Settings → Composer), like one from the composer, with **Undo** on it.
- **On Telegram:** Zajel has its own bot, linked in Settings → Notifications.
  - **Chat with Zajel there** as in the app. It keeps one conversation, which shows as "Telegram" in the panel's history; `/new` starts another. It works in your first linked account and answers on your browser's clock.
  - **Cards in the chat:** an email, invitation or deletion Zajel prepares comes as a card with **Send** (or **Add**, **Delete**) and **Cancel**. A draft it saves comes with **Send** and **Edit in Zajel**. A held send gets **Undo**.
  - **Confirm from Telegram** (on by default) controls those buttons. Off, you confirm in the app. Switching it on needs a fresh sign-in check. Anyone holding your unlocked Telegram could press the buttons.
  - **Urgent-mail alerts** (Jev decides what's urgent) come with **Mark read**, **Snooze 1h**, **Archive** and **Draft reply**. **Draft reply** has Zajel write the reply in the chat, saved to Drafts.
  - **Reminders:** Zajel sends the reminders it sets. A reminder more than a week late is dropped rather than sent.
  - **Limits:** only the linked private chat can talk to Zajel, one message at a time, up to 40 an hour. Scheduling jobs stays in the app.
- **Scheduled jobs:** an unread digest, a tidy-up rule, or an instruction Zajel carries out with reversible tools, including drafting replies. They run once, hourly, daily, on weekdays, on chosen days of the week, or weekly.
  - **Reports:** an instruction's answer comes to Telegram in full, formatted, over several messages when it's long. A job that only watches for something ("tell me when Elaine replies") stays quiet until it happens.
  - **Cards:** with **Confirm from Telegram** on, an instruction may also prepare up to 5 emails, invitations or deletions per run. They arrive as cards after its report, and nothing goes out until you press. Its drafts arrive the same way.
- **Choosing the AI:** Settings → Assistant picks the provider, the models and the agent's effort, from the models each provider offers your key. **Check** sends a real request to the provider in use, and checks the fallback model when `ANTHROPIC_FALLBACK_MODEL` is set.

**Only on Claude:** acting on your mailbox, Telegram reminders, and scheduled jobs, which only Zajel can set up (`schedule_job`). Telegram alerts for urgent mail come from Jev and work with any provider.

**Only on OpenAI and Ollama:** task proposals. Zajel prepares a task for **Todoist**, **Linear**, **Notion**, a generic **webhook** or an **MCP-to-HTTP bridge**, and creates it only after you confirm. The Claude agent has no task tool yet.

Without an Anthropic key, Zajel answers and proposes but doesn't act. It runs on **OpenAI's GPT-5.6** when `OPENAI_API_KEY` is set:
- `gpt-5.6-terra` by default, the balanced tier
- `gpt-5.6-luna` for speed and price

Otherwise it runs on **any Ollama-compatible endpoint**: Ollama Cloud, or a model on your own hardware. Requests to OpenAI are sent with `store: false`, so they aren't stored for later retrieval. OpenAI still keeps API content in its abuse-monitoring logs for up to 30 days by default, unless your organisation has [Zero Data Retention](https://developers.openai.com/api/docs/guides/your-data). If mail must never leave your hardware, use a local Ollama model.

### Connect Claude

Zajel Mail can be a **connector** for Claude: a remote MCP server at `https://<your address>/mcp`, so Claude can work with your mail from its own apps, next to whatever else you have connected there.

1. In **Settings → Connectors**, switch on **Let Claude connect to this mailbox** and copy the connector address.
2. In Claude, add a **custom connector** and paste the address.
3. Claude sends you back to Zajel Mail. Sign in, choose which mail accounts it may use and whether it may only read, and press **Allow**.

What Claude can then do:

- **Read:** search every folder (by keyword, and by meaning where semantic search is on), read a message, list the Inbox with its tabs, list folders and labels, and list calendars and their events.
- **Organise and draft**, if you allowed it: mark read, star, archive, move to a folder or to Trash, add and remove labels, move between Inbox tabs, snooze, and save a draft or a reply to Drafts.
- **Never:** send mail, delete anything for good, or add, change or delete events. A draft waits in Drafts for you to send, and calendar changes stay in the app, where you see exactly what will happen first.

The tools are Zajel's own, under the same rules. Mail content reaches Claude marked as untrusted data. A connected app can change only so much in any ten minutes without you (30 messages to Trash, 100 archived or moved, 10 drafts), and everything it changes is listed under **Activity** in Settings → Assistant. **Settings → Connectors** lists the connected apps; **Disconnect** ends one's access at once, and switching the connector off stops them all.

The connector needs the app at a public **https** address, with `ORIGIN` set to it (see [Docker](#docker-production)). It needs no AI key of its own: Claude is the model, and no other provider is involved. Any other MCP client that signs in with OAuth can connect the same way.

### Jev: an Inbox that sorts itself

[Jev](https://docs.typesafe.ai) is TypeSafe's decision model. It doesn't write text; it answers typed questions about each email, with probabilities. Zajel Mail uses those answers in two places.

![Settings → Inbox tabs: the four Inbox tabs and the switch that turns them on for an account](docs/screenshots/jev-tabs.png)

**1. Sorting new mail into tabs.** Each new email is judged **once**, together with facts the app works out:
- whether the sender is a contact
- whether you've written to them
- whether it's a mailing list
- whether it carries a sign-in code

A confident pick is applied. Anything else stays in **Important**, so nothing is hidden because Jev was unsure. An open message names its tab beside its labels; hover the name (or tap it on a phone) to see why the message is there: you moved it, a sender pin put it there, or Jev did (and how sure it was), plus any rule that matched it when it arrived.

New mail appears **already in its tab**. The server listens to the mail server's push channel and asks Jev within seconds of delivery. Until Jev is done with a message, the Inbox tabs, their unread counts, the Inbox badge and new-mail notifications leave it out. That way it never shows in Important and then moves. Your rules act on it first, in the same pass and without waiting for Jev, so a rule's folder or label is already in place too. The wait is **two minutes at most**: if Jev is slow, down, rate-limited or stops answering, the message appears in Important when that time is up. Search, All Mail and other mail apps show it straight away. Only mail dated within two minutes of now, and received since the hold was last switched on, is ever held back, and none at all while nothing would move it: tabs off (or Jev off and no sender pinned), and no rule that moves mail out of the Inbox. While TypeSafe is down your rules, out-of-office and pins carry on; only Jev's own answers wait. The same goes for any other failure in Jev's part of a pass: your rules and out-of-office have already acted, and what was waiting for Jev is tried again on the next pass.

Jev learns from you:
- **It never moves mail you've put in a tab yourself**, Important included.
- **Your moves teach it.** When you move a message, or ask Zajel to, that's passed to Jev with that sender's next email.
- **Pinning** a sender, or a whole `@domain`, to a tab means Jev isn't asked again. A pin is yours, not Jev's: it acts whenever Inbox tabs are on for the account, **with Jev on, off or unreachable**, and nothing is sent anywhere for it. An Inbox with tabs and a pin holds new mail for the same few seconds, two minutes at most, so a pinned sender's mail lands in its tab without showing in Important first. A pin never overrules a tab you chose for a message yourself, and it acts on mail that arrives from then on: with Jev off it never reaches back over mail older than those two minutes.

Before switching it on, **Try Jev** shows where it would put your newest 200 Inbox emails, without moving anything. Afterwards, the mail already in your Inbox can be **sorted in the background**, with a cost estimate first.

**2. A second opinion on spam and phishing.** Jev runs beside Stalwart's filter, which keeps running.
- **Watch only** records Jev's verdict next to Stalwart's, with a report of where the two disagree. Nothing moves.
- **Active** moves mail Jev is at least 90% sure is spam or phishing to Junk. It warns from 60%, and never moves mail from your contacts or people you've written to, nor any mail when it couldn't check that. It also brings mail back out of Junk when Jev is very sure it's fine and the sender passed DMARC. A missing or errored DMARC result doesn't count as a pass.

**Rules are not Jev's.** A rule matches mail exactly and is run by the app's own rules engine, whether Jev is on, off or unreachable, and never picks an Inbox tab: "always put this sender in Updates" is a sender pin. Rules from earlier versions that relied on Jev or set a tab are converted when you upgrade (see [Upgrading](#upgrading)).

Jev is **off until you turn it on, account by account.** For a demo or development without a key, `JEV_MOCK=1` answers on the server and labels every answer as a mock, so a demo can never be mistaken for Jev. What is still planned is in [docs/jev-plan.md](docs/jev-plan.md).

### Calendar

![The week view with Work, Personal and Family calendars, and an event's details open](docs/screenshots/calendar.png)

- **Your CalDAV calendars**, discovered automatically (RFC 6764). Calendars on the same Stalwart server work out of the box.
- **Five views**: month, week, work week, 3-day and day. The app remembers the one you last used. There's a mini-month for jumping around, and a line marking the current time.
- **Several calendars**, each with its own colour, that you can show or hide. Create, rename and delete calendars from the sidebar.
- **Events**: create, edit and delete, recurring series included. Changes to a series ask whether you mean this event or all of them, and either way the series keeps the occurrences you skipped or moved.
- **Invitations.** Invites that arrive by email show as an RSVP card in the message, parsed straight from the attached calendar file. Your answer is saved to your calendar and sent to the organizer as a calendar reply. A change or cancellation of one meeting in a series updates just that meeting, and invitations from Outlook with a custom time zone keep the right time and their zone when you edit them.
- **Reminders and notifications** for upcoming events (up to a week ahead), and for events that are new or changed. All-day reminders follow your own midnight, and every open tab keeps them.
- **Keyboard shortcuts**:

  | Key | Action |
  | --- | --- |
  | <kbd>T</kbd> | Today |
  | <kbd>M</kbd> | Month view |
  | <kbd>W</kbd> | Week view |
  | <kbd>F</kbd> | Work week view |
  | <kbd>3</kbd> | 3-day view |
  | <kbd>D</kbd> | Day view |
  | <kbd>C</kbd> | New event |
  | <kbd>←</kbd> <kbd>→</kbd> | Previous / next |

- **Your week, your way.** The week can start on Saturday, Sunday or Monday.

![The month view in the light theme](docs/screenshots/calendar-month-light.png)

### Contacts

![Contacts: the list, contact lists in the sidebar, and Priya's card with email, phone, notes and lists](docs/screenshots/contacts.png)

- **Stored in Stalwart over JMAP**, so they stay in sync with your phone and any CardDAV client.
- **Contact lists** (JSContact groups), so you can keep teams, family or an offsite crew together. Add someone to a list straight from their card.
- **Details**: favourites, organisations, phone numbers and notes.
- **Compose email** from any contact.
- **Import** vCard and CSV exports from Apple and Google. A preview shows valid, duplicate and rejected rows before anything is written.
- **Loads with the page.** Contacts arrive server-rendered on a fresh load, stream in when you switch from another page, and are preloaded when you hover the rail.

### Make it yours

<p align="center"><img src="docs/screenshots/folder-icons.png" alt="Create folder: name, location, colour and an icon picker over the whole Lucide set" width="460"></p>

- **Folder and label icons.** Choose from the entire Lucide set, about 1,900 icons, searchable by name and keyword ("money" finds a banknote), with likely picks first. Icons show in the folder's colour everywhere it appears.
- **A palette of colours** for folders, labels, accounts and calendars.
- **Dark or light**, with comfortable or compact density.

  ![The inbox in the light theme](docs/screenshots/inbox-light.png)

- **Messages & composer**, one page:
  - list order for the Inbox, folders and Starred: newest, oldest, subject or sender
  - how long an open message waits before it's marked read
  - remote-image policy
  - automatic Trash emptying
  - the composer's default font and size, how often drafts save, and the Undo send window
  - **Signatures**, as many as you like, with a default for each address, and **Out of office**, each on a page of its own under it
- **Notifications** for new mail, plus new and updated events and event reminders. Push is per device: each phone or browser has its own switch, and the page lists the devices receiving push.
- **Accounts** has your name and photo above the mail accounts you've linked; drag the accounts into the order you want, and the first one opens when you sign in.
- **Backup & reset**: export your preferences as a file, import one, or reset them.
- **Search settings** from the top of the settings menu: type what you're looking for ("undo", "signatures") and go straight to the page it is on.
- **Nothing in Settings saves until you press Save.** Change what you want and a pill at the foot of the page offers **Save** and **Discard** (Ctrl+S or Cmd+S saves too); leaving with unsaved changes asks first. A theme you pick shows straight away and goes back if you don't save it. Actions still happen at once: adding or removing a pin, linking Telegram, signing out a device, importing.

### On your phone

<p align="center">
  <img src="docs/screenshots/mobile-inbox.png" alt="The inbox on a phone, with tabs and a bottom tab bar" width="30%">
  &nbsp;
  <img src="docs/screenshots/mobile-reading.png" alt="Reading a message on a phone" width="30%">
  &nbsp;
  <img src="docs/screenshots/mobile-calendar.png" alt="The day view on a phone" width="30%">
</p>

The same app, laid out for a small screen:
- a bottom tab bar for Mail, Calendar, Contacts and Settings
- folders in a drawer
- full-screen reading
- the **+** and Zajel buttons where your thumb is

It installs as a **Progressive Web App** with its own icon, and shows a friendly offline page when the connection drops.

---

## Security and privacy

Zajel Mail holds the keys to your mail, so security comes first.

**Signing in**
- **One master login** for the app, separate from your mail accounts' passwords. It's hashed with **scrypt** (N=2¹⁷, r=8, p=1).
- **Passkeys** (WebAuthn) for passwordless sign-in.
- **Two-step sign-in** with an authenticator app (TOTP), with ten one-time recovery codes. A passkey counts as both steps.
- **Fresh re-checks** before risky changes, such as linking Telegram, choosing the AI provider or the search endpoint.
- **Active sessions** are listed in Settings → Security, where you can sign them out.
- **Brute-force protection.** After 10 failed sign-ins in 15 minutes, sign-in locks for 15 minutes.
- **Session cookies** are `HttpOnly`, `Secure` and `SameSite=Strict`. A form may only be posted from the app's own address (`ORIGIN`), and the server refuses any write whose `Origin` is another site. The connector's token endpoints are the one exception: they are called by an app's servers and go by a code or a token, never by the cookie.
- **Links from other sites open signed in.** A browser leaves a Strict cookie off a page load another site started, so such a page load gets one reload from this site, which carries it. That applies to the app's pages only, which also send `Cross-Origin-Opener-Policy: same-origin` so the other site keeps no handle on the window; the API keeps Strict.

**Connected apps**
- **The connector is off** until you switch it on, which takes a fresh re-check. While it is off, its endpoints answer as if they weren't there.
- **An app is let in by OAuth 2.1** with PKCE. It can register itself, which gives it nothing; you approve it on a page in Zajel Mail, signed in and after a fresh re-check, so a stolen session cookie can't connect an app of its own. The page shows where your answer is sent, and the answer is only ever sent to an address the app registered (`https`, or this computer).
- **Tokens are stored as hashes.** An access token lasts an hour. A refresh token is used once; one that turns up again later ends the connection.
- **An app gets the accounts and the reach you chose,** read-only or organise-and-draft. No connected app can send, delete for good or change your calendar.

**Your mail credentials**
- **Linked mail-account passwords are encrypted at rest** with **AES-256-GCM**, using a key derived (HKDF) from `WEBMAIL_SECRET`.
- **Secrets never reach the browser.** AI, Jev and task-app tokens are read only in server-side modules.

**Reading mail safely**
- **Messages render in a sandboxed iframe** with scripts disabled.
- **A Content-Security-Policy on every page.** Only the app's own scripts run (inline ones need a per-request nonce), and pages load nothing from other origins. Nothing can frame the app.
- **The message frame has a stricter policy of its own.** Images may come only from the message's attachments and, when you allow remote images, the image proxy. Remote stylesheets, fonts, media, frames and form posts are refused, and `<link>` prefetches and meta refreshes are removed.
- **Remote images go through the server**, so trackers see your server, not your device. You choose when they load at all. While they're held back, the frame's policy refuses the proxy too, so a crafted message can't load them by another route.
- **Word attachments are sanitised** with DOMPurify before the preview shows them: no scripts or `javascript:` links, and only images embedded in the document.
- **One-click unsubscribe** only posts to the address in the message's own `List-Unsubscribe` header, and never to a private or local network address.
- **Spam and authentication signals** are visible: the spam score, authentication results and sender trust are shown, not hidden.

**AI that asks first**
- **Anything that leaves your account waits for your click.** Sending, drafts to other people, calendar changes, invitations and scheduled jobs are cards that name exactly what will happen.
- **What Zajel does on its own stays in your mailbox and can be undone.** Marking, filing, labelling, snoozing, drafts to you and reminders are logged in Settings → Assistant.

### Where your data goes

- **AI.** Email content goes only to the AI service you choose: Anthropic, OpenAI or your own Ollama endpoint. **Semantic search** sends mail text only to the Ollama you name for it: the endpoint is reached from the server, receives the text of every indexed message, and a redirect to another host is refused. OpenAI requests are sent with `store: false`, but OpenAI's abuse-monitoring logs keep API content for up to 30 days unless you have Zero Data Retention.
- **The connector.** With the connector on and an app connected, the mail and events that app asks for go to it: for Claude, to Anthropic, under the terms of your Claude account. Only the accounts you ticked are reachable, and nothing is sent until the app asks.
- **Jev.** Mail goes to TypeSafe only for accounts where you switch Jev on.
  - Each new email is sent **once**: the sender, To and Cc addresses, subject, the first 2,000 characters of the body as text with quoted replies removed, and the facts the app works out about it. With spam checks on, new mail also carries its authentication results, whether its Reply-To or display name points at another domain, up to five domains its body links to (read from its first 16 KB), and Stalwart's spam score and rule names. If the mail server refuses Jev's change, the email can be sent again on a later pass, up to five times.
  - Jev returns probabilities. The app keeps those and the facts; it **never stores the email text**.
  - "Try Jev" sends your newest 200 Inbox emails the same way, once, when you press it.
  - TypeSafe states it doesn't train on customer data. Its documentation doesn't state a retention period, and zero data retention is an enterprise option.
- **Remote images.** When they load, the server fetches them, so the sender's image host sees the server's address rather than yours. It can still tell the message was opened. Stylesheets and fonts a message links to are never loaded.
- **Tasks.** A task's title, description and due date go to the task app you chose, **only after you confirm**.
- **Calendar changes** go to your own CalDAV server, also only after you confirm.

The task adapter receives a `POST` body only after confirmation:

```json
{
  "source": "ai-jmap-webmail-client",
  "task": {
    "title": "Reply to Sam",
    "description": "Send the requested figures.",
    "dueDate": "2026-08-18"
  }
}
```

A task app API, an automation tool or an MCP-to-HTTP bridge can handle this contract directly.

**Found a vulnerability?** Please report it privately. [SECURITY.md](SECURITY.md) explains how.

---

## Installation

You need a **JMAP mail server**. Zajel Mail is developed and tested against **[Stalwart](https://stalw.art)**, which also serves CalDAV for calendars and JMAP for contacts.

### Quick start (development)

Requires **Node.js 22+**.

```sh
git clone https://github.com/odaiameera/zajel-mail.git
cd zajel-mail
npm ci
cp .env.example .env.local
openssl rand -base64 32
```

Put the generated value in `.env.local` as `WEBMAIL_SECRET`, and set `JMAP_BASE_URL` to your mail server. Then start the app:

```sh
npm run dev
```

Open `http://localhost:5173`. The first-run setup does two things:
1. You create your master login.
2. You link your first mail account. Its password is checked against the server, then stored encrypted.

### Docker (production)

```sh
cp docker-compose.example.yml docker-compose.yml
# fill in ORIGIN, JMAP_BASE_URL and WEBMAIL_SECRET, plus any optional services
docker compose up --build -d
```

The example binds to `127.0.0.1:3001`. Put it behind a TLS reverse proxy (Caddy, nginx or Traefik) for remote access, and set `ORIGIN` to the public URL. Attachments can be up to 25 MB, so let the proxy pass request bodies that large. nginx stops at 1 MB by default, so set `client_max_body_size 30m;` there. The example also sets `ADDRESS_HEADER=X-Forwarded-For` and `XFF_DEPTH=1`, so sign-in limits see each client's own address rather than the proxy's. Drop those two lines if nothing sits in front of the app, or anyone could pick the address they are counted under.

The SQLite database lives at `/data/ameera.db`, so mount a volume there. Back up `WEBMAIL_SECRET` with it: if you rotate the secret, you have to re-enter every linked account's mail password.

**Backups.** The database runs in SQLite's WAL mode, so copying `ameera.db` on its own can miss writes still in `ameera.db-wal`. Take backups with SQLite itself, which writes one consistent file:

```sh
docker compose exec webmail node -e "require('better-sqlite3')('/data/ameera.db').backup('/data/backup-' + new Date().toISOString().slice(0,10) + '.db')"
```

Or, with the `sqlite3` tool on the host: `sqlite3 /path/to/ameera.db ".backup '/path/to/ameera-backup.db'"`. Keep `WEBMAIL_SECRET` with the backup, since the linked mail passwords in it only decrypt with the secret they were saved under. To restore, stop the container, replace `ameera.db`, delete any `ameera.db-wal` and `ameera.db-shm` beside it, and start it again.

### Upgrading

Take a backup first, in one of two ways:
- With SQLite's own backup, as under **Backups** above. This works while the app runs.
- Or stop the app (`docker compose stop webmail`) and copy `ameera.db` together with the `ameera.db-wal` and `ameera.db-shm` files beside it, if they are there.

A copy of `ameera.db` alone, taken while the app runs, can miss recent changes.

Then pull the new version and start it:

```sh
git pull
docker compose up --build -d
```

The database is brought up to date as the app starts, in one go. Before it changes anything, the app logs one line naming the database file and saying how many migrations and one-time steps it is about to apply; see it with `docker compose logs webmail`. The app takes no backup of its own.

If the upgrade stops part-way, the app shows which step failed, on every page, and serves nothing else. What finished before that step is kept, and restarting the app retries from that step.

**Going back.** An earlier version cannot run on an upgraded database: it shows errors on every page. So going back always means restoring the backup: stop the app, put the backup in place of `ameera.db`, delete the `ameera.db-wal` and `ameera.db-shm` files left beside it, and start the earlier version. Anything changed after the upgrade is not carried back.

What changes for what you made in an earlier version:
- **A rule with a condition Jev judged** is switched off, not rewritten (without the condition it would act on more mail than you meant). It is listed under **Needs your attention** in Settings → Folders & labels with what it said: rewrite it with exact conditions and press **Save as exact rule**, or delete it.
- **A rule that set an Inbox tab.** One that only put one sender's mail in a tab, and was switched on, became a sender pin, and stays listed with a note until you press **Got it**. One that also moved the mail just lost the tab; one that also labelled or marked it keeps running, with a note. Any other is switched off and listed with the reason, with **Pin … to …** where it names a sender. Your own pins are never changed.
- **A rule that filed into several places** is now that many rules side by side, the extra ones noted. In order they do what it did, except that a message two rules move goes to the first rule's folder only. "Delete" is now **Trash**, "mark important" is **star**, and a rule whose folder or label is gone is kept, marked *target missing*.
- **Folder and label colours and icons** carry over, per mail account.
- **Out-of-office**, if it was switched on, stays off until you save it again, now that Zajel sends it itself (earlier versions left it to the mail server).

The old copy of your rules and colours stays in the database, unused, in case it is ever needed; [docs/organising-mail-plan.md](docs/organising-mail-plan.md) says how to remove it, and lists the checks worth making after upgrading.

### Installing with Jev

Jev is optional and off by default. Here's how to switch it on.

**1. Get a TypeSafe API key.** See [docs.typesafe.ai](https://docs.typesafe.ai/introduction/quickstart).

**2. Add it to the server's environment.** In `.env.local` for development, or the compose `environment:` block for production:

```yaml
environment:
  - TYPESAFE_API_KEY=<your TypeSafe API key>
  # Optional. Defaults to the pinned jev-1.13.0; thresholds are tuned per version.
  # - JEV_MODEL=jev-1.13.0
  # Optional. Route through a gateway such as LiteLLM.
  # - TYPESAFE_BASE_URL=https://gateway.example.com
```

**3. Restart the app**, then open **Settings → Inbox tabs**.

**4. Turn on Inbox tabs** for the account. The switch is per account.

**5. Press "Try it"** under *Try Jev on your last 200 emails*. You'll see where each message would go. Nothing is moved.

**6. Switch on "Let Jev read new mail"** for the account. Jev sorts mail that arrives from now on.

**7. Optional: sort what's already there.** *Sort the mail already in your Inbox* runs in the background, after showing a cost estimate.

**8. Optional: spam checks.** Start with **Watch only**, compare Jev's verdicts with Stalwart's in the report, and move to **Active** once you trust it.

**9. Teach it as you go.** Move mail between tabs, and pin senders or `@domains` to a tab.

> **No key yet?** Set `JEV_MOCK=1` to try the whole flow. Answers are worked out on your server from the same facts, nothing is sent to TypeSafe, and every answer is labelled as a mock.

### Setting up Zajel

Zajel is optional too, and hidden until an AI service is configured. Pick one of these. When several keys are set, Claude wins, then OpenAI, then Ollama, unless `AI_PROVIDER` names one (`claude` or `anthropic`, `openai`, `ollama`). A provider chosen in Settings → Assistant wins over both.

**Claude (the agent that acts):**

```yaml
environment:
  - ANTHROPIC_API_KEY=<your Anthropic API key>
  # Optional overrides; Settings → Assistant can also pick these.
  # - ANTHROPIC_MODEL=claude-opus-5-5
  # - ANTHROPIC_FAST_MODEL=claude-haiku-5-5
```

**OpenAI (GPT-5.6):**

```yaml
environment:
  - OPENAI_API_KEY=<your OpenAI API key>
  # Optional. Defaults to gpt-5.6-terra; gpt-5.6-luna is faster and cheaper.
  # - OPENAI_MODEL=gpt-5.6-luna
```

**Ollama, in the cloud or on your own hardware:**

```yaml
environment:
  - OLLAMA_URL=https://ollama.com        # or http://your-ollama-host:11434
  - OLLAMA_API_KEY=<only if your endpoint needs one>
  - OLLAMA_MODEL=<a tag your endpoint serves>
```

`OLLAMA_MODEL` has to name a tag your endpoint actually serves. Ollama Cloud uses `-cloud` tags; a bare library tag resolves only on a self-hosted endpoint that has pulled it. Settings → Assistant lists the models your endpoint or key offers, and **Check** sends the model a real request.

If a model request fails, the server log has an `[ai]` line with the provider's own explanation. That detail is kept out of the browser on purpose.

To let Zajel propose tasks (OpenAI and Ollama), configure any combination of Todoist, Linear, Notion or a generic task adapter (see [Configuration](#configuration)). When more than one is connected, the confirmation card lets you choose.

---

## Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `WEBMAIL_SECRET` | Yes | Encrypts linked mail-account passwords at rest. Use a stable random value of at least 32 characters. |
| `JMAP_BASE_URL` | Recommended | Default mail-server URL offered when linking an account. |
| `ORIGIN` | Production | Public URL used by SvelteKit's request-origin checks. |
| `ADDRESS_HEADER`, `XFF_DEPTH` | Behind a proxy | `X-Forwarded-For` and `1`, so sign-in limits count each client on its own instead of all of them as the proxy. The log warns (`ip_lockout_behind_proxy`) when a private address trips the limit without them. |
| `PORT`, `BODY_SIZE_LIMIT` | No | Read by SvelteKit's Node server. The Docker image sets `3001` and `30M`, so large attachments upload. |
| `DATABASE_PATH` | No | SQLite path. Defaults to `local-data/ameera.db`, or `/data/ameera.db` when `NODE_ENV` is `production`. |
| `NODE_ENV` | No | `production` picks the production database path. The Docker image sets it. |
| `ANTHROPIC_API_KEY` | AI only | Runs Zajel on Claude, as an agent that acts on your mailbox. |
| `ANTHROPIC_MODEL`, `ANTHROPIC_FAST_MODEL` | No | The agent and writing models. Default to Claude Opus 5.5 and Claude Haiku 5.5; Settings → Assistant can override them. |
| `ANTHROPIC_FALLBACK_MODEL` | No | Takes a turn when the agent model is rate-limited. Defaults to Claude Sonnet 5.5. Settings → Assistant → Check tests it when set. |
| `AI_PROVIDER` | No | `claude` (or `anthropic`), `openai` or `ollama`, when more than one key is set. Otherwise Claude wins, then OpenAI. Settings → Assistant overrides it. |
| `OPENAI_API_KEY` | AI only | Runs Zajel and event extraction on OpenAI. |
| `OPENAI_MODEL` | No | OpenAI model. Defaults to `gpt-5.6-terra`; `gpt-5.6-luna` is faster and cheaper. |
| `OLLAMA_URL` | AI only | Ollama-compatible endpoint. |
| `OLLAMA_API_KEY` | AI only | Bearer token, when the endpoint requires one. |
| `OLLAMA_MODEL` | AI only | Model tag the endpoint serves. Settings → Assistant lists them. |
| `EMBED_URL` | Semantic search only | Ollama on your own server that embeds mail for search, such as `http://host.docker.internal:11434`. Settings → Assistant can set or override it. Never falls back to `OLLAMA_URL`. |
| `EMBED_MODEL` | No | Embedding model. Defaults to `embeddinggemma-2:270m`; Settings → Assistant can override it. Changing it rebuilds the index. |
| `EMBED_QUERY_PREFIX`, `EMBED_DOCUMENT_PREFIX` | No | Retrieval prompts for a model Zajel has none built in for. |
| `TELEGRAM_BOT_TOKEN` | Telegram only | Zajel's bot, from @BotFather. Link your chat in Settings → Notifications. |
| `LOG_FILE` | No | Writes an event log, one JSON object per line and never mail content, for a monitor on the host. |
| `VAPID_SUBJECT` | No | Contact for Web Push, a `mailto:` or `https:` address. |
| `TYPESAFE_API_KEY` | Jev only | TypeSafe API key. Jev stays unavailable without it. |
| `JEV_MODEL` | No | Jev model version. Defaults to the pinned `jev-1.13.0`. |
| `TYPESAFE_BASE_URL` | No | Override the TypeSafe endpoint, for example to route through LiteLLM. |
| `JEV_MOCK` | No | Set to `1` to answer locally instead of calling TypeSafe, for demos and development. |
| `TODOIST_API_TOKEN` | Todoist only | Personal API token used to create confirmed tasks. |
| `TODOIST_PROJECT_ID` | No | Destination project; tasks go to the Todoist Inbox when it's unset. |
| `LINEAR_API_KEY` | Linear only | Personal API key used to create confirmed issues. |
| `LINEAR_TEAM_ID` | Linear only | UUID of the destination Linear team. |
| `LINEAR_PROJECT_ID` | No | Destination Linear project UUID. |
| `NOTION_API_TOKEN` | Notion only | Integration token with access to the destination data source. |
| `NOTION_DATA_SOURCE_ID` | Notion only | Data-source ID where confirmed tasks become pages. |
| `NOTION_DUE_PROPERTY` | No | Date-property name. Otherwise `Due`, `Due date` or `Deadline` is detected. |
| `TASK_ADAPTER_URL` | Task creation only | HTTP endpoint that accepts confirmed task proposals. |
| `TASK_ADAPTER_API_KEY` | No | Bearer token for the task adapter endpoint. |

Changing a model is a configuration change, not a code change. Set the variable and restart.

---

## Contributing

Contributions are very welcome: bug fixes, features, docs and design polish all count.

### Getting set up

1. **Fork and clone** the repository, then run `npm ci`.
2. **Copy `.env.example` to `.env.local`** and fill in `WEBMAIL_SECRET` and `JMAP_BASE_URL`.
3. **Use a test mail account.** The dev server talks to whatever JMAP account you link, so a throwaway account on your Stalwart server is the safe choice. It means you can't send, move or delete real mail by accident.
4. **Run `npm run dev`** and open `http://localhost:5173`.

Never commit `.env`, `.env.local`, `docker-compose.yml` or anything from `local-data/`. They hold secrets and personal data.

### Checks

Run these before opening a pull request. CI runs the same on every push and PR.

```sh
npm run lint      # ESLint
npm run check     # svelte-check + TypeScript
npm test          # Vitest: unit tests, ICS and CalDAV round trips, and every form posted through a dev server
npm run build     # production build
```

### Where things live

| Path | What's there |
| --- | --- |
| `src/lib/jmap/` | The typed JMAP client: mail, mailboxes, labels, contacts and identities. |
| `src/lib/server/` | Server-only code: auth and crypto, calendar (CalDAV, ICS, iMIP), Zajel (`ai/`, `agent/`), the connector for Claude (`connector/`), Jev (`jev/`), rules, scheduled send, reminders, avatars, SQLite (`db/`). |
| `src/lib/components/` | Svelte 5 components: the mail list and reader, composer, calendar, contacts, Zajel's panel and settings. |
| `src/lib/icons.ts` | The icon registry. Every icon is named by the job it does. |
| `src/routes/(app)/` | The app's pages: inbox, folders, search, calendar, contacts and settings. |
| `src/routes/api/` | JSON endpoints the pages call. |
| `src/routes/mcp/`, `src/routes/oauth/` | The connector: the MCP endpoint, and the sign-in an app goes through to use it. |
| `src/lib/server/db/migrations/` | Numbered SQL migrations. They run automatically at startup. |

### How we work

- **One focused change per pull request**, on its own branch off `main`. Keep design and UI polish in a separate PR from feature or logic changes, so each can be reviewed on its own terms.
- **Write commit messages that explain why**, not only what changed.
- **Add tests** for server logic, JMAP calls and anything with edge cases. Vitest and Testing Library are set up.
- **Follow the stack's idioms**: Svelte 5 runes (`$state`, `$derived`, `$effect`), Tailwind v4 utilities with the theme's CSS variables, and TypeScript throughout.
- **Use icons from the registry.** Go through `<Icon name="…" />` and `$lib/icons`, so a job never gets a second drawing and a drawing never takes on a second meaning.
- **Keep UI copy short.** Use labels and short titles. Don't add hint sentences, example placeholders or tags like "(default)". People know how to use mail.
- **Keep secrets on the server.** Anything that reads a token belongs in `src/lib/server/`.
- **Make the assistant propose, never act.** New Zajel abilities that change data must surface as a confirmation card.

### Reporting problems

Open an issue with steps to reproduce, what you expected and what happened. For **security issues, don't open a public issue**: use GitHub's private vulnerability reporting, as described in [SECURITY.md](SECURITY.md). Never include real credentials, API keys, private messages or database files in a report.

---

## Roadmap

This started as a mail client and is growing into a full personal workspace: a small set of well-integrated apps that share context, rather than a large set of shallow ones.

**Next: IMAP and POP3, including Gmail.** JMAP is the right protocol, but most mail lives behind IMAP.
- **Gmail first,** through IMAP and SMTP with Google sign-in, so a Gmail account can sit beside a Stalwart one.
- **IMAP** lets Zajel Mail front Dovecot, Cyrus or any provider without a JMAP endpoint. **POP3** covers accounts that offer nothing else, with a smaller feature set.
- **Not every feature will be the same on every server.** Sending scheduled mail from the mail server and JMAP's change tracking may be limited or handled by Zajel's own workers. Rules and auto-reply already run in Zajel itself rather than on the mail server, so they work the same everywhere. Each feature will say where it works.
- The mail layer already sits behind a typed client boundary, so this means adding a backend, not a rewrite.

**Then: Tasks and Notes.** Tasks is already stubbed in the app rail. Tasks and Notes will both be backed by a **dedicated local SQLite store, independent of Stalwart**. Mail, calendar and contacts belong to the mail server; personal notes and tasks don't, and forcing them through a mail protocol would constrain the data model for no benefit.
- **Tasks** becomes a first-class app, so Zajel's task proposals can land in the product. External adapters stay for people who live in Todoist or Linear.
- **Notes** are durable and searchable, and can be linked to mail threads, events and contacts.

**Then: a shared canvas.** With Notes and Tasks in place, Zajel can work across all five apps:
- turn a thread into a task with the message attached
- pull meeting notes into an event
- answer questions that span mail and notes

**Also planned**
- **Contacts**: contact photos, vCard export, and merging duplicates already in the address book.
- **Composer**: saved contacts and a server-side index of previous recipients in the autocomplete, with contacts ranked first.
- **Keyboard shortcuts in Mail**, with a reference page.
- **Packaging**: a published container image, so deploying is just `docker compose up`.

Nothing here has a date on it. This is a personal project built in the open, and the roadmap describes intent, not a commitment.

---

## License

[MIT](LICENSE)
