import * as stylex from "@stylexjs/stylex";
import { button } from "coatx/button";
import { tabsList, tabsTab } from "coatx/tabs";
import { fonts } from "coatx/tokens.stylex";
import { atom } from "ilha";
import { cxSx, sx } from "./sx.ts";
import { ef } from "./theme.stylex.ts";

type Method = "vps" | "mise" | "docker" | "void";

const COMMANDS: Record<Method, { label: string; cmd: string; note: string }> = {
  mise: {
    label: "mise",
    cmd: "mise use -g github:ryuzcorp/elmofire",
    note: "Installs the single 7.8 MiB native elmo binary for Linux amd64 / arm64.",
  },
  vps: {
    label: "VPS",
    cmd: "sudo ./scripts/setup-vps.sh --domain apps.example.com --caddy",
    note: "Installs elmo, blade, Firecracker kernel, systemd units, backups, and wildcard TLS.",
  },
  docker: {
    label: "Docker",
    cmd: 'docker run --rm -p 127.0.0.1:8787:8787 -e ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)" -e ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)" -v elmo-data:/data ghcr.io/ryuzcorp/elmofire:latest',
    note: "Multi-arch OCI image bundling elmo and blade with fail-closed defaults.",
  },
  void: {
    label: "Void",
    cmd: "VOID_API_URL=https://api.elmofire.com npx void connect https://api.elmofire.com",
    note: "Points the unmodified stock void@1.22.0 CLI at your Elmofire server.",
  },
};

const ORDER: readonly Method[] = ["mise", "vps", "docker", "void"];

const styles = stylex.create({
  shell: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: ef.lineStrong,
    borderRadius: 6,
    overflow: "hidden",
    backgroundColor: "rgba(9, 11, 16, 0.88)",
    backdropFilter: "blur(12px)",
    WebkitBackdropFilter: "blur(12px)",
  },
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.4rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: ef.line,
    paddingInlineEnd: "0.6rem",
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
    fontSize: {
      default: "0.74rem",
      "@media (max-width: 44rem)": "0.69rem",
    },
    paddingBlock: "0.62rem",
    paddingInline: {
      default: "0.95rem",
      "@media (max-width: 44rem)": "0.52rem",
    },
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
  copyBtn: {
    fontFamily: fonts.mono,
    fontSize: "0.7rem",
    height: "1.65rem",
    paddingInline: "0.65rem",
    borderColor: ef.lineStrong,
    color: ef.fgMuted,
    backgroundColor: "transparent",
  },
  body: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "1rem",
    paddingBlock: "0.95rem",
    paddingInline: "1.15rem",
    overflowX: "auto",
  },
  cmd: {
    margin: 0,
    fontFamily: fonts.mono,
    fontSize: "0.84rem",
    lineHeight: 1.5,
    color: ef.fg,
    whiteSpace: "pre",
  },
  prompt: {
    color: ef.cyan,
    userSelect: "none",
    marginInlineEnd: "0.6rem",
  },
  note: {
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: ef.line,
    paddingBlock: "0.55rem",
    paddingInline: "1.15rem",
    fontFamily: fonts.mono,
    fontSize: "0.72rem",
    color: ef.fgMuted,
  },
});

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
    <div {...sx(styles.shell)} aria-label="Quick install">
      <div {...sx(styles.head)}>
        <div {...cxSx(tabsList({ variant: "line" }), styles.tabsRow)} role="tablist">
          {ORDER.map((key) => {
            const isActive = active() === key;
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
                onclick={() => {
                  active.set(key);
                  copied.set(false);
                }}
              >
                {COMMANDS[key].label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          {...cxSx(button({ variant: "outline", size: "xs" }), styles.copyBtn)}
          onclick={copy}
        >
          {copied() ? "Copied ✓" : "Copy"}
        </button>
      </div>
      <div {...sx(styles.body)}>
        <pre {...sx(styles.cmd)}>
          <code>
            <span {...sx(styles.prompt)}>$</span>
            {current.cmd}
          </code>
        </pre>
      </div>
      <div {...sx(styles.note)}>{current.note}</div>
    </div>
  );
};
