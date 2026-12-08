# ServAns Tickets

A private Discord ticket bot and staff dashboard for the ServAns community. It uses Discord's
**Components V2** containers for the ticket panel, so the panel is fully editable from the web
dashboard — no code changes, no restart.

- **Discord bot** (`bot/`) — ticket panel dropdown, private threads, website chat relay, welcome, transcripts.
- **Dashboard** (`src/`) — Discord OAuth login, ticket inbox, website conversations, transcripts, statistics, container editor.
- **Config** (MongoDB) — roles, ticket categories, panel and welcome containers, uploaded images and behaviour.
- **Secrets** (`.env`) — bot token, OAuth client secret and `MONGODB_URI` never touch the browser.

---

## Features

| Area | What you get |
| --- | --- |
| Ticket panel | One Components V2 container with text, sections, images and a category dropdown |
| Tickets | Private Discord threads, per-category staff/ping roles, open limit, claim, close |
| Website chat | Ticket owners and staff talk from the dashboard; the bot relays messages to Discord |
| Transcripts | Saved when a ticket closes, uploaded to Discord and browsable in the dashboard |
| Welcome | A Components V2 welcome container posted when a member joins |
| Dashboard | `/tickets` inbox for staff and “My tickets” for members |
| Statistics | `/tickets/stats` for admins/CEOs: volume, response times, categories, most handled |
| Audit log | `/audit` for admins/CEOs: every staff action, filterable and paginated |
| Container editor | `/editor` for admins/CEOs: panel channel, container blocks, image uploads, welcome |
| Config manager | `/config` for admins/CEOs: categories, tags, snippets, roles, channels and ticket behaviour |
| Changelog | `/changelog` for admins/CEOs: post regular or premium changelog containers and ping the matching role |
| Moderation | `/timeout`, `/purge`, `/chatmute`, `/warn`, `/kick`, `/ban`, `/tempban`, `/unban`, `/slowmode` and more with role-based access and audit entries |
| Access | Live Discord role checks; admins/CEOs everything, moderators handle tickets and moderation, members see their own |
| Storage | MongoDB for configuration, tickets, messages, transcripts and uploaded images |

---

## Quick start

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev               # dashboard on http://localhost:3000
npm run dev:bot           # bot + slash commands (second terminal)
```

Or start both at once:

```bash
npm run dev:all
```

Then open `http://localhost:3000`, sign in with Discord, and publish the panel from
**Container editor → Publish panel**.

### 1. Discord application

1. Open <https://discord.com/developers/applications> and create an application.
2. **Bot** → **Reset Token** → put it in `.env` as `DISCORD_TOKEN`.
3. **OAuth2** → copy the **Client ID** and **Client Secret** to `.env`.
4. **OAuth2 → Redirects** → add `http://localhost:3000/api/auth/discord/callback`
   (or `https://your-domain/api/auth/discord/callback` in production).
5. **OAuth2 → Scopes** — the dashboard only requests `identify`. Member roles are read with the
   bot token, so the bot must be in the server.
6. **Bot → Privileged Gateway Intents** — enable **Server Members Intent** (welcome container) and
   **Message Content Intent** (mirror staff replies from ticket threads). The bot also uses the
   `Guilds` and `Guild Messages` intents.
7. Invite the bot with the `bot` and `applications.commands` scopes and these permissions:
   Manage Channels, View Channels, Send Messages, **Create Private Threads**,
   **Send Messages in Threads**, Embed Links, Attach Files, Read Message History, Manage Messages.
   Administrator also works and is the simplest option.

### 2. `.env`

```ini
APP_URL=http://localhost:3000
SESSION_SECRET=<32+ random characters>
DISCORD_TOKEN=...
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
MONGODB_URI=mongodb+srv://user:password@cluster.mongodb.net
MONGODB_DB=servans_tickets
```

Generate a secret with `openssl rand -hex 32`. `SESSION_SECRET` signs login cookies.

The configuration, tickets, web conversation, transcripts and uploaded images all live in MongoDB.
On the first start the values in `config.json` are imported once as a seed; after that MongoDB is
the only source of truth and the dashboard writes to the database.

