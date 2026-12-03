import { readConfig } from "@shared/config";
import { AppShell } from "@/components/app-shell";
import { EditorWorkspace } from "@/components/editor/editor-workspace";
import { loadGuildData } from "@/lib/guild-data";
import { requireEditor } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Config manager" };

export default async function ConfigPage() {
  const user = await requireEditor();
  const config = await readConfig();
  const guild = await loadGuildData(config);

  return (
    <AppShell user={user}>
      <EditorWorkspace
        mode="config"
        initialConfig={config}
        channels={guild.channels}
        roles={guild.roles}
        guildName={guild.guildName}
        guildError={guild.error}
      />
    </AppShell>
  );
}
