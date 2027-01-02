import * as stylex from "@stylexjs/stylex";
import { tabsList, tabsTab } from "coatx/tabs";
import { fonts } from "coatx/tokens.stylex";
import { atom } from "ilha";
import { cxSx, sx } from "./sx.ts";
import { ef } from "./theme.stylex.ts";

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

const styles = stylex.create({
  panel: {
    backgroundColor: ef.surface,
    borderRadius: 6,
    overflow: "hidden",
    boxShadow: "0 24px 64px rgba(0, 0, 0, 0.52)",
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
    paddingBlock: "1.3rem",
    paddingInline: "1.4rem",
    overflowX: "auto",
  },
  pre: {
    margin: 0,
    fontFamily: fonts.mono,
    fontSize: "0.81rem",
    lineHeight: 1.7,
    color: "#dce1ec",
  },
  out: {
    marginTop: "0.9rem",
    paddingTop: "0.9rem",
    borderTopWidth: 1,
    borderTopStyle: "dashed",
    borderTopColor: ef.lineStrong,
    color: ef.cyan,
  },
});

export const CliPreview = () => {
  const flow = atom<Flow>("deploy");
  const cur = FLOWS[flow()];

  return (
    <div {...sx(styles.panel)}>
      <div {...sx(styles.head)}>
        <div {...cxSx(tabsList({ variant: "line" }), styles.tabsRow)} role="tablist">
          {ORDER.map((key) => {
            const isActive = flow() === key;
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
            {cur.cmd}
            <div {...sx(styles.out)}>{cur.out}</div>
          </code>
        </pre>
      </div>
    </div>
  );
};
