# ServAns Tickets

A private Discord ticket bot and staff dashboard for the ServAns community. It uses Discord's
**Components V2** containers for the ticket panel, so the panel is fully editable from the web
dashboard — no code changes, no restart.

- **Discord bot** (`bot/`) — ticket panel buttons, private channels, claim/close, transcripts.
- **Dashboard** (`src/`) — Discord OAuth login, ticket inbox, statistics, container editor.
- **Config** (`config.json`) — roles, ticket categories, channels, panel blocks and behaviour.
- **Secrets** (`.env`) — bot token and OAuth client secret never touch the browser or config.

---

## Features

| Area | What you get |
| --- | --- |
| Ticket panel | One Components V2 container, built from text, sections, separators, galleries and ticket buttons |
| Tickets | Private channels, per-category staff/ping roles, open limit per user, claim, close |
| Transcripts | Styled HTML transcripts stored and uploaded to a transcript channel, downloadable from the dashboard |
| Dashboard | `/tickets` inbox with search, filters, categories and claim state |
| Statistics | `/tickets/stats` for admins/CEOs: volume, response times, categories, most tickets handled |
| Editor | `/editor` for admins/CEOs: live Discord-style preview, categories, roles, channels |
| Access | Live role checks against Discord; admins/CEOs have everything, moderators handle tickets |
| Storage | Local JSON store by default (safe for web + bot), optional MongoDB |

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
6. **Bot → Privileged Gateway Intents** — none are required. The bot only uses the `Guilds`
   intent.
7. Invite the bot with the `bot` and `applications.commands` scopes and these permissions:
   Manage Channels, View Channels, Send Messages, Embed Links, Attach Files, Read Message History,
   Manage Messages. Administrator also works and is the simplest option.

### 2. `.env`

```ini
APP_URL=http://localhost:3000
SESSION_SECRET=<32+ random characters>
DISCORD_TOKEN=...
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
```

Generate a secret with `openssl rand -hex 32`. `SESSION_SECRET` signs login cookies.

### 3. `config.json`

Everything except the token and client secret lives here. You can edit it by hand or use the
dashboard. Minimum setup:

```jsonc
{
  "guildId": "YOUR_SERVER_ID",
  "tickets": {
    "panelChannelId": "CHANNEL_ID",
    "transcriptChannelId": "CHANNEL_ID",
    "defaultChannelCategoryId": "CATEGORY_ID",
    "categories": [ /* ... */ ]
  }
}
```

Enable **Developer Mode** in Discord (User Settings → Advanced) so you can right-click and copy
IDs. The dashboard can also list the guild's channels and roles once `DISCORD_TOKEN` and
`guildId` are set.

### 4. Publish the panel

Open `/editor`, adjust the container and categories, then press **Publish panel**. The bot posts
the panel in the configured panel channel. Re-publishing posts a new message; delete the old one in
Discord if you want to keep the channel tidy.

---

## Access model

The role IDs you provided are already in `config.json`:

| Role | ID | Access |
| --- | --- | --- |
| Administrator | `1577028444393447594` | Everything: tickets, statistics, container editor |
| CEO | `1577005712947683358` | Everything: tickets, statistics, container editor |
| Discord Moderator | `1577027972211286036` | Tickets inbox; claims and closes tickets |
| Ticket access | `1577027972211286036` (same by default) | Extra roles that may open `/tickets` |

- `/editor` and the statistics page are **admin + CEO only**.
- `/tickets` is available to admins, CEOs, moderators and every role in
  `roles.ticketAccessRoleIds`.
- Opening `/` redirects admins and CEOs to `/editor`; everyone else goes to `/tickets`.
- Roles are refreshed from Discord on every request (30-second cache). Removing a role takes effect
  without signing out.
- A signed-in user with no allowed role sees a clear “No dashboard access” page.

Change the four role lists under **Roles & access** in the editor or in `config.json`.

---

## Tickets

- Users click a category button on the panel. The bot checks their open-ticket limit, creates a
  private channel in the category's Discord category and pings the configured roles.
- Staff press **Claim ticket** or run `/claim` inside the channel. The claim is stored and shown on
  the ticket message and dashboard.
