import * as stylex from "@stylexjs/stylex";
import { button } from "coatx/button";
import { fonts } from "coatx/tokens.stylex";
import { atom } from "ilha";
import { HighlightedCode } from "./HighlightedCode.tsx";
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
    cmd: "curl -fsSL https://elmofire.com/install.sh | sudo bash -s -- --domain apps.example.com --caddy",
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
    position: "relative",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(165, 232, 255, 0.16)",
    borderRadius: 10,
    backgroundColor: "rgba(9, 15, 24, 0.36)",
    backdropFilter: "blur(24px) saturate(175%)",
    WebkitBackdropFilter: "blur(24px) saturate(175%)",
    boxShadow:
      "inset 0 1px 0 rgba(255, 255, 255, 0.11), inset 0 0 28px rgba(3, 223, 250, 0.04), 0 22px 54px rgba(0, 0, 0, 0.34)",
    "::before": {
      content: '""',
      position: "absolute",
      inset: -1,
      padding: 1,
      borderRadius: "inherit",
      pointerEvents: "none",
      opacity: "var(--glow-op, 0)",
      backgroundImage:
        "radial-gradient(240px circle at var(--mx, -500px) var(--my, -500px), rgba(3, 223, 250, 0.9), rgba(3, 223, 250, 0.2) 45%, transparent 75%)",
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
    borderBottomColor: "rgba(165, 232, 255, 0.1)",
    paddingBlock: "0.6rem",
    paddingInline: "0.8rem",
    backgroundColor: "rgba(5, 10, 18, 0.24)",
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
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
    paddingInline: {
      default: "0.85rem",
      "@media (max-width: 44rem)": "0.6rem",
    },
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
  copyBtn: {
    flexShrink: 0,
    fontFamily: fonts.mono,
    fontSize: "0.72rem",
    fontWeight: 500,
    height: "2rem",
    paddingBlock: "0.35rem",
    paddingInline: "0.85rem",
    borderRadius: 6,
    borderColor: {
      default: "rgba(165, 232, 255, 0.2)",
      ":hover": ef.cyanBorder,
    },
    color: {
      default: "#dce8f5",
      ":hover": ef.cyan,
    },
    backgroundColor: {
      default: "rgba(255, 255, 255, 0.05)",
      ":hover": "rgba(3, 223, 250, 0.1)",
    },
  },
  copyDone: {
    color: ef.cyan,
    borderColor: ef.cyanBorder,
    backgroundColor: "rgba(3, 223, 250, 0.08)",
  },
  body: {
    display: "flex",
    alignItems: "center",
    paddingBlock: "1.1rem",
    paddingInline: "1.2rem",
    overflowX: "auto",
  },
  cmd: {
    margin: 0,
    fontFamily: fonts.mono,
    fontSize: "0.84rem",
    lineHeight: 1.55,
    color: "#d8dee9",
    whiteSpace: "pre",
  },
  prompt: {
    color: ef.cyan,
    userSelect: "none",
    marginInlineEnd: "0.65rem",
  },
  note: {
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "rgba(165, 232, 255, 0.1)",
    backgroundColor: "rgba(5, 10, 18, 0.18)",
    paddingBlock: "0.62rem",
    paddingInline: "1.2rem",
    fontFamily: fonts.mono,
    fontSize: "0.73rem",
    color: "#9db0c6",
    borderBottomLeftRadius: 9,
    borderBottomRightRadius: 9,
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
    <div data-ef-glow="" {...sx(styles.shell)} aria-label="Quick install">
      <div {...sx(styles.head)}>
        <div {...sx(styles.tabsRow)} role="tablist">
          {ORDER.map((key) => {
            const isActive = active() === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                {...sx(styles.tabItem, isActive && styles.tabActive)}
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
          {...cxSx(
            button({ variant: "outline", size: "xs" }),
            styles.copyBtn,
            copied() && styles.copyDone,
          )}
          onclick={copy}
        >
          {copied() ? "Copied ✓" : "Copy"}
        </button>
      </div>
      <div {...sx(styles.body)}>
        <pre {...sx(styles.cmd)}>
          <code>
            <span {...sx(styles.prompt)}>$</span>
            <HighlightedCode code={current.cmd} lang="shell" />
          </code>
        </pre>
      </div>
      <div {...sx(styles.note)}>{current.note}</div>
    </div>
  );
};