### 3. `config.json` (seed only)

The committed `config.json` is imported into MongoDB the first time the app reads the config.
After that, edit everything from the dashboard. Minimum values to have ready:

```jsonc
{
  "guildId": "YOUR_SERVER_ID",
  "tickets": {
    "panelChannelId": "CHANNEL_ID",
    "threadChannelId": "CHANNEL_ID",
    "transcriptChannelId": "CHANNEL_ID",
    "categories": [ /* ... */ ]
  }
}
```

Enable **Developer Mode** in Discord (User Settings → Advanced) so you can right-click and copy
IDs. The dashboard can also list the guild's channels and roles once `DISCORD_TOKEN` and
`guildId` are set.

### 4. Publish the panel

Open `/editor`, choose **Tickets**, pick the panel channel, adjust the container, then press
**Publish panel**. The bot posts the panel in that channel. Publishing again edits the same message,
so you do not create duplicates. Categories and server settings live in the separate `/config`
manager.

---

## Access model

The role IDs you provided are already in `config.json`:

| Role | ID | Rank | Access |
| --- | --- | --- | --- |
| CEO | `1577005712947683358` | 1 (highest) | Everything: tickets, statistics, changelog, container editor, config manager |
| Administrator | `1577028444393447594` | 2 | Everything: tickets, statistics, changelog, container editor, config manager |
| Discord Moderator | `1577027972211286036` | 3 | Tickets inbox; claims and closes tickets |
| Ticket access | `1577027972211286036` (same by default) | 4 | Extra roles that may open `/tickets` |

Staff hierarchy: **CEO > Administrator > Discord Moderator > Ticket access**. Higher-ranked staff can
step into, transfer or escalate a ticket claimed by lower-ranked staff.

- `/editor`, `/config`, `/changelog` and the statistics page are **admin + CEO only**.
- Staff (admins, CEOs, moderators and every role in `roles.ticketAccessRoleIds`) see every ticket.
- Any other signed-in server member sees **My tickets**: only the conversations they opened, and
  can reply to them from the website.
- Staff also get the **Transcripts** page listing every closed ticket.
- Opening `/` redirects admins and CEOs to `/editor`; everyone else goes to `/tickets`.
- Roles are refreshed from Discord on every request (30-second cache). Removing a role takes effect
  without signing out.
- A signed-in user with no allowed role still reaches their own ticket conversations; staff tools
  stay hidden.

Change the role lists under **Roles & access** in the config manager or in `config.json`.

### Premium priority

Add the premium/member role IDs to `roles.premiumRoleIds` under **Roles & access**. Tickets opened by
a member with one of those roles are tagged **premium priority** when they are created:

- The new-ticket announcement in Discord gets a **gold accent**, a `⭐ PREMIUM PRIORITY` line and a
  ⭐ in the thread title, so staff spot it immediately.
- On the website the ticket shows a gold **Premium** badge and a gold left edge in the Tickets list,
  floats above standard tickets, and shows **Premium priority** in the ticket header, details panel
  and transcript.
- Premium roles are separate from the staff hierarchy: they do not grant dashboard access or rank.
  The priority is captured when the ticket opens; changing the role later does not rewrite existing
  tickets.

---

## Tickets

- Users pick a category from the panel **dropdown**. The bot checks their open-ticket limit and
  creates a **private thread** in the configured thread channel. The opener is added to that thread.
- The **opener chats in the Discord thread**. Their messages are mirrored to the website and the
  transcript.
- **Staff reply from the website only.** Messages staff type in a ticket thread are removed and they
  are told to use the dashboard. Website messages are relayed into the thread as
  `**<username>:** <message>`.
- When a ticket opens, the bot pings the category roles in **New-ticket notifications** (or the
  transcript channel when that field is empty).
- Staff **claim** a ticket from the dashboard. Only the claimer is added to the private
  thread, so other staff cannot read it in Discord — they use the dashboard instead. The thread shows
  **“<username> has claimed the ticket!”**.
- The first staff website reply also claims an unclaimed ticket. After that, only the claimer may
  reply or close it; staff with a **strictly higher rank** (ticket access < moderator < administrator
  < CEO) can step in.
