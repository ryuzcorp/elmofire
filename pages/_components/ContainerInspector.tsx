import { atom } from "ilha";

type Tab = "worker" | "wrangler" | "vm";

const CODE: Record<Tab, { label: string; body: string }> = {
  worker: {
    label: "worker.ts",
    body: `export class Sandbox extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (!container.running) {
      container.start({ enableInternet: false });
    }
    return container.getTcpPort(8080).fetch(request);
  }
}

export default {
  async fetch(req: Request, env: Env) {
    const id = env.SANDBOX.idFromName("workspace-1");
    return env.SANDBOX.get(id).fetch(req);
  },
};`,
  },
  wrangler: {
    label: "wrangler.json",
    body: `{
  "name": "sandbox-api",
  "main": "worker.js",
  "containers": [
    {
      "class_name": "Sandbox",
      "image": "./Dockerfile",
      "max_instances": 8,
      "instance_type": "basic"
    }
  ],
  "durable_objects": {
    "bindings": [{ "name": "SANDBOX", "class_name": "Sandbox" }]
  }
}`,
  },
  vm: {
    label: "Firecracker",
    body: `# Executed by BLADE without Docker or containerd
hypervisor   = firecracker v1.19 (KVM hardware isolation)
kernel       = dedicated Linux vmlinux per microVM
rootfs       = read-only squashfs/ext4 image layer
scratch      = per-instance writable ext4 volume
network      = isolated TAP + host-enforced egress policy
lifecycle    = auto-sleep on idle, sub-second cold wake`,
  },
};

const TABS: readonly Tab[] = ["worker", "wrangler", "vm"];

export const ContainerInspector = () => {
  const tab = atom<Tab>("worker");

  return (
    <div class="ef-code-panel">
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
      </div>
      <div class="ef-code-body">
        <pre>
          <code>{CODE[tab()].body}</code>
        </pre>
      </div>
    </div>
  );
};
