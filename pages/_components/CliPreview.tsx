import * as stylex from "@stylexjs/stylex";
import { fonts } from "coatx/tokens.stylex";
import { atom } from "ilha";
import { HighlightedCode } from "./HighlightedCode.tsx";
import { sx } from "./sx.ts";
import { ef } from "./theme.stylex.ts";

type Flow = "deploy" | "sandboxes" | "git" | "security";

const FLOWS: Record<Flow, { label: string; title: string; cmd: string; out: string }> = {
  deploy: {
    label: "Deploy",
    title: "void-cli — deploy",
    cmd: `VOID_API_URL=https://api.elmofire.com npx void connect
npx void deploy`,
    out: `✓ Connected to Elmofire (void@1.22.0)
✓ Bundled Worker + Durable Objects + static assets
✓ Live → https://app.yourdomain.com (production)`,
  },
  sandboxes: {
    label: "Sandboxes",
    title: "elmo — firecracker sandboxes",
    cmd: `elmo sandboxes create
elmo sandboxes exec sbx_a91f4c02 /bin/sh -c "pytest -q"
elmo sandboxes snapshot sbx_a91f4c02 warm
elmo sandboxes restore sbx_a91f4c02 warm`,
    out: `✓ Booted Firecracker microVM sbx_a91f4c02 (243 ms, 256 MiB)
✓ 42 passed in 0.84s (exitCode: 0)
✓ Snapshot "warm" saved (13.6 KiB state + 256 MiB RAM)
✓ Restored sbx_a91f4c02 in 6.1 ms`,
  },
  git: {
    label: "Git CI",
    title: "github — firecracker builds",
    cmd: `elmo github link my-app acme/my-app --branch main
git push origin feat/agent-tools
elmo builds logs my-app bld_14 --follow`,
    out: `✓ Webhook HMAC verified · Firecracker CI sandbox started
✓ Mounted flock-protected ext4 npm cache (/dev/vdc)
✓ Streaming SSE build logs → preview live at pr-42.my-app.yourdomain.com`,
  },
  security: {
    label: "Zero Trust",
    title: "security — passkeys & secrets",
    cmd: `npx void secret put OPENAI_API_KEY
npx void zero-trust protect
npx void team invite alex@acme.dev --role developer`,
    out: `✓ Secret sealed with AES-256-GCM (0600, runtime reloaded)
✓ Edge Zero Trust active · WebAuthn passkey required
✓ Passkey invite issued for alex@acme.dev (developer)`,
  },
};

const ORDER: readonly Flow[] = ["deploy", "sandboxes", "git", "security"];

const styles = stylex.create({
  panel: {
    backgroundColor: "#0c0f16",
    borderRadius: 7,
    overflow: "hidden",
    boxShadow: "0 24px 64px rgba(0, 0, 0, 0.54)",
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
    paddingBlock: "1.4rem",
    paddingInline: "1.5rem",
    overflowX: "auto",
  },
  pre: {
    margin: 0,
    fontFamily: fonts.mono,
    fontSize: "0.82rem",
    lineHeight: 1.75,
    color: "#d8dee9",
  },
  cmdLine: {
    display: "block",
  },
  prompt: {
    color: ef.cyan,
    userSelect: "none",
    marginInlineEnd: "0.65rem",
  },
  out: {
    marginTop: "1.1rem",
    paddingTop: "1rem",
    borderTopWidth: 1,
    borderTopStyle: "dashed",
    borderTopColor: ef.lineStrong,
    color: "#5eead4",
    whiteSpace: "pre",
  },
});

export const CliPreview = () => {
  const flow = atom<Flow>("deploy");
  const cur = FLOWS[flow()];
  const lines = cur.cmd.split("\n");

  return (
    <div {...sx(styles.panel)}>
      <div {...sx(styles.head)}>
        <div {...sx(styles.tabsRow)} role="tablist">
          {ORDER.map((key) => {
            const isActive = flow() === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                {...sx(styles.tabItem, isActive && styles.tabActive)}
                aria-selected={isActive ? "true" : "false"}
                onclick={() => flow.set(key)}
              >
                {FLOWS[key].label}
              </button>
            );
          })}
        </div>
        <span {...sx(styles.title)}>{cur.title}</span>
      </div>
      <div {...sx(styles.body)}>
        <pre {...sx(styles.pre)}>
          <code>
            {lines.map((line, idx) => (
              <span key={idx} {...sx(styles.cmdLine)}>
                <span {...sx(styles.prompt)}>$</span>
                <HighlightedCode code={line} lang="shell" />
              </span>
            ))}
            <div {...sx(styles.out)}>{cur.out}</div>
          </code>
        </pre>
      </div>
    </div>
  );
};
