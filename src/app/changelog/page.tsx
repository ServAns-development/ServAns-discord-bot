import { readConfig } from "@shared/config";
import { AppShell } from "@/components/app-shell";
import { ChangelogComposer } from "@/components/changelog-composer";
import { PageHeader } from "@/components/ui";
import { loadGuildData } from "@/lib/guild-data";
import { requireEditor } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Changelog" };

export default async function ChangelogPage() {
  const user = await requireEditor();
  const config = await readConfig();
  const guild = await loadGuildData(config);

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <PageHeader
          eyebrow={config.appName}
          title="Changelog"
          description="Post what was added or updated. Pick a type, choose the date, and the configured channel receives a container with the changes — and its role gets pinged."
        />
        <ChangelogComposer
          initialConfig={config}
          channels={guild.channels}
          roles={guild.roles}
          guildName={guild.guildName}
          guildError={guild.error}
        />
      </div>
    </AppShell>
  );
}
