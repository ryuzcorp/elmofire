import { atom } from "ilha";

type Flow = "deploy" | "sandboxes" | "git" | "security";

const FLOWS: Record<Flow, { label: string; title: string; cmd: string; out: string }> = {
  deploy: {
    label: "Deploy",
    title: "void-cli — deploy",
    cmd: `$ VOID_API_URL=https://api.elmofire.com npx void connect
$ npx void deploy`,
    out: `✓ Connected to Elmofire (void@1.22.0)
✓ Bundled Worker + Durable Objects + static assets
✓ Live → https://app.yourdomain.com (production)`,
  },
  sandboxes: {
    label: "Sandboxes",
    title: "elmo — firecracker sandboxes",
    cmd: `$ elmo sandboxes create
$ elmo sandboxes exec sbx_a91f4c02 /bin/sh -c "pytest -q"
$ elmo sandboxes snapshot sbx_a91f4c02 warm
$ elmo sandboxes restore sbx_a91f4c02 warm`,
    out: `✓ Booted Firecracker microVM sbx_a91f4c02 (243 ms, 256 MiB)
✓ 42 passed in 0.84s (exitCode: 0)
✓ Snapshot "warm" saved (13.9 KB state + RAM)
✓ Restored sbx_a91f4c02 in 6.1 ms`,
  },
  git: {
    label: "Git CI",
    title: "github — firecracker builds",
    cmd: `$ elmo github link my-app acme/my-app --branch main
$ git push origin feat/agent-tools
$ elmo builds logs my-app bld_14 --follow`,
    out: `✓ Webhook HMAC verified · Firecracker CI sandbox started
✓ Mounted flock-protected ext4 npm cache (/dev/vdc)
✓ Streaming SSE build logs → preview live at pr-42.my-app.yourdomain.com`,
  },
  security: {
    label: "Zero Trust",
    title: "security — passkeys & secrets",
    cmd: `$ npx void secret put OPENAI_API_KEY
$ npx void zero-trust protect
$ npx void team invite alex@acme.dev --role developer`,
    out: `✓ Secret sealed with AES-256-GCM (0600, runtime reloaded)
✓ Edge Zero Trust active · WebAuthn passkey required
✓ Passkey invite issued for alex@acme.dev (developer)`,
  },
};

const ORDER: readonly Flow[] = ["deploy", "sandboxes", "git", "security"];

export const CliPreview = () => {
  const flow = atom<Flow>("deploy");
  const cur = FLOWS[flow()];

  return (
    <div class="ef-code-panel ef-term-window">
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
        <span class="ef-term-title">{cur.title}</span>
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
