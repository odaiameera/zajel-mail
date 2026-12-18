<p align="center">
  <img src="docs/branding/banner.png" width="100%" alt="Zajel Mail — Self-hosted mail, calendar and contacts">
</p>

<p align="center">
  <strong><a href="#installation">Get started</a></strong> &nbsp; · &nbsp;
  <a href="docs/guide.md">Product guide</a> &nbsp; · &nbsp;
  <a href="#security-and-privacy">Privacy</a> &nbsp; · &nbsp;
  <a href="#configuration">Configuration</a> &nbsp; · &nbsp;
  <a href="#roadmap">Roadmap</a>
</p>

**Zajel Mail** brings your [Stalwart](https://stalw.art) accounts into one workspace. Read a conversation, check the calendar and schedule a reply from the same browser tab. Your server handles delivery, even after you close your laptop.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/conversation.jpg">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/light.jpg">
  <img src="docs/screenshots/conversation.jpg" width="100%" alt="Zajel Mail with folders on the left, a bilingual inbox in the centre and a three-message conversation open on the right">
</picture>

<p align="center">
  <sub>Captured in Zajel with fictional mail &nbsp; · &nbsp; <a href="docs/screenshots/light.jpg">Light</a> &nbsp; / &nbsp; <a href="docs/screenshots/conversation.jpg">Dark</a> &nbsp; · &nbsp; <a href="docs/screenshots/appearance.jpg">Customise your inbox</a></sub>
</p>

## A quieter inbox

**Sort mail by sender.** Pin a publication to Newsletters or a courier to Updates. Each new message appears in the right tab and stays in your Inbox on the server. Tabs and pins work without an AI provider.

**Find a file by sender.** Press <kbd>/</kbd> and try `from:daniel has:attachment`. Edit the filters individually or use the [search menu](docs/screenshots/search.jpg) to jump to a folder, a new message or your calendar.

**Write while you read.** Float a reply over the original thread, write in an empty reading pane or switch to Focus. Choose **Send later** for tomorrow morning or pick an exact time.

![A reply in the floating composer with the Send later menu open](docs/screenshots/compose.jpg)

## Calendar and contacts

Accept a [calendar invitation](docs/guide.md#calendar) from the message itself. See work and personal calendars together, set reminders and choose when your week starts. Import [contacts](docs/guide.md#contacts) from Apple or Google with a preview of every row before you save.

## On your phone

Install Zajel as a web app. Open a message full screen, read Arabic and English in the same email, and pick up a conversation with earlier replies folded away.

<p align="center">
  <img src="docs/screenshots/phone-inbox.jpg" width="30%" alt="Mobile inbox with unread indicators, category counts and bottom navigation">
  &nbsp;
  <img src="docs/screenshots/phone-reader.jpg" width="30%" alt="A flight confirmation with Arabic and English paragraphs flowing in opposite directions">
  &nbsp;
  <img src="docs/screenshots/phone-thread.jpg" width="30%" alt="A conversation on a phone with earlier replies folded above the latest message">
</p>

## Ask Zajel

*“Which messages still need a reply?”* &nbsp; *“What’s on my calendar tomorrow?”*

Connect **Claude**, **OpenAI** or **Ollama** for summaries and drafts. With Claude or OpenAI, Zajel can also search contacts, file, label and snooze mail, chat on Telegram and run scheduled jobs. Those actions can take effect immediately. Sending a reply or changing a calendar event requires confirmation.

[Assistant setup](docs/guide.md#setting-up-zajel) &nbsp; · &nbsp; [Claude via MCP](docs/guide.md#connect-claude) &nbsp; · &nbsp; [Automatic sorting with Jev](docs/guide.md#jev-an-inbox-that-sorts-itself)

## Installation

Zajel is a **webmail client**. Bring an existing mail account on a JMAP server. Development and testing use **Stalwart**, with JMAP for mail and contacts and CalDAV for calendars. A single Zajel login can link several accounts. No AI key is required.

### Docker (production)

With Git, Docker Compose and OpenSSL installed, clone the repository and generate a secret.

```sh
git clone https://github.com/odaiameera/zajel-mail.git
cd zajel-mail
cp docker-compose.example.yml docker-compose.yml
openssl rand -base64 32
```

Edit the three values in `docker-compose.yml` before starting the container.

| Setting | What to enter |
| --- | --- |
| `ORIGIN` | The public HTTPS address of **Zajel**, e.g. `https://webmail.example.com` |
| `JMAP_BASE_URL` | The base URL of **Stalwart**, e.g. `https://mail.example.com` |
| `WEBMAIL_SECRET` | The generated value. Back it up securely. You’ll need it to restore linked accounts. |

```sh
docker compose up --build -d
```

The example listens on `127.0.0.1:3001`. Keep access private while you [set up the TLS reverse proxy](docs/guide.md#docker-production) and create your master login. Then link your first mailbox.

**Already running Zajel?** [Back up the database before upgrading](docs/guide.md#upgrading). Database migrations run on startup.

### Quick start (development)

Use **Node.js 22+** and a test mailbox. From the cloned repository, run the following commands.

```sh
npm ci
cp .env.example .env.local
openssl rand -base64 32
```

Set `WEBMAIL_SECRET` to the generated value and `JMAP_BASE_URL` to your server in `.env.local`. Run `npm run dev` and open [localhost:5173](http://localhost:5173).

## Security and privacy

Mail, calendars and contacts live on your server. Zajel uses SQLite for app state and encrypts linked mailbox passwords at rest. You can protect your login with passkeys or an authenticator app.

Optional features have different data paths. **Ask Zajel** sends relevant context to your chosen provider. **Intelligent search** sends the text of every indexed message to the Ollama endpoint you configure for embeddings. **Jev** sends message details and excerpts to TypeSafe when you use live sorting or confirm a live preview.

[Where your data goes](docs/guide.md#where-your-data-goes) &nbsp; · &nbsp; [Security controls](docs/guide.md#security-and-privacy) &nbsp; · &nbsp; [Report a vulnerability privately](SECURITY.md)

## Configuration

Start with the [Compose example](docker-compose.example.yml) or [development environment](.env.example). Restart Zajel after changing environment variables.

<details>
<summary><strong>All environment variables</strong></summary>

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
| `ANTHROPIC_MODEL`, `ANTHROPIC_FAST_MODEL` | No | The agent and writing models. Default to Claude Opus 5.5 and Claude Haiku 5.5. Settings → Ask Zajel can override them. |
| `ANTHROPIC_FALLBACK_MODEL` | No | Takes a turn when the agent model is rate-limited. Defaults to Claude Sonnet 5.5. Settings → Ask Zajel → Check tests it when set. |
| `AI_PROVIDER` | No | `claude` (or `anthropic`), `openai` or `ollama`, when more than one key is set. Settings → Ask Zajel takes precedence. An unavailable selection disables AI. Without a selection the order is Claude, OpenAI, Ollama. |
| `OPENAI_API_KEY` | AI only | Runs Zajel and event extraction on OpenAI. |
| `OPENAI_MODEL` | No | Shared default for both roles. Defaults to `gpt-5.6-terra`. |
| `OPENAI_AGENT_MODEL`, `OPENAI_WRITER_MODEL` | No | Override the shared default for native tool calls and writing respectively. Settings → Ask Zajel takes precedence. |
| `OPENAI_REASONING_EFFORT` | No | Agent reasoning on supported models. Choose `low` (default), `medium` or `high`. |
| `OLLAMA_URL` | AI only | Ollama-compatible endpoint. |
| `OLLAMA_API_KEY` | AI only | Bearer token, when the endpoint requires one. |
| `OLLAMA_MODEL` | AI only | Model tag the endpoint serves. Settings → Ask Zajel lists them. |
| `EMBED_URL` | Semantic search only | Ollama on your own server that embeds mail for search, such as `http://host.docker.internal:11434`. Settings → Ask Zajel can set or override it. Never falls back to `OLLAMA_URL`. |
| `EMBED_MODEL` | No | Embedding model. Defaults to `embeddinggemma-2:270m`. Settings → Ask Zajel can override it. Changing it rebuilds the index. |
| `EMBED_QUERY_PREFIX`, `EMBED_DOCUMENT_PREFIX` | No | Retrieval prompts for a model Zajel has none built in for. |
| `TELEGRAM_BOT_TOKEN` | Telegram only | Zajel's bot, from @BotFather. Link your chat in Settings → Notifications. |
| `LOG_FILE` | No | Writes an event log, one JSON object per line and never mail content, for a monitor on the host. |
| `VAPID_SUBJECT` | No | Contact for Web Push, a `mailto:` or `https:` address. |
| `TYPESAFE_API_KEY` | Jev only | TypeSafe API key. Jev stays unavailable without it. |
| `JEV_MODEL` | No | Jev model version. Defaults to the pinned `jev-1.13.0`. |
| `TYPESAFE_BASE_URL` | No | Override the TypeSafe endpoint, for example to route through LiteLLM. |
| `JEV_MOCK` | No | Set to `1` to answer locally instead of calling TypeSafe, for demos and development. |
| `TODOIST_API_TOKEN` | Todoist only | Personal API token used to create confirmed tasks. |
| `TODOIST_PROJECT_ID` | No | Destination project. Tasks go to the Todoist Inbox when it's unset. |
| `LINEAR_API_KEY` | Linear only | Personal API key used to create confirmed issues. |
| `LINEAR_TEAM_ID` | Linear only | UUID of the destination Linear team. |
| `LINEAR_PROJECT_ID` | No | Destination Linear project UUID. |
| `NOTION_API_TOKEN` | Notion only | Integration token with access to the destination data source. |
| `NOTION_DATA_SOURCE_ID` | Notion only | Data-source ID where confirmed tasks become pages. |
| `NOTION_DUE_PROPERTY` | No | Date-property name. Otherwise `Due`, `Due date` or `Deadline` is detected. |
| `TASK_ADAPTER_URL` | Task creation only | HTTP endpoint that accepts confirmed task proposals. |
| `TASK_ADAPTER_API_KEY` | No | Bearer token for the task adapter endpoint. |

</details>

---

## Roadmap

IMAP and POP3 support, Gmail sign-in, Tasks and Notes are [planned work](docs/guide.md#roadmap). Today, you need a JMAP account.

## Contributing

Zajel is built with SvelteKit, Svelte 5, TypeScript and SQLite. [Set up a development copy and run the checks](docs/guide.md#contributing), or [report a bug](https://github.com/odaiameera/zajel-mail/issues) with reproduction steps and fictional examples.

## License

[MIT](LICENSE) &nbsp; · &nbsp; Formerly *ameera*.

<p align="center">
  <img src="docs/screenshots/zajel-logo.png" width="62" alt=""><br>
  <sub>زاجل &nbsp; · &nbsp; Named for the carrier pigeon. <a href="docs/branding/ICON.md">The story behind the icon</a></sub>
</p>
