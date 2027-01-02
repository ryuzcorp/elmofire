import * as stylex from "@stylexjs/stylex";
import { fonts } from "coatx/tokens.stylex";
import { atom } from "ilha";
import { HighlightedCode, type CodeLang } from "./HighlightedCode.tsx";
import { sx } from "./sx.ts";
import { ef } from "./theme.stylex.ts";

type Tab = "sandbox" | "container" | "computer";

const CODE: Record<Tab, { label: string; file: string; lang: CodeLang; body: string }> = {
  sandbox: {
    label: "Sandbox API",
    file: "agent.ts",
    lang: "ts",
    body: `const headers = {
  Authorization: \`Bearer \${process.env.VOID_TOKEN}\`,
  "Content-Type": "application/json",
};

// 1. Boot an isolated Firecracker microVM (243 ms p50)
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

// 3. Resume the exact VM state in 6.1 ms median
await fetch(\`\${api}/sandboxes/\${sbx.id}/restore\`, {
  method: "POST", headers,
  body: JSON.stringify({ snapshotId: "warm" }),
});`,
  },
  container: {
    label: "ctx.container",
    file: "worker.ts",
    lang: "ts",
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
    lang: "ini",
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
    position: "relative",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: ef.lineStrong,
    backgroundColor: "#0c0f16",
    borderRadius: 8,
    boxShadow: "0 18px 48px rgba(0, 0, 0, 0.42)",
    "::before": {
      content: '""',
      position: "absolute",
      inset: -1,
      padding: 1,
      borderRadius: "inherit",
      pointerEvents: "none",
      opacity: "var(--glow-op, 0)",
      backgroundImage:
        "radial-gradient(240px circle at var(--mx, -500px) var(--my, -500px), rgba(3, 223, 250, 0.85), rgba(3, 223, 250, 0.18) 45%, transparent 75%)",
      WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
      WebkitMaskComposite: "xor",
      mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
      maskComposite: "exclude",
      transitionProperty: "opacity",
      transitionDuration: "180ms",
      zIndex: 2,
    },
  },
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: ef.line,
    paddingBlock: "0.6rem",
    paddingInline: "0.85rem",
    backgroundColor: "#090c12",
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
  },
  tabsRow: {
    display: "flex",
    alignItems: "center",
    minWidth: 0,
    overflowX: "auto",
    scrollbarWidth: "none",
    gap: "0.35rem",
  },
  tabItem: {
    appearance: "none",
    cursor: "pointer",
    flexShrink: 0,
    fontFamily: fonts.mono,
    fontSize: "0.74rem",
    fontWeight: 500,
    lineHeight: 1.2,
    paddingBlock: "0.46rem",
    paddingInline: "0.9rem",
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "transparent",
    color: {
      default: ef.fgMuted,
      ":hover": ef.fg,
    },
    backgroundColor: {
      default: "transparent",
      ":hover": "rgba(255, 255, 255, 0.045)",
    },
    transitionProperty: "color, background-color, border-color",
    transitionDuration: "130ms",
  },
  tabActive: {
    color: ef.cyan,
    backgroundColor: "rgba(3, 223, 250, 0.11)",
    borderColor: "rgba(3, 223, 250, 0.36)",
  },
  title: {
    fontFamily: fonts.mono,
    fontSize: "0.7rem",
    color: ef.fgDim,
    letterSpacing: "0.04em",
    whiteSpace: "nowrap",
    paddingInlineEnd: "0.2rem",
    display: {
      default: "inline",
      "@media (max-width: 56rem)": "none",
    },
  },
  body: {
    paddingBlock: "1.35rem",
    paddingInline: "1.45rem",
    overflowX: "auto",
  },
  pre: {
    margin: 0,
    fontFamily: fonts.mono,
    fontSize: "0.8rem",
    lineHeight: 1.72,
    color: "#d8dee9",
  },
});

export const ContainerInspector = () => {
  const tab = atom<Tab>("sandbox");
  const cur = CODE[tab()];

  return (
    <div data-ef-glow="" {...sx(styles.panel)}>
      <div {...sx(styles.head)}>
        <div {...sx(styles.tabsRow)} role="tablist">
          {TABS.map((key) => {
            const isActive = tab() === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                {...sx(styles.tabItem, isActive && styles.tabActive)}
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
          <code>
            <HighlightedCode code={cur.body} lang={cur.lang} />
          </code>
        </pre>
      </div>
    </div>
  );
};
