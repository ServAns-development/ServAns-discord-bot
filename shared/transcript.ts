import type { BotConfig, TicketMessage, TicketRecord } from "./types";
import { avatarUrl } from "./discord";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }) + " UTC";
}

function messageHtml(message: TicketMessage): string {
  const attachments = message.attachments
    .map(
      (attachment) =>
        `<a class="attachment" href="${escapeHtml(attachment.url)}" target="_blank" rel="noreferrer">📎 ${escapeHtml(
          attachment.name,
        )}</a>`,
    )
    .join("");
  const content = message.content ? `<div class="content">${escapeHtml(message.content)}</div>` : "";
  const badges = [
    message.internal ? '<span class="internal">INTERNAL</span>' : "",
    message.staff ? '<span class="staff">STAFF</span>' : "",
    message.bot ? '<span class="bot">BOT</span>' : "",
    message.source === "web" ? '<span class="web">WEBSITE</span>' : "",
  ]
    .filter(Boolean)
    .join("");
  return `<article class="message${message.internal ? " internal-note" : ""}">
    <img class="avatar" src="${escapeHtml(
      avatarUrl(message.authorId, message.authorAvatar, 64),
    )}" alt="" />
    <div class="body">
      <div class="meta">
        <span class="author">${escapeHtml(message.authorName)}</span>
        ${badges}
        <time>${escapeHtml(formatDate(message.createdAt))}</time>
      </div>
      ${content}
      ${attachments}
    </div>
  </article>`;
}

export function buildTranscriptHtml(
  config: BotConfig,
  ticket: TicketRecord,
  messages: TicketMessage[],
): string {
  const number = String(ticket.number).padStart(4, "0");
  const ordered = messages
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt);
  const rows = ordered.map(messageHtml).join("\n");
  const tags = (ticket.tags ?? [])
    .map((id) => config.tickets.tags.find((tag) => tag.id === id))
    .filter((tag): tag is NonNullable<typeof tag> => Boolean(tag));
  const tagsHtml = tags
    .map(
      (tag) =>
        `<span class="tag" style="color:${escapeHtml(tag.color)};background:${escapeHtml(
          tag.color,
        )}22;border-color:${escapeHtml(tag.color)}55">${escapeHtml(tag.label)}</span>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(config.appName)} ticket #${number} transcript</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: #000; color: #ededed;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .wrap { max-width: 860px; margin: 0 auto; padding: 40px 20px 64px; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 600; letter-spacing: -0.01em; }
  .brand img { width: 28px; height: 28px; border-radius: 7px; border: 1px solid rgba(255,255,255,.1); }
  h1 { margin: 24px 0 4px; font-size: 22px; letter-spacing: -0.02em; }
  .sub { color: #a1a1aa; font-size: 13px; line-height: 1.7; }
  .meta-card {
    margin: 24px 0 28px; border: 1px solid rgba(255,255,255,.08); background: #09090b;
    border-radius: 12px; padding: 16px 18px; display: grid; grid-template-columns: repeat(2, minmax(0,1fr));
    gap: 12px 24px; font-size: 13px;
  }
  .meta-card span { color: #71717a; display: block; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 3px; }
  .meta-card .wide { grid-column: 1 / -1; }
  .tag { display: inline-block; border: 1px solid; border-radius: 999px; padding: 1px 8px; font-size: 10px; font-weight: 600; margin: 0 6px 4px 0; }
  .priority { display: inline-block; border: 1px solid rgba(240,178,50,.4); background: rgba(240,178,50,.12); color: #f0b232; border-radius: 999px; padding: 2px 10px; font-size: 11px; font-weight: 700; margin-left: 8px; vertical-align: middle; }
  .messages { border: 1px solid rgba(255,255,255,.08); border-radius: 12px; overflow: hidden; }
  .message { display: flex; gap: 12px; padding: 14px 16px; border-top: 1px solid rgba(255,255,255,.05); }
  .message:first-child { border-top: 0; }
  .message.internal-note { background: rgba(240,178,50,.05); box-shadow: inset 3px 0 0 rgba(240,178,50,.45); }
  .avatar { width: 36px; height: 36px; border-radius: 50%; background: #27272e; flex: none; }
  .body { min-width: 0; flex: 1; }
  .meta { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .author { font-weight: 600; font-size: 14px; color: #fff; }
  .bot { font-size: 9px; font-weight: 700; background: #3291ff; color: #001428; padding: 1px 5px; border-radius: 4px; }
  .staff { font-size: 9px; font-weight: 700; background: #23a55a; color: #00140a; padding: 1px 5px; border-radius: 4px; }
  .web { font-size: 9px; font-weight: 700; background: #f0b232; color: #1f1500; padding: 1px 5px; border-radius: 4px; }
  .internal { font-size: 9px; font-weight: 700; background: #f0b232; color: #1f1500; padding: 1px 5px; border-radius: 4px; }
  time { font-size: 11px; color: #71717a; }
  .content { margin-top: 4px; font-size: 14px; line-height: 1.65; color: #d4d4d8; white-space: pre-wrap; overflow-wrap: anywhere; }
  .attachment { display: inline-block; margin-top: 6px; margin-right: 10px; color: #3291ff; font-size: 12px; }
  .empty { color: #71717a; padding: 24px; text-align: center; font-size: 13px; }
  footer { margin-top: 24px; color: #52525b; font-size: 11px; text-align: center; }
  @media (max-width: 560px) { .meta-card { grid-template-columns: 1fr; } }
</style>
</head>
<body>
  <div class="wrap">
    <div class="brand"><img src="https://servans.matumaka.com/assets/svg/icon_white.svg" alt="" />${escapeHtml(
      config.appName,
    )}</div>
    <h1>Ticket #${number} · ${escapeHtml(ticket.categoryLabel)}${
      ticket.priority === "premium" ? '<span class="priority">★ Premium priority</span>' : ""
    }</h1>
    <p class="sub">Transcript generated ${escapeHtml(formatDate(Date.now()))}.</p>
    <div class="meta-card">
      <div><span>Opened by</span>${escapeHtml(ticket.username)} (${escapeHtml(ticket.userId)})</div>
      <div><span>Opened</span>${escapeHtml(formatDate(ticket.createdAt))}</div>
      <div><span>Priority</span>${
        ticket.priority === "premium" ? "★ Premium priority support" : "Standard"
      }</div>
      <div><span>Claimed by</span>${escapeHtml(ticket.claimedByName || "Unclaimed")}</div>
      <div><span>Tags</span>${tagsHtml || "None"}</div>
      <div><span>Closed by</span>${escapeHtml(ticket.closedByName || "Unknown")}</div>
      <div><span>Closed</span>${escapeHtml(ticket.closedAt ? formatDate(ticket.closedAt) : "Open")}</div>
      <div><span>Messages</span>${ordered.length}</div>
      <div class="wide"><span>Close reason</span>${escapeHtml(ticket.closeReason || "No reason provided")}</div>
    </div>
    <div class="messages">
      ${rows || '<div class="empty">No messages were captured before the ticket closed.</div>'}
    </div>
    <footer>${escapeHtml(config.appName)} support · Ticket #${number}</footer>
  </div>
</body>
</html>`;
}
