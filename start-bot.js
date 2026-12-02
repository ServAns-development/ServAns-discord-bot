// Plain-JavaScript entry point for bot hosts that run `node <file>` (for
// example SparkedHost / Pterodactyl). The bot itself is TypeScript, so this
// registers the tsx loader and then starts it.
require("tsx/cjs");
require("./bot/index.ts");