- **Close ticket** / `/close` asks for confirmation. The bot captures the last 1,000 messages,
  stores an HTML transcript, uploads it to the transcript channel (if configured) and deletes the
  channel.
- `maxOpenPerUser` limits how many open tickets one user can have.
- `allowUserClose` lets the ticket opener close their own ticket.

Slash commands (registered in `guildId`):

| Command | Who | Purpose |
| --- | --- | --- |
| `/panel [channel]` | Admin/CEO | Publish the ticket panel |
| `/stats` | Admin/CEO | Ticket totals and most tickets handled |
| `/claim` | Ticket staff | Claim the current ticket |
| `/close` | Ticket staff (or opener if allowed) | Close the current ticket |

---

## Container editor

`/editor` is a visual editor for Discord Components V2:

- **Container** — accent colour and an ordered list of blocks:
  - **Text display** — markdown (`## heading`, `**bold**`, `` `code` ``).
  - **Section** — text plus an optional thumbnail.
  - **Separator** — small/large spacing, optional divider line.
  - **Media gallery** — up to 10 images with alt text.
  - **Ticket buttons** — choose which categories appear, or leave empty to include all.
- **Categories** — label, slug, emoji, button style, Discord channel category, ping roles, extra
  staff roles and welcome text.
- **General** — guild ID, panel channel, transcript channel, default category, channel name
  template, open-ticket limit, user-close setting.
- **Roles & access** — the four role lists.

The live preview mirrors Discord's Components V2 layout. Press **Save** (`Ctrl/Cmd + S`) to write
`config.json`, or **Publish panel** to save and post a new panel message.

Discord limits a message to 40 total components; keep the block/category count sensible.

---

## Storage

By default tickets are stored in `data/tickets.json` with HTML transcripts in
`data/transcripts/`. A small lock file makes this safe for the dashboard and bot running as
separate processes. Back up the `data/` folder.

For multi-instance deployments, set `MONGODB_URI` (and optionally `MONGODB_DB`) and both processes
will use MongoDB collections `tickets`, `counters` and `transcripts` instead.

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
   VPS, Railway, Fly.io or Docker, using the same `MONGODB_URI` so both processes share tickets.
5. Vercel functions have a read-only, ephemeral filesystem. Use MongoDB for storage — the local
   JSON store only works on a writable host such as Docker or a VPS.
6. `config.json` is read-only in the deployment, so dashboard **Save** / **Publish** cannot write
   it there. Edit `config.json` in the repo and redeploy (or run the dashboard on Docker/VPS) when
   you need to change the panel or categories.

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
bot/index.ts              Discord gateway, buttons, slash commands
shared/types.ts           Config, ticket and stats types
shared/config.ts          config.json read/write + normalisation
shared/access.ts          Role → access rules
shared/store.ts           Local JSON store (with cross-process lock) or MongoDB
shared/discord.ts         REST client used by the bot and dashboard
shared/panel.ts           Components V2 panel + ticket message renderer
shared/tickets.ts         Open, claim, close, transcripts, publish panel
shared/stats.ts           Statistics and “most tickets handled”
shared/transcript.ts      Styled HTML transcripts
src/app/                  Dashboard routes (/tickets, /editor, OAuth, APIs)
src/components/editor/    Container, category and role editors
config.json               Everything configurable (roles, categories, panel)
.env                      Secrets (not committed)
data/                     Ticket store + transcripts (not committed)
```

---

## Troubleshooting

**“Discord is not configured” on the login page.** One of `DISCORD_CLIENT_ID`,
`DISCORD_CLIENT_SECRET`, `DISCORD_TOKEN` is missing, or `guildId` is empty in `config.json`.

**Bot starts but says guildId is missing.** Set `guildId` in config.json or the editor.

**No channels/roles in the editor.** The bot token is missing/invalid or the bot is not in the
server. You can still paste channel and role IDs manually.

**Publishing fails with 403.** Give the bot View Channel, Send Messages and Embed Links in the
panel channel. For ticket creation it also needs Manage Channels.

**Ticket channel creation is denied.** The bot needs Manage Channels. If the ticket category has
permission overwrites, make sure the bot's role can manage channels there.

**I changed roles but access did not change.** Role checks are cached for 30 seconds. Reload after
that, or sign out and back in.
