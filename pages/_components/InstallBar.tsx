import { atom } from "ilha";

type Method = "mise" | "docker" | "void";

const COMMANDS: Record<Method, { label: string; cmd: string; note: string }> = {
  mise: {
    label: "mise",
    cmd: "mise use -g github:ryuzcorp/elmofire",
    note: "Installs the native elmo CLI binary for Linux amd64 / arm64.",
  },
  docker: {
    label: "Docker",
    cmd: 'docker run --rm -p 127.0.0.1:8787:8787 -e ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)" -e ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)" -v elmo-data:/data ghcr.io/ryuzcorp/elmofire:latest',
    note: "Multi-arch OCI image (amd64 / arm64) bundling elmo and blade.",
  },
  void: {
    label: "Void CLI",
    cmd: "VOID_API_URL=https://api.elmofire.com npx void connect https://api.elmofire.com",
    note: "Connects the stock void@1.22.0 CLI directly to your Elmofire instance.",
  },
};

const ORDER: readonly Method[] = ["mise", "docker", "void"];

export const InstallBar = () => {
  const active = atom<Method>("mise");
  const copied = atom(false);

  const copy = async () => {
    const text = COMMANDS[active()].cmd;
    try {
      await navigator.clipboard.writeText(text);
      copied.set(true);
      window.setTimeout(() => copied.set(false), 1600);
    } catch {
      // Clipboard unavailable outside secure contexts.
    }
  };

  const current = COMMANDS[active()];

  return (
    <div class="ef-install" aria-label="Quick install">
      <div class="ef-install-head">
        <div class="ef-tabs" role="tablist">
          {ORDER.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              class="ef-tab"
              aria-selected={active() === key ? "true" : "false"}
              data-active={active() === key ? "true" : "false"}
              onclick={() => {
                active.set(key);
                copied.set(false);
              }}
            >
              {COMMANDS[key].label}
            </button>
          ))}
        </div>
        <button type="button" class="ef-copy-btn" onclick={copy}>
          {copied() ? "Copied" : "Copy"}
        </button>
      </div>
      <div class="ef-install-body">
        <pre class="ef-install-cmd">
          <code>
            <span class="ef-prompt">$</span>
            {current.cmd}
          </code>
        </pre>
      </div>
      <div class="ef-install-note">{current.note}</div>
    </div>
  );
};
