import { atom } from "ilha";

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

export const ContainerInspector = () => {
  const tab = atom<Tab>("sandbox");
  const cur = CODE[tab()];

  return (
    <div class="ef-code-panel ef-term-window">
      <div class="ef-install-head">
        <div class="ef-tabs" role="tablist">
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              class="ef-tab"
              aria-selected={tab() === key ? "true" : "false"}
              data-active={tab() === key ? "true" : "false"}
              onclick={() => tab.set(key)}
            >
              {CODE[key].label}
            </button>
          ))}
        </div>
        <span class="ef-term-title">{cur.file}</span>
      </div>
      <div class="ef-code-body">
        <pre>
          <code>{cur.body}</code>
        </pre>
      </div>
    </div>
  );
};