- **Release claim** unclaims the ticket, removes the former claimer from the thread and puts it back
  in the unclaimed queue. Claim, unclaim and transfer events are added to the website conversation
  timeline.
- **Transfer** hands a claimed ticket to another staff member. The new claimer is added to the
  private thread, the previous claimer is removed, and any pending close request is discarded.
- **Awaiting user** is a manual status toggled by the claimer (or higher-ranked staff). It shows an
  amber badge in the ticket list and detail page, updates the Discord ticket container, and is
  available as its own **Awaiting user** filter. **Mark active** clears it.
- **Call for help** adds another member to the private thread and pings them. Called members can
  reply to the ticket even though they are not the claimer. The call panel lists everyone currently
  called in, with a **Remove** button that takes them back out of the thread.
- **Escalate** hands a claimed ticket to a strictly higher-ranked staff member. The target becomes
  the new claimer, the old claimer loses thread access, and the thread announcement can include an
  escalation reason.
- **Request close** sends the opener a container with the reason and **Confirm close** / **Keep
  open** buttons. The ticket stays open until the opener confirms. The website conversation shows
  a pending close-request banner and timeline entries for the request, its acceptance or its denial.
- In the website chat box, **@** opens a member picker and **#** opens a channel picker. Selecting an
  entry inserts a real Discord mention, so the mentioned member is pinged in the thread. Arrow keys
  move through suggestions, Enter/Tab inserts and Escape closes the picker.
