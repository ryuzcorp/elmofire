import * as stylex from "@stylexjs/stylex";
import { tabsList, tabsTab } from "coatx/tabs";
import { fonts } from "coatx/tokens.stylex";
import { atom } from "ilha";
import { cxSx, sx } from "./sx.ts";
import { ef } from "./theme.stylex.ts";

type Tab = "sandbox" | "container" | "computer";

const CODE: Record<Tab, { label: string; file: string; body: string }> = {
  sandbox: {
    label: "Sandbox API",
    file: "agent.ts",
    body: `const headers = {
  Authorization: \`Bearer \${process.env.VOID_TOKEN}\`,
  "Content-Type": "application/json",
};

// 1. Boot an isolated Firecracker microVM (~243 ms)
const sbx = await fetch(\`\${api}/sandboxes\`, {
  method: "POST", headers,
  body: JSON.stringify({ memMib: 256, vcpus: 1 }),
}).then(r => r.json());

// 2. Run commands over virtio-vsock & snapshot memory
await fetch(\`\${api}/sandboxes/\${sbx.id}/exec\`, {
  method: "POST", headers,
  body: JSON.stringify({ cmd: ["python3", "run_agent.py"] }),
});
await fetch(\`\${api}/sandboxes/\${sbx.id}/snapshot\`, {
  method: "POST", headers,
  body: JSON.stringify({ name: "warm" }),
});

// 3. Resume the exact VM state in 6.1 ms
await fetch(\`\${api}/sandboxes/\${sbx.id}/restore\`, {
  method: "POST", headers,
  body: JSON.stringify({ snapshotId: "warm" }),
});`,
  },
  container: {
    label: "ctx.container",
    file: "worker.ts",
    body: `export class AgentBox extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (!container.running) {
      container.start({ enableInternet: false });
    }
    // Proxied directly over virtio-vsock (zero TAP or bridge)
    return container.getTcpPort(8080).fetch(request);
  }
}

export default {
  async fetch(req: Request, env: Env) {
    const id = env.AGENT_BOX.idFromName("session-42");
    return env.AGENT_BOX.get(id).fetch(req);
  },
};`,
  },
  computer: {
    label: "@cloudflare/computer",
    file: "microvm.conf",
    body: `# Hardware-isolated Linux microVM on KVM — zero Docker daemon
hypervisor = Firecracker KVM (1 vCPU, 256 MiB default)
kernel     = vmlinux-6.6.75-x86_64 (17 MiB, KVM + /dev/fuse)
init       = blade-init (static PID 1, streaming NDJSON op:exec)
transport  = virtio-vsock (zero TAP, bridge, or iptables)
storage    = read-only rootfs + per-VM writable ext4 scratch
restore    = PUT /snapshot/load (6.1 ms median wake)`,
  },
};

const TABS: readonly Tab[] = ["sandbox", "container", "computer"];

const styles = stylex.create({
  panel: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: ef.lineStrong,
    backgroundColor: ef.surface,
    borderRadius: 6,
    overflow: "hidden",
    boxShadow: "0 18px 48px rgba(0, 0, 0, 0.42)",
  },
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: ef.line,
    paddingInlineEnd: "0.95rem",
  },
  tabsRow: {
    borderBottomWidth: 0,
    width: "auto",
    minWidth: 0,
    overflowX: "auto",
    scrollbarWidth: "none",
    gap: 0,
  },
  tabItem: {
    fontFamily: fonts.mono,
    fontSize: "0.75rem",
    paddingBlock: "0.65rem",
    paddingInline: "1rem",
    borderRadius: 0,
    borderRightWidth: 1,
    borderRightStyle: "solid",
    borderRightColor: ef.line,
    borderTopWidth: 0,
    borderLeftWidth: 0,
    borderBottomWidth: 2,
    borderBottomStyle: "solid",
    borderBottomColor: "transparent",
    color: ef.fgMuted,
    backgroundColor: "transparent",
    height: "auto",
  },
  tabActive: {
    color: ef.cyan,
    backgroundColor: "rgba(3, 223, 250, 0.055)",
    borderBottomColor: ef.cyan,
  },
  title: {
    fontFamily: fonts.mono,
    fontSize: "0.7rem",
    color: ef.fgDim,
    letterSpacing: "0.04em",
    whiteSpace: "nowrap",
    display: {
      default: "inline",
      "@media (max-width: 56rem)": "none",
    },
  },
  body: {
    paddingBlock: "1.25rem",
    paddingInline: "1.35rem",
    overflowX: "auto",
  },
  pre: {
    margin: 0,
    fontFamily: fonts.mono,
    fontSize: "0.8rem",
    lineHeight: 1.68,
    color: "#dce1ec",
  },
});

export const ContainerInspector = () => {
  const tab = atom<Tab>("sandbox");
  const cur = CODE[tab()];

  return (
    <div {...sx(styles.panel)}>
      <div {...sx(styles.head)}>
        <div {...cxSx(tabsList({ variant: "line" }), styles.tabsRow)} role="tablist">
          {TABS.map((key) => {
            const isActive = tab() === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                {...cxSx(
                  tabsTab({ variant: "line", selected: isActive }),
                  styles.tabItem,
                  isActive && styles.tabActive,
                )}
                aria-selected={isActive ? "true" : "false"}
                onclick={() => tab.set(key)}
              >
                {CODE[key].label}
              </button>
            );
          })}
        </div>
        <span {...sx(styles.title)}>{cur.file}</span>
      </div>
      <div {...sx(styles.body)}>
        <pre {...sx(styles.pre)}>
          <code>{cur.body}</code>
        </pre>
      </div>
    </div>
  );
};
