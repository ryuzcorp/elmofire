import { atom } from "ilha";

type Flow = "deploy" | "security" | "teams" | "git";

const FLOWS: Record<Flow, { label: string; cmd: string; out: string }> = {
  deploy: {
    label: "Deploy",
    cmd: `$ npx void connect https://api.elmofire.com
$ npx void project list
$ npx void deploy`,
    out: `● Connected to Elmofire (void platform 1.22.0)
● Projects: counter, blood-counter, emdash, ember, container-hello
● Deployed → https://ember.elmofire.com (production · 42 ms)`,
  },
  security: {
    label: "Secrets & Zero Trust",
    cmd: `$ npx void secret put DATABASE_KEY
$ npx void zero-trust protect
$ npx void token create --name ci-deploy`,
    out: `● Secret DATABASE_KEY sealed with AES-256-GCM (synced 0600)
● Zero Trust enabled · passkey session required on edge
● Created scoped deploy token ef_tok_••••••••`,
  },
  teams: {
    label: "Teams & RBAC",
    cmd: `$ npx void team invite dev@studio.org --role developer
$ npx void team list
$ npx void logs --tail`,
    out: `● Invitation issued (passkey enrollment link)
● Members: owner (ryuzer), developer (dev@studio.org)
● Streaming BLADE tail traces + HTTP status summaries...`,
  },
  git: {
    label: "Git & Previews",
    cmd: `$ git push origin feat/firecracker-cache
$ npx void status
$ npx void purge-cache`,
    out: `● Jailed bwrap build triggered for feat/firecracker-cache
● Preview live → https://feat-firecracker-cache.ember.elmofire.com
● Purged 14 cached responses across edge`,
  },
};

const ORDER: readonly Flow[] = ["deploy", "security", "teams", "git"];

export const CliPreview = () => {
  const flow = atom<Flow>("deploy");
  const cur = FLOWS[flow()];

  return (
    <div class="ef-code-panel">
      <div class="ef-install-head">
        <div class="ef-tabs" role="tablist">
          {ORDER.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              class="ef-tab"
              aria-selected={flow() === key ? "true" : "false"}
              data-active={flow() === key ? "true" : "false"}
              onclick={() => flow.set(key)}
            >
              {FLOWS[key].label}
            </button>
          ))}
        </div>
      </div>
      <div class="ef-code-body">
        <pre>
          <code>
            {cur.cmd}
            <div class="ef-term-out">
              <span class="ef-ok">{cur.out}</span>
            </div>
          </code>
        </pre>
      </div>
    </div>
  );
};