- Type **/** at the start of a line in the composer to open the **ticket command palette**. It lists
  every action the current user can take — claim, unclaim, transfer, escalate, awaiting user,
  add/remove a called-in helper, request close, close, insert a canned response and edit tags. The
  palette filters as you type, supports ↑/↓ + Enter, and runs the action or opens the matching
  member/reason/tag step inline.
- **Close ticket** / `/close` asks for confirmation. The bot saves an HTML transcript from the
  website conversation, uploads it to the transcript channel (if configured) and deletes the thread.
- Closed tickets leave the **Tickets** list and appear on **Transcripts** instead.
- The Tickets list can be filtered with **All**, **Unclaimed**, **Claimed**, **Awaiting user** and
  **Yours** (tickets you claimed as staff). Long lists are split into pages of 10.
- **Unread indicators** mark tickets with activity since you last opened them. The Tickets list shows
  a dot and **New** badge on those rows, and the sidebar shows the total open unread count.
- **Internal notes** let staff leave a private note on any ticket. Notes are never sent to Discord,
  hidden from the ticket opener, and shown in the staff transcript with an **INTERNAL** badge. A note
  does not claim the ticket or stop the first-response timer.
- Tags are multi-select: staff can attach up to eight to a ticket, and the Tickets list tag filter
  accepts multiple tags at once (a ticket matches any selected tag).
- **Canned responses** are saved replies managed in the config manager. Staff open **Canned
  responses** in the ticket composer and insert one into the message box, then edit before sending.
  The same entries power the public `/faq` command, so keep anything staff-only out of them.
- `maxOpenPerUser` limits how many open tickets one user can have.
- `allowUserClose` lets the ticket opener close their own ticket from the website.

Slash commands (registered in `guildId`):

| Command | Who | Purpose |
| --- | --- | --- |
| `/panel [channel]` | Admin/CEO | Publish the ticket panel |
| `/stats` | Admin/CEO | Ticket totals and most tickets handled |
| `/close` | Ticket staff (or opener if allowed) | Close the current ticket |
| `/ticket` | Ticket staff | Show status, claimer, tags and link for the current ticket |
| `/tickets` | Everyone | Link to the web ticket dashboard |
| `/faq [topic]` | Everyone | Read an FAQ entry made from the configured snippets |
| `/help` | Everyone | List every command |
| `/ping` | Everyone | Gateway latency and bot uptime |
| `/userinfo [member]` | Everyone | Account, join date, top role and roles |
| `/serverinfo` | Everyone | Server name, owner, age, member and channel counts |
| `/avatar [member]` | Everyone | Show a member avatar |
| `/roll [sides]` | Everyone | Roll a die (2–1000 sides) |
| `/coinflip` | Everyone | Flip a coin |
| `/timeout <member> <duration> [reason]` | Moderator+ | Time out a member for up to 28 days |
| `/purge <amount> [member] [reason]` | Admin/CEO | Delete up to 100 recent messages in the channel |
| `/chatmute <duration> [reason]` | Moderator+ | Mute the current channel for everyone; `0` unmutes it |
| `/warn <member> <reason>` | Moderator+ | Save a warning for a member |
| `/warnings [member]` | Moderator+ | Show a member's saved warnings |
| `/clearwarnings <member>` | Admin/CEO | Remove every saved warning from a member |
| `/kick <member> [reason]` | Admin/CEO | Kick a member from the server |
| `/softban <user> [reason] [delete_days]` | Admin/CEO | Ban then immediately unban a user to remove their messages |
| `/ban <user> [reason] [delete_days]` | Admin/CEO | Ban a member and optionally delete up to 7 days of messages |
| `/tempban <user> <duration> [reason] [delete_days]` | Admin/CEO | Ban a member and unban them automatically |
| `/unban <user_id> [reason]` | Admin/CEO | Remove a ban |
| `/slowmode <seconds> [channel] [reason]` | Moderator+ | Set or disable channel slowmode |
| `/nickname <member> [nickname] [reason]` | Moderator+ | Change or reset a member's nickname |

Durations accept `30s`, `10m`, `1h30m`, `2d` or `1w`. Timeouts use Discord's native timeout and are
capped at 28 days; chat mutes and temporary bans can last up to 365 days. A chat mute denies
**Send Messages** and reactions for `@everyone` in the current channel, then restores the previous
`@everyone` overwrite when it expires. Use `/chatmute duration:0` to lift it early. Temporary bans
store their expiry in the ban reason, and channel mutes are saved to MongoDB (or
`data/channel-mutes.json` when MongoDB is off), so both re-schedule after a restart. Warnings are
saved in the `warnings` MongoDB collection (or `data/warnings.json`) and are not cleared by kicks or
bans. The bot needs **Moderate Members**, **Manage Messages**, **Manage Channels**, **Kick Members**,
**Ban Members** and/or **Manage Nicknames** depending on the command, and its highest role must sit
above the member it is acting on.

### Welcome container

Enable **Welcome** in the editor, choose a channel and build the container. Placeholders:
`{user}`, `{username}`, `{displayName}`, `{server}`, `{memberCount}`. The bot sends it when a member
joins, so **Server Members Intent** must be enabled in the Discord developer portal.

### Transcripts

`/transcripts` lists every closed ticket with a saved transcript, including who claimed it, its tags
and the close reason. The list is paginated (15 per page) and only that page is fetched from the
database. Open one to read it in the dashboard or download the HTML. The opener can also download
their own ticket transcript; internal staff notes are removed from that copy. Transcripts are rebuilt
from the stored conversation on view, so older tickets pick up newly added metadata like tags.

### Audit log

`/audit` is a site-wide trail of staff actions, visible to administrators and CEOs. It records who
did what and when: ticket claims, claim releases, transfers, escalations, called-in helpers and
their removal, awaiting-user toggles, tag changes, close requests and closes, configuration saves,
container publishes/sends, changelogs, and moderation actions (timeouts, purges, chat mutes, bans and
temporary bans). Entries are written to the `audit_log` collection in
MongoDB (or the local JSON store), are filterable by action and free-text search, and are paginated
25 per page. Ticket actions link straight to the conversation. Audit writes never block the action
they describe — a logging failure is reported to the server console only.

---

## Container editor

`/editor` has three container tabs:

- **Create** — build a freeform one-off container with the same block types, choose a channel and
  press **Send container**. The draft is saved with the configuration, but it never changes the
  ticket panel. **Export .json** downloads the container, and **Import .json** replaces the draft
  with a previously exported file (the file is validated and capped at 20 blocks).
- **Tickets** — choose the panel channel, accent colour and an ordered list of blocks:
  - **Text display** — markdown (`## heading`, `**bold**`, `` `code` ``).
  - **Section** — text plus an uploaded picture or image URL.
  - **Separator** — small/large spacing, optional divider line.
  - **Media gallery** — up to 10 uploaded pictures or image URLs with alt text.
  - **Ticket dropdown** — which categories appear, or leave empty to include all.
  - **Button** — a standalone button that either opens a ticket in a chosen category or
    links to a URL.
  **Publish panel** saves and sends (or edits) the ticket message.
- **Welcome** — enable the join message, choose its channel, accent and blocks.

Images are uploaded from the editor and stored in MongoDB, so they work on Vercel and stay available
to Discord. The live preview mirrors Discord's Components V2 layout. Press **Save** (`Ctrl/Cmd + S`)
to store the configuration in MongoDB.

## Changelog

`/changelog` posts release notes without touching the ticket panel:

- Under **Destinations**, choose the **Changelogs** channel and its ping roles, plus the
  **Premium changelogs** channel and its ping roles. Save once; both are stored in the configuration.
- Pick **Changelogs** or **Premium**, choose the date, then add entries and label each one
  **Added**, **Updated**, **Improved**, **Fixed** or **Removed**.
- **Send** posts a single Components V2 container to the matching channel. The heading includes the
  date and entries are grouped by kind. When the type has ping roles, they are mentioned inside the
  container with mentions restricted to those roles.
- Only admins and CEOs can open the page and send changelogs.

## Config manager

`/config` holds everything that is not part of the container itself:

- **General** — guild ID, transcript channel, new-ticket notification channel, default thread
  channel, channel name template, open-ticket limit, user-close setting.
- **Categories** — label, slug, emoji, thread channel, ping roles, extra staff roles and welcome text.
- **Tags** — premade ticket tags with a label, id and colour. Staff attach up to eight of these to a
  ticket; tags show in the Tickets list and on the ticket page, and the list can be filtered by one
  or more tags.
- **Snippets** — canned responses with a label and message body. Staff insert them from the ticket
  composer; the text is editable before sending.
- **Roles & access** — the four role lists.

Both pages read and write the same MongoDB configuration, so saving in one is immediately visible in
the other.

Discord limits a message to 40 total components; keep the block/category count sensible.

---

## Storage

MongoDB stores everything: configuration, tickets, counters, website messages, transcripts and
uploaded container images. Collections used: `config`, `tickets`, `counters`, `ticket_messages`,
`transcripts` and `uploads`.

If `MONGODB_URI` is empty (local development only), the app falls back to `config.json` and a local
JSON store in `data/` with HTML transcripts and uploaded files. Production and Vercel deployments
must use MongoDB.

---

## Docker

```bash
cp .env.example .env
docker compose up -d --build
```

Compose runs two services from the same image:

- `web` — Next.js dashboard on port 3000, writable `config.json` and `data/` volume.
- `bot` — the Discord gateway process, read-only `config.json` and the same `data/` volume.

Put your real `config.json` next to `docker-compose.yml` before starting. If you use MongoDB,
add `MONGODB_URI` to `.env` and point it at a reachable database.

---

## Vercel

The dashboard runs on Vercel as a standard Next.js app; `vercel.json` is included.

1. Import the repository in Vercel (framework: **Next.js**).
2. Add these environment variables in **Project → Settings → Environment Variables**:
   `APP_URL`, `SESSION_SECRET`, `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`,
   `DISCORD_CLIENT_SECRET` and `MONGODB_URI` (optionally `MONGODB_DB`).
3. Add `https://<your-project>.vercel.app/api/auth/discord/callback` to the Discord OAuth
   redirects, and set `APP_URL` to the same origin.
4. The Discord gateway bot **cannot** run on Vercel serverless functions. Host `npm run bot` on a
   VPS, Railway, Fly.io or Docker, using the same `MONGODB_URI` so both processes share config,
   tickets and messages.
5. Vercel functions have a read-only, ephemeral filesystem, so MongoDB is required. It also backs
   the editor, image uploads, ticket conversations and transcripts.
6. The first request imports `config.json` into MongoDB once. After that, edit the panel, welcome
   container, categories and roles from the dashboard.

### SparkedHost / Pterodactyl-style bot hosts

The bot can run on a Node.js bot host while Vercel keeps serving the dashboard:

1. Create a **Discord Bot Hosting** service with the **Node.js 12-26 & TypeScript** runtime.
2. In **Startup → Git**, use `https://github.com/ServAns-development/ServAns-discord-bot.git`,
   branch `main`, your GitHub username and a personal access token (Contents: Read).
3. Empty the **File Manager**, then **Settings → Reinstall server** to pull the repository.
4. Set the main/startup file to **`start-bot.js`** (it registers `tsx` and starts `bot/index.ts`).
5. Add `DISCORD_TOKEN`, `MONGODB_URI`, `MONGODB_DB` and `APP_URL` as panel variables, using the
   **same `MONGODB_URI`** as Vercel.
6. Enable **Server Members** and **Message Content** intents in the Discord developer portal.

If dependencies are not installed automatically, set **Node Packages** to
`discord.js mongodb tsx`. The Git pull is manual: repeat step 3 after pushing changes.

---

## Production notes

- Run behind HTTPS and set `APP_URL=https://your-domain` so cookies are marked secure.
- Add `https://your-domain/api/auth/discord/callback` to the Discord OAuth redirects.
- Keep `.env` out of git (already ignored). `config.json` contains no secrets and is safe to commit.
- The editor API requires admin/CEO access; the bot token never reaches the client.
- If the bot cannot delete channels, put its role above the ticket channels and grant **Manage
  Channels** in the relevant category.

---

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Next.js dashboard |
| `npm run dev:bot` | Bot with reload |
| `npm run dev:all` | Dashboard and bot together |
| `npm run bot` | Bot (production) |
| `npm run build` | Build the dashboard |
| `npm start` | Serve the built dashboard |
| `npm run typecheck` | TypeScript check |

---

## Project layout

```
bot/index.ts              Discord gateway, dropdown, buttons, welcome, chat mirroring
bot/moderation.ts         Slash commands, durations, temporary bans and chat mutes
shared/types.ts           Config, ticket, message and stats types
shared/config.ts          MongoDB configuration read/write (config.json seed fallback)
shared/mongo.ts           Shared MongoClient
shared/access.ts          Role → access rules
shared/store.ts           MongoDB ticket + message store (local JSON fallback)
shared/uploads.ts         Image uploads in MongoDB (file fallback)
shared/discord.ts         REST client used by the bot and dashboard
shared/panel.ts           Components V2 panel, welcome and ticket renderers
shared/tickets.ts         Open, claim, close, web messages, transcripts, publish panel
shared/stats.ts           Statistics and “most tickets handled”
shared/transcript.ts      Styled HTML transcripts
src/app/                  Dashboard routes (/tickets, /transcripts, /changelog, /editor, /config, OAuth, APIs)
src/components/editor/    Container, welcome, category and role editors
config.json               Seed values, imported into MongoDB on first read
.env                      Secrets (not committed)
data/                     Local fallback store (not committed)
```

---

## Troubleshooting

**“Discord is not configured” on the login page.** One of `DISCORD_CLIENT_ID`,
`DISCORD_CLIENT_SECRET`, `DISCORD_TOKEN` is missing, or `guildId` is empty in `config.json`.

**Bot starts but says guildId is missing.** Set `guildId` in config.json or the editor.

**No channels/roles in the editor.** The bot token is missing/invalid or the bot is not in the
server. You can still paste channel and role IDs manually.

**Publishing fails with 403.** Give the bot View Channel, Send Messages and Embed Links in the
panel channel. For tickets it also needs Create Private Threads and Send Messages in Threads.

**Ticket thread creation is denied.** Choose a text channel in **General → Default thread channel**
and make sure the bot can create private threads there. If the server cannot use private threads,
the bot falls back to a public thread and logs a warning.

**Welcome never appears / the bot crashes on start.** Enable **Server Members Intent** and
**Message Content Intent** under Bot → Privileged Gateway Intents in the Discord developer portal.

**Image uploads fail.** Set `MONGODB_URI`. Uploads are stored in MongoDB because Vercel and other
serverless hosts have a read-only filesystem.

**I changed roles but access did not change.** Role checks are cached for 30 seconds. Reload after
that, or sign out and back in.
