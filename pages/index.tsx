import "coatx/styles.css";
import * as stylex from "@stylexjs/stylex";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { kbd } from "coatx/kbd";
import { progressIndicator, progressTrack } from "coatx/progress";
import { theme } from "coatx/themes.stylex";
import { fonts } from "coatx/tokens.stylex";
import { CliPreview } from "./_components/CliPreview.tsx";
import { ContainerInspector } from "./_components/ContainerInspector.tsx";
import { GlowTracker } from "./_components/GlowTracker.tsx";
import { HeroShip3D } from "./_components/HeroShip3D.tsx";
import { InstallBar } from "./_components/InstallBar.tsx";
import { cxSx, sx } from "./_components/sx.ts";
import { ef, elmofireColors, elmofireFonts, elmofireRadii } from "./_components/theme.stylex.ts";
import type { BludPageProps } from "./_components/types.ts";

export const meta = {
  title: "Elmofire — Self-Hosted Cloudflare Workers & Firecracker MicroVMs",
  description:
    "Run Cloudflare Workers, Durable Objects, SQLite, R2, and Firecracker microVM sandboxes on your own servers. 6.1 ms snapshot restore, 4.7 MiB idle RSS, 7.8 MiB binary, zero Docker, and stock void CLI.",
  layout: "full",
  footer: true,
  markdown: `# Elmofire

Run Cloudflare Workers, Durable Objects, SQLite, R2, and Firecracker microVM sandboxes on your own servers — with zero Docker and stock \`void\` CLI compatibility.

## Measured Production Numbers

- Firecracker snapshot restore (\`PUT /snapshot/load\`, \`n=5\`): **6.11 ms median** (\`5.50–10.17 ms\`)
- Firecracker restore → first guest \`exec\` (\`n=5\`): **54.83 ms median** (\`53.46–71.80 ms\`)
- Firecracker cold boot → \`op:exec\` exit 0 (\`n=50/50\`): **243.4 ms p50** (\`257.1 ms p99\`)
- Firecracker cold boot → HTTP \`200 OK\` (\`n=100/100\`): **252.1 ms p50** (\`281.7 ms p99\`)
- JS Worker loopback (\`counter.elmofire.com\`, \`n=50\`): **1.17 ms p50** (\`0.92 ms min\`, \`2.53 ms p99\`)
- Blood WASM Worker loopback (\`blood-counter.elmofire.com\`, \`n=50\`): **1.83 ms p50** (\`1.63 ms min\`, \`2.94 ms p99\`)
- Native control plane (\`elmo v0.1.18\`): **7.8 MiB binary** (\`8,215,920 B\`), **4.7 MiB idle RSS** (\`4,856 kB\`)
- Custom KVM + FUSE guest kernel: **17 MiB** (\`vmlinux-6.6.75-x86_64\`)

## Quick Start

\`\`\`sh
mise use -g github:ryuzcorp/elmofire
\`\`\`

## Documentation

- [Quickstart](guide/getting-started.md)
- [CLI & Teams](guide/void-cli.md)
- [MCP Server (OAuth 2.1)](guide/mcp.md)
- [Sandboxes (void/sandbox)](guide/sandboxes.md)
- [Containers on Firecracker](guide/containers.md)
- [Agent Computers (@cloudflare/computer)](guide/agent-computers.md)
- [Worker APIs](guide/worker-apis.md)
- [CI Builds & Logs](guide/ci-builds.md)
- [Self-Hosting](guide/self-hosting.md)
- [Security Model](guide/security.md)
- [Benchmarks](guide/benchmarks.md)
- [Deploy cloudflare-os](guide/deploy-cloudflare-os.md)
- [E2B / Daytona Alternative](guide/firecracker-agent-sandboxes.md)
- [vs Coolify, Dokku & Kamal](guide/elmofire-vs-docker-paas.md)
`,
};

const WORKER_APIS = [
  {
    title: "Workers",
    desc: "Standard ES modules, fetch() handlers, and Web Streams executed natively via Blade — plus optional compiled Blood Workers.",
    tag: "fetch() · Streams · ESM",
  },
  {
    title: "Durable Objects",
    desc: "Strongly consistent stateful actors with WebSocket hibernation, alarms, and per-object transactional SQLite storage.",
    tag: "ctx.storage · WebSockets",
  },
  {
    title: "D1 / SQLite",
    desc: "Embedded WAL-mode SQLite databases bound directly to Workers with zero external database clusters to operate.",
    tag: "env.DB.prepare() · WAL",
  },
  {
    title: "KV & R2 Storage",
    desc: "Low-latency key-value reads and S3-compatible object buckets backed by content-addressed local storage.",
    tag: "env.KV · env.BUCKET",
  },
  {
    title: "Queues & Cron",
    desc: "Background job pipelines and scheduled triggers coordinated cleanly inside the single control plane.",
    tag: "scheduled() · queue()",
  },
  {
    title: "Static Assets & SSR",
    desc: "Immutable hashed bundles, SPA fallbacks, and full-stack SSR frameworks like Astro and EmDash served straight from the edge.",
    tag: "env.ASSETS · Astro 7",
  },
];

const PROVEN_APPS = [
  {
    badge: "LIVE DEPLOYMENT",
    title: "cloudflare-os",
    desc: "Running live on cloudflare-os.elmofire.com with Cap'n Web WebSocket RPC, SQLite Durable Objects, KV, and R2.",
    tag: "WSS RPC · SQLite DO · R2",
    href: "https://cloudflare-os.elmofire.com",
  },
  {
    badge: "AGENT COMPUTERS",
    title: "@cloudflare/computer",
    desc: "Full Tier 3 computerd execution inside Firecracker microVMs backed by our 17 MiB KVM + real /dev/fuse kernel.",
    tag: "Tier 3 · /dev/fuse · vsock",
    href: "guide/agent-computers.html",
  },
  {
    badge: "HARDWARE CI",
    title: "Firecracker Git CI",
    desc: "Untrusted builds run in air-gapped microVMs with PR preview URLs, push-based SSE log streaming, and a shared ext4 cache.",
    tag: "PR previews · SSE · ext4 cache",
    href: "guide/ci-builds.html",
  },
  {
    badge: "FULL-STACK APPS",
    title: "EmDash & Ember",
    desc: "Astro 7 SSR CMSs and real-time Durable Object chat apps deployed unmodified with the stock void@1.22.0 CLI.",
    tag: "Stock void CLI · Zero Docker",
    href: "guide/worker-apis.html",
  },
];

const SECURITY_ITEMS = [
  {
    title: "Passkeys only",
    struck: "passwords",
    desc: "WebAuthn P-256 passkeys are the only login credential. Email OTP never signs you in — it only authorizes passkey enrollment and recovery.",
    tag: "WebAuthn P-256",
  },
  {
    title: "Fail-closed secrets",
    struck: "",
    desc: "Missing master secrets reject unsigned uploads, internal routes, and owner claim instead of falling back. Project secrets are AES-256-GCM sealed.",
    tag: "AES-256-GCM · 0600",
  },
  {
    title: "Edge Zero Trust & RBAC",
    struck: "",
    desc: "Gate any app or preview deployment behind passkey authentication in one command, with team roles and scoped deploy tokens.",
    tag: "void zero-trust · RBAC",
  },
  {
    title: "KVM hardware isolation",
    struck: "",
    desc: "Every sandbox, container, and Git CI build executes inside its own Firecracker microVM kernel over virtio-vsock — no shared host kernel.",
    tag: "Firecracker KVM · vsock",
  },
];

const DEPLOY_MODES = [
  {
    label: "SINGLE VPS",
    title: "One server. Full cloud.",
    desc: "Run elmofire.com/install.sh on any Linux KVM box to get automatic *.yourdomain.com TLS, nightly encrypted SQLite backups, and zero Docker overhead.",
    tag: "install.sh · Caddy / Tunnel",
  },
  {
    label: "AGENT INFRASTRUCTURE",
    title: "Sandboxes for every agent.",
    desc: "Use the standard void/sandbox SDK and ctx.container backed by Firecracker microVMs on KVM — wake from snapshots in 6.1 ms.",
    tag: "void/sandbox · 6.1 ms wake",
  },
  {
    label: "HEADLESS PAAS ENGINE",
    title: "Build your own platform.",
    desc: "Wrap Elmofire's Void-compatible HTTP API with your own dashboard, billing, and domain — or run it straight from the CLI for your team.",
    tag: "Headless API · Apache-2.0",
  },
];

// Scaled directly to the 243.4 ms op:exec p50 baseline
const BENCH_BARS = [
  { label: "JS Worker loopback (counter, n=50)", val: "1.17 ms", pct: "2%", accent: true },
  { label: "Blood WASM Worker loopback (n=50)", val: "1.83 ms", pct: "2%", accent: true },
  { label: "Snapshot restore (PUT /snapshot/load, n=5)", val: "6.11 ms", pct: "2.5%", accent: true },
  { label: "Restore → first guest exec (vsock, n=5)", val: "54.8 ms", pct: "22.5%", accent: true },
  { label: "Cold boot → op:exec p50 (n=50/50)", val: "243.4 ms", pct: "100%", accent: false },
];

const GLOW_PSEUDO = {
  content: '""',
  position: "absolute",
  inset: -1,
  padding: 1,
  borderRadius: "inherit",
  pointerEvents: "none",
  opacity: "var(--glow-op, 0)",
  backgroundImage:
    "radial-gradient(240px circle at var(--mx, -500px) var(--my, -500px), rgba(3, 223, 250, 0.85), rgba(3, 223, 250, 0.16) 44%, transparent 74%)",
  WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
  WebkitMaskComposite: "xor",
  mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
  maskComposite: "exclude",
  transitionProperty: "opacity",
  transitionDuration: "180ms",
  zIndex: 3,
} as const;

const styles = stylex.create({
  page: {
    position: "relative",
    isolation: "isolate",
    width: "100%",
    backgroundColor: ef.bg,
    color: ef.fg,
    fontFamily: fonts.sans,
    overflowX: "clip",
  },
  rail: {
    position: "relative",
    maxWidth: "72rem",
    marginInline: "auto",
    borderLeftWidth: 1,
    borderLeftStyle: "solid",
    borderLeftColor: ef.line,
    borderRightWidth: 1,
    borderRightStyle: "solid",
    borderRightColor: ef.line,
  },
  band: {
    position: "relative",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: ef.line,
  },
  glowBox: {
    position: "relative",
    "::before": GLOW_PSEUDO,
  },
  tick: {
    position: "absolute",
    width: 11,
    height: 11,
    pointerEvents: "none",
    zIndex: 5,
    "::before": {
      content: '""',
      position: "absolute",
      left: 5,
      top: 0,
      width: 1,
      height: 11,
      backgroundColor: ef.tick,
    },
    "::after": {
      content: '""',
      position: "absolute",
      top: 5,
      left: 0,
      width: 11,
      height: 1,
      backgroundColor: ef.tick,
    },
  },
  tickTL: { top: -6, left: -6 },
  tickTR: { top: -6, right: -6 },
  tickBL: { bottom: -6, left: -6 },
  tickBR: { bottom: -6, right: -6 },
  hero: {
    position: "relative",
    zIndex: 1,
    minHeight: "clamp(37rem, 74vh, 47rem)",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    paddingBlock: {
      default: "5.5rem",
      "@media (max-width: 44rem)": "3.25rem",
    },
    paddingInline: {
      default: "3rem",
      "@media (max-width: 44rem)": "1.25rem",
    },
    backgroundColor: "#06090f",
  },
  heroContent: {
    position: "relative",
    zIndex: 1,
    maxWidth: "41rem",
  },
  heroPill: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.65rem",
    paddingBlock: "0.42rem",
    paddingInline: "0.95rem",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(255, 255, 255, 0.14)",
    borderRadius: 9999,
    backgroundColor: "rgba(11, 13, 18, 0.8)",
    backdropFilter: "blur(8px)",
    WebkitBackdropFilter: "blur(8px)",
    fontFamily: fonts.mono,
    fontSize: "0.71rem",
    fontWeight: 500,
    letterSpacing: "0.09em",
    textTransform: "uppercase",
    whiteSpace: "nowrap",
    color: ef.fgBody,
    marginBottom: "1.9rem",
  },
  spark: {
    display: "inline-block",
    width: 6,
    height: 6,
    marginInline: 2,
    backgroundColor: ef.cyan,
    transform: "rotate(45deg)",
    boxShadow: "0 0 10px rgba(3, 223, 250, 0.75)",
    flexShrink: 0,
  },
  h1: {
    marginTop: 0,
    marginBottom: "1.45rem",
    fontSize: "clamp(2.55rem, 5.2vw, 4.2rem)",
    fontWeight: 600,
    lineHeight: 1.02,
    letterSpacing: "-0.048em",
    color: ef.fg,
  },
  cyan: {
    color: ef.cyan,
  },
  heroLead: {
    marginTop: 0,
    marginBottom: "2.25rem",
    maxWidth: "37.5rem",
    fontSize: "1.08rem",
    lineHeight: 1.65,
    color: "#c5cbd8",
  },
  strongText: {
    color: ef.fg,
    fontWeight: 550,
  },
  inlineCode: {
    display: "inline-flex",
    verticalAlign: "baseline",
    color: ef.fg,
    backgroundColor: "rgba(21, 25, 35, 0.92)",
    borderColor: ef.lineStrong,
    height: "auto",
    marginInline: "0.1rem",
    paddingBlock: "0.12rem",
    paddingInline: "0.44rem",
    fontSize: "0.86em",
  },
  ctaRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.85rem",
    marginBottom: "2.25rem",
  },
  ctaRowCenter: {
    justifyContent: "center",
    marginBottom: 0,
  },
  btnPrimary: {
    height: "2.75rem",
    paddingBlock: "0.65rem",
    paddingInline: "1.45rem",
    gap: "0.55rem",
    borderRadius: 6,
    fontSize: "0.9rem",
    fontWeight: 550,
    backgroundColor: {
      default: ef.fg,
      ":hover": ef.cyan,
    },
    borderColor: {
      default: ef.fg,
      ":hover": ef.cyan,
    },
    color: {
      default: "#06070a",
      ":hover": "#041016",
    },
    textDecoration: "none",
  },
  btnGhost: {
    height: "2.75rem",
    paddingBlock: "0.65rem",
    paddingInline: "1.45rem",
    gap: "0.55rem",
    borderRadius: 6,
    fontSize: "0.9rem",
    fontWeight: 500,
    backgroundColor: "rgba(11, 14, 21, 0.84)",
    backdropFilter: "blur(8px)",
    WebkitBackdropFilter: "blur(8px)",
    borderColor: {
      default: ef.lineStrong,
      ":hover": ef.cyanBorder,
    },
    color: {
      default: ef.fg,
      ":hover": ef.cyan,
    },
    textDecoration: "none",
  },
  btnSecondary: {
    height: "2.5rem",
    paddingBlock: "0.55rem",
    paddingInline: "1.2rem",
    gap: "0.45rem",
    borderRadius: 6,
    fontSize: "0.86rem",
    fontWeight: 500,
    backgroundColor: "rgba(11, 14, 21, 0.84)",
    borderColor: {
      default: ef.lineStrong,
      ":hover": ef.cyanBorder,
    },
    color: {
      default: ef.fg,
      ":hover": ef.cyan,
    },
    textDecoration: "none",
  },
  heroInstall: {
    maxWidth: "40rem",
  },
  metrics: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(4, minmax(0, 1fr))",
      "@media (max-width: 64rem)": "repeat(2, minmax(0, 1fr))",
    },
  },
  metric: {
    position: "relative",
    paddingBlock: "1.65rem",
    paddingInline: "1.85rem",
    borderRightWidth: 1,
    borderRightStyle: "solid",
    borderRightColor: ef.line,
    borderBottomWidth: {
      default: 0,
      "@media (max-width: 64rem)": 1,
    },
    borderBottomStyle: "solid",
    borderBottomColor: ef.line,
    "::before": GLOW_PSEUDO,
  },
  metricEvenMobile: {
    borderRightWidth: {
      default: 1,
      "@media (max-width: 64rem)": 0,
    },
  },
  metricBottomRow: {
    borderBottomWidth: 0,
  },
  metricLast: {
    borderRightWidth: 0,
    borderBottomWidth: 0,
  },
  metricVal: {
    fontFamily: fonts.mono,
    fontSize: "1.12rem",
    fontWeight: 600,
    color: ef.fg,
    marginBottom: "0.28rem",
    letterSpacing: "-0.02em",
  },
  metricLbl: {
    fontSize: "0.8rem",
    lineHeight: 1.45,
    color: ef.fgMuted,
  },
  sectionPad: {
    paddingBlock: {
      default: "5.25rem",
      "@media (max-width: 44rem)": "3.25rem",
    },
    paddingInline: {
      default: "3rem",
      "@media (max-width: 44rem)": "1.25rem",
    },
  },
  sectionTight: {
    paddingTop: {
      default: "4rem",
      "@media (max-width: 44rem)": "2.75rem",
    },
    paddingBottom: {
      default: "2.75rem",
      "@media (max-width: 44rem)": "1.9rem",
    },
    paddingInline: {
      default: "3rem",
      "@media (max-width: 44rem)": "1.25rem",
    },
  },
  eyebrow: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.55rem",
    fontFamily: fonts.mono,
    fontSize: "0.72rem",
    fontWeight: 500,
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    color: ef.fgMuted,
    marginTop: 0,
    marginBottom: "1.15rem",
  },
  h2: {
    marginTop: 0,
    marginBottom: "1.05rem",
    fontSize: "clamp(1.85rem, 3.2vw, 2.75rem)",
    fontWeight: 600,
    lineHeight: 1.07,
    letterSpacing: "-0.038em",
    color: ef.fg,
  },
  lead: {
    margin: 0,
    maxWidth: "42rem",
    fontSize: "1.03rem",
    lineHeight: 1.66,
    color: ef.fgBody,
  },
  headCenter: {
    textAlign: "center",
    maxWidth: "44rem",
    marginInline: "auto",
    marginBottom: "2.75rem",
  },
  leadCenter: {
    marginInline: "auto",
  },
  showcaseFrame: {
    position: "relative",
    maxWidth: "56rem",
    marginInline: "auto",
    padding: 1,
    borderRadius: 8,
    backgroundImage:
      "linear-gradient(135deg, rgba(3, 223, 250, 0.34), rgba(27, 30, 39, 0.92) 45%, rgba(3, 223, 250, 0.16))",
    "::before": GLOW_PSEUDO,
  },
  mcpBanner: {
    marginTop: "1rem",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "1rem",
    padding: "1.1rem 1.25rem",
  },
  mcpBannerBody: {
    minWidth: 0,
  },
  miniStrip: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(3, minmax(0, 1fr))",
      "@media (max-width: 64rem)": "1fr",
    },
    gap: "1.75rem",
    marginTop: "2.75rem",
    paddingTop: "2.25rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: ef.line,
  },
  miniTitle: {
    display: "block",
    fontSize: "0.92rem",
    fontWeight: 600,
    color: ef.fg,
    marginBottom: "0.35rem",
    letterSpacing: "-0.015em",
  },
  miniDesc: {
    display: "block",
    fontSize: "0.85rem",
    lineHeight: 1.58,
    color: ef.fgMuted,
  },
  headRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: "2rem",
    flexWrap: "wrap",
  },
  split: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1.15fr) minmax(0, 0.85fr)",
      "@media (max-width: 64rem)": "1fr",
    },
    gap: "1.75rem",
    marginTop: "2.65rem",
    alignItems: "stretch",
  },
  schematic: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: ef.lineStrong,
    borderRadius: 8,
    backgroundColor: "#0c0f16",
    padding: "1.75rem",
    "::before": GLOW_PSEUDO,
  },
  schTitle: {
    fontFamily: fonts.mono,
    fontSize: "0.7rem",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    color: ef.fgMuted,
    marginTop: 0,
    marginBottom: "1.35rem",
  },
  benchList: {
    display: "grid",
    gap: "1.25rem",
  },
  benchMeta: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: "1rem",
    fontSize: "0.81rem",
    marginBottom: "0.48rem",
    color: ef.fgBody,
  },
  benchVal: {
    fontFamily: fonts.mono,
    fontSize: "0.82rem",
    fontWeight: 600,
    color: ef.fg,
    whiteSpace: "nowrap",
  },
  benchTrack: {
    height: 7,
    backgroundColor: "#141925",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: ef.line,
    borderRadius: 999,
  },
  benchFillMuted: {
    backgroundColor: "#434c5e",
    minWidth: 6,
    borderRadius: 999,
  },
  benchFillAccent: {
    backgroundImage: "linear-gradient(90deg, #06b6d4, #03dffa)",
    boxShadow: "0 0 12px rgba(3, 223, 250, 0.45)",
    minWidth: 6,
    borderRadius: 999,
  },
  specList: {
    listStyle: "none",
    marginTop: "1.6rem",
    marginBottom: 0,
    paddingTop: "1.25rem",
    paddingInline: 0,
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: ef.line,
    display: "grid",
    gap: "0.62rem",
    fontFamily: fonts.mono,
    fontSize: "0.76rem",
    color: ef.fgBody,
  },
  specRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "1rem",
  },
  specKey: {
    color: ef.fgMuted,
  },
  inlineLink: {
    color: ef.cyan,
    textDecoration: {
      default: "none",
      ":hover": "underline",
    },
  },
  grid3: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(3, minmax(0, 1fr))",
      "@media (max-width: 64rem)": "repeat(2, minmax(0, 1fr))",
      "@media (max-width: 44rem)": "1fr",
    },
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: ef.line,
  },
  grid2: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      "@media (max-width: 44rem)": "1fr",
    },
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: ef.line,
  },
  cell: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    paddingBlock: {
      default: "2.15rem",
      "@media (max-width: 44rem)": "1.55rem",
    },
    paddingInline: {
      default: "2.35rem",
      "@media (max-width: 44rem)": "1.25rem",
    },
    borderRightWidth: {
      default: 1,
      "@media (max-width: 44rem)": 0,
    },
    borderRightStyle: "solid",
    borderRightColor: ef.line,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: ef.line,
    backgroundColor: {
      default: "transparent",
      ":hover": "rgba(255, 255, 255, 0.018)",
    },
    transitionProperty: "background-color",
    transitionDuration: "140ms",
    transitionTimingFunction: "ease",
    "::before": GLOW_PSEUDO,
  },
  cellLink: {
    color: "inherit",
    textDecoration: "none",
  },
  cellBadge: {
    display: "inline-block",
    fontFamily: fonts.mono,
    fontSize: "0.69rem",
    letterSpacing: "0.1em",
    color: ef.cyan,
    marginBottom: "0.8rem",
  },
  cellTitle: {
    marginTop: 0,
    marginBottom: "0.6rem",
    fontSize: "1.1rem",
    fontWeight: 600,
    letterSpacing: "-0.02em",
    color: ef.fg,
  },
  cellDesc: {
    margin: 0,
    fontSize: "0.91rem",
    lineHeight: 1.62,
    color: ef.fgBody,
  },
  cellTagRow: {
    marginTop: "auto",
    paddingTop: "1.2rem",
  },
  cellTag: {
    fontFamily: fonts.mono,
    fontSize: "0.7rem",
    color: ef.fgMuted,
    borderColor: ef.lineStrong,
    borderRadius: 4,
    paddingBlock: "0.2rem",
    paddingInline: "0.55rem",
  },
  struck: {
    color: ef.red,
    textDecoration: "line-through",
    textDecorationThickness: "1.5px",
    fontFamily: fonts.mono,
    fontSize: "0.85em",
    marginInlineStart: "0.45rem",
  },
  bridge: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      "@media (max-width: 64rem)": "1fr",
    },
  },
  bridgeCol: {
    paddingBlock: {
      default: "2.5rem",
      "@media (max-width: 44rem)": "1.85rem",
    },
    paddingInline: {
      default: "3rem",
      "@media (max-width: 44rem)": "1.25rem",
    },
    borderRightWidth: {
      default: 1,
      "@media (max-width: 64rem)": 0,
    },
    borderRightStyle: "solid",
    borderRightColor: ef.line,
  },
  bridgeColLast: {
    borderRightWidth: 0,
    borderTopWidth: {
      default: 0,
      "@media (max-width: 64rem)": 1,
    },
    borderTopStyle: "solid",
    borderTopColor: ef.line,
  },
  bridgeTitle: {
    marginTop: 0,
    marginBottom: "1.2rem",
    fontFamily: fonts.mono,
    fontSize: "0.76rem",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    color: ef.fgMuted,
  },
  docList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gap: "0.6rem",
  },
  docLink: {
    position: "relative",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: "1rem",
    paddingBlock: "0.68rem",
    paddingInline: "0.95rem",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: ef.line,
    borderRadius: 6,
    backgroundColor: "#0c0f16",
    color: {
      default: ef.fg,
      ":hover": ef.cyan,
    },
    fontSize: "0.88rem",
    textDecoration: "none",
    transitionProperty: "color",
    transitionDuration: "130ms",
    "::before": GLOW_PSEUDO,
  },
  docGroup: {
    fontFamily: fonts.mono,
    fontSize: "0.72rem",
    color: ef.fgMuted,
    whiteSpace: "nowrap",
  },
  pkgChips: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.55rem",
  },
  pkgChip: {
    position: "relative",
    fontFamily: fonts.mono,
    fontSize: "0.78rem",
    color: {
      default: ef.fgBody,
      ":hover": ef.cyan,
    },
    backgroundColor: "#0c0f16",
    borderColor: ef.line,
    borderRadius: 5,
    paddingBlock: "0.38rem",
    paddingInline: "0.72rem",
    textDecoration: "none",
    "::before": GLOW_PSEUDO,
  },
  finalCta: {
    textAlign: "center",
    paddingBlock: "5.5rem",
    paddingInline: "2rem",
    backgroundImage: "radial-gradient(520px 260px at 50% 45%, rgba(3, 223, 250, 0.08), transparent 72%)",
  },
  finalLogo: {
    width: "4rem",
    height: "auto",
    marginBottom: "1.4rem",
    filter: "drop-shadow(0 0 18px rgba(3, 223, 250, 0.25))",
  },
  finalHeading: {
    marginTop: 0,
    marginBottom: "0.9rem",
    fontSize: "clamp(1.8rem, 3.2vw, 2.55rem)",
    fontWeight: 600,
    letterSpacing: "-0.04em",
    color: ef.fg,
  },
  finalCopy: {
    marginTop: 0,
    marginInline: "auto",
    marginBottom: "2.15rem",
    maxWidth: "35rem",
    color: ef.fgBody,
    fontSize: "0.98rem",
    lineHeight: 1.62,
  },
});

const Ticks = () => (
  <>
    <span {...sx(styles.tick, styles.tickTL)} aria-hidden="true" />
    <span {...sx(styles.tick, styles.tickTR)} aria-hidden="true" />
    <span {...sx(styles.tick, styles.tickBL)} aria-hidden="true" />
    <span {...sx(styles.tick, styles.tickBR)} aria-hidden="true" />
  </>
);

export default function Home(props: BludPageProps) {
  const startHref = props.guides[0]?.href ?? `${props.root}guide/getting-started.html`;
  const sandboxesHref = `${props.root}guide/sandboxes.html`;
  const benchHref = `${props.root}guide/benchmarks.html`;
  const repoHref = props.repository || "https://github.com/ryuzcorp/elmofire";

  return (
    <div {...cxSx(theme("dark"), elmofireColors, elmofireFonts, elmofireRadii, styles.page)}>
      <GlowTracker />
      <div {...sx(styles.rail)}>
        {/* HERO — Full-bleed interactive 3D ship + fluid ocean */}
        <section {...sx(styles.band, styles.hero)}>
          <Ticks />
          <HeroShip3D posterSrc={`${props.root}media/ship-poster.webp`} />
          <div {...sx(styles.heroContent)}>
            <div {...sx(styles.heroPill)}>
              <span {...sx(styles.spark)} aria-hidden="true" />
              <span>Open-Source · Apache-2.0</span>
            </div>
            <h1 {...sx(styles.h1)}>
              Workers and microVMs.
              <br />
              <span {...sx(styles.cyan)}>On your own servers.</span>
            </h1>
            <p {...sx(styles.heroLead)}>
              Self-hosted Cloudflare Worker APIs, Durable Objects, SQLite, R2, and{" "}
              <strong {...sx(styles.strongText)}>Firecracker sandboxes</strong> — packed into a single 7.8 MiB binary with zero Docker and stock{" "}
              <kbd {...cxSx(kbd(), styles.inlineCode)}>void</kbd> CLI compatibility.
            </p>
            <div {...sx(styles.ctaRow)}>
              <a
                {...cxSx(button({ variant: "default", size: "lg" }), styles.btnPrimary)}
                href={startHref}
              >
                Get started →
              </a>
              <a
                {...cxSx(button({ variant: "outline", size: "lg" }), styles.btnGhost)}
                href={repoHref}
                rel="noopener"
              >
                View on GitHub
              </a>
            </div>
            <div {...sx(styles.heroInstall)}>
              <InstallBar />
            </div>
          </div>
        </section>

        {/* MEASURED PRODUCTION METRICS BAR */}
        <section {...sx(styles.band, styles.metrics)} aria-label="Measured production benchmarks">
          <div data-ef-glow="" {...sx(styles.metric)}>
            <div {...sx(styles.metricVal, styles.cyan)}>6.1 ms</div>
            <div {...sx(styles.metricLbl)}>Snapshot restore median (n=5)</div>
          </div>
          <div data-ef-glow="" {...sx(styles.metric, styles.metricEvenMobile)}>
            <div {...sx(styles.metricVal)}>243.4 ms</div>
            <div {...sx(styles.metricLbl)}>Cold op:exec p50 (p99 257.1 ms)</div>
          </div>
          <div data-ef-glow="" {...sx(styles.metric, styles.metricBottomRow)}>
            <div {...sx(styles.metricVal)}>4.7 MiB</div>
            <div {...sx(styles.metricLbl)}>Idle RSS · 7.8 MiB binary</div>
          </div>
          <div data-ef-glow="" {...sx(styles.metric, styles.metricLast)}>
            <div {...sx(styles.metricVal)}>Zero Docker</div>
            <div {...sx(styles.metricLbl)}>17 MiB KVM + /dev/fuse kernel</div>
          </div>
        </section>

        {/* DEPLOY WITH ONE COMMAND */}
        <section id="workflow" {...sx(styles.band, styles.sectionPad)}>
          <Ticks />
          <div {...sx(styles.headCenter)}>
            <p {...sx(styles.eyebrow)}>
              <span {...sx(styles.spark)} aria-hidden="true" />
              <span>One Workflow</span>
            </p>
            <h2 {...sx(styles.h2)}>Deploy with one command.</h2>
            <p {...sx(styles.lead, styles.leadCenter)}>
              Point the stock <kbd {...cxSx(kbd(), styles.inlineCode)}>void</kbd> CLI at your instance to ship Workers, manage encrypted secrets, run Firecracker CI builds, and spin up agent sandboxes.
            </p>
          </div>
          <div data-ef-glow="" {...sx(styles.showcaseFrame)}>
            <CliPreview />
          </div>
          <div {...sx(styles.miniStrip)}>
            <div>
              <strong {...sx(styles.miniTitle)}>Stock void@1.22.0 CLI</strong>
              <span {...sx(styles.miniDesc)}>
                Discovery, deploy, rollback, secrets, Zero Trust, and tail logs out of the box.
              </span>
            </div>
            <div>
              <strong {...sx(styles.miniTitle)}>Git PR Previews &amp; SSE Logs</strong>
              <span {...sx(styles.miniDesc)}>
                Automatic preview URLs on pull requests with live push-streamed Firecracker CI logs.
              </span>
            </div>
            <div>
              <strong {...sx(styles.miniTitle)}>Encrypted S3 / R2 Backups</strong>
              <span {...sx(styles.miniDesc)}>
                Online WAL SQLite snapshots with AES-256 encryption and one-command restore.
              </span>
            </div>
          </div>
          <div data-ef-glow="" {...sx(styles.schematic, styles.mcpBanner)}>
            <div {...sx(styles.mcpBannerBody)}>
              <strong {...sx(styles.miniTitle)}>
                Built-in MCP Server · <span {...sx(styles.cyan)}>28 tools · OAuth 2.1 + PKCE</span>
              </strong>
              <span {...sx(styles.miniDesc)}>
                Operate Elmofire directly from Claude Code, Cursor, or VS Code — opt-in via{" "}
                <kbd {...cxSx(kbd(), styles.inlineCode)}>ELMO_MCP_ENABLED=true</kbd> with{" "}
                <kbd {...cxSx(kbd(), styles.inlineCode)}>diagnose_project</kbd>, resources, prompts, and scoped mutations.
              </span>
            </div>
            <a
              {...cxSx(button({ variant: "outline", size: "sm" }), styles.btnSecondary)}
              href="guide/mcp.html"
            >
              MCP docs →
            </a>
          </div>
        </section>

        {/* FIRECRACKER MICROVMS & AGENT SANDBOXES */}
        <section id="sandboxes" {...sx(styles.band, styles.sectionPad)}>
          <Ticks />
          <div {...sx(styles.headRow)}>
            <div>
              <p {...sx(styles.eyebrow)}>
                <span {...sx(styles.spark)} aria-hidden="true" />
                <span>Firecracker MicroVMs</span>
              </p>
              <h2 {...sx(styles.h2)}>
                Every agent gets a machine.
                <br />
                <span {...sx(styles.cyan)}>Wake it in 6 milliseconds.</span>
              </h2>
              <p {...sx(styles.lead)}>
                Run untrusted code, AI agent loops, and{" "}
                <kbd {...cxSx(kbd(), styles.inlineCode)}>@cloudflare/computer</kbd> workloads inside hardware-isolated Linux microVMs — using the stock{" "}
                <kbd {...cxSx(kbd(), styles.inlineCode)}>void/sandbox</kbd> SDK and{" "}
                <kbd {...cxSx(kbd(), styles.inlineCode)}>ctx.container</kbd> bindings with zero custom wrappers.
              </p>
            </div>
            <div>
              <a
                {...cxSx(button({ variant: "outline", size: "default" }), styles.btnSecondary)}
                href={sandboxesHref}
              >
                Sandbox API docs →
              </a>
            </div>
          </div>

          <div {...sx(styles.split)}>
            <ContainerInspector />
            <div data-ef-glow="" {...sx(styles.schematic)}>
              <div>
                <p {...sx(styles.schTitle)}>Measured on Production KVM</p>
                <div {...sx(styles.benchList)}>
                  {BENCH_BARS.map((b) => (
                    <div key={b.label}>
                      <div {...sx(styles.benchMeta)}>
                        <span>{b.label}</span>
                        <strong {...sx(styles.benchVal, b.accent && styles.cyan)}>{b.val}</strong>
                      </div>
                      <div {...cxSx(progressTrack(), styles.benchTrack)}>
                        <div
                          {...cxSx(
                            progressIndicator(),
                            b.accent ? styles.benchFillAccent : styles.benchFillMuted,
                          )}
                          style={`width:${b.pct}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <ul {...sx(styles.specList)}>
                <li {...sx(styles.specRow)}>
                  <span {...sx(styles.specKey)}>HTTP 200 cold start</span>
                  <span>252.1 ms p50 · 281.7 ms p99</span>
                </li>
                <li {...sx(styles.specRow)}>
                  <span {...sx(styles.specKey)}>Snapshot create</span>
                  <span>218.3 ms (13.6 KiB state)</span>
                </li>
                <li {...sx(styles.specRow)}>
                  <span {...sx(styles.specKey)}>Host transport</span>
                  <span>virtio-vsock (zero TAP/bridge)</span>
                </li>
                <li {...sx(styles.specRow)}>
                  <span {...sx(styles.specKey)}>Guest kernel</span>
                  <span>17 MiB vmlinux + /dev/fuse</span>
                </li>
                <li {...sx(styles.specRow)}>
                  <span {...sx(styles.specKey)}>Reproduce</span>
                  <a href={benchHref} {...sx(styles.inlineLink)}>
                    ./scripts/bench-workers.sh →
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* CLOUDFLARE WORKER APIS */}
        <section id="worker-apis" {...sx(styles.band)}>
          <Ticks />
          <div {...sx(styles.sectionTight)}>
            <p {...sx(styles.eyebrow)}>
              <span {...sx(styles.spark)} aria-hidden="true" />
              <span>Edge Primitives</span>
            </p>
            <h2 {...sx(styles.h2)}>Standard Worker APIs. Zero lock-in.</h2>
            <p {...sx(styles.lead)}>
              Keep the Cloudflare developer model you already know — Workers, Durable Objects, SQLite, KV, and R2 — running natively on your own Linux servers. Compiled to a lean standalone binary in Blood alongside the Blade runtime.
            </p>
          </div>
          <div {...sx(styles.grid3)}>
            {WORKER_APIS.map((item) => (
              <article key={item.title} data-ef-glow="" {...sx(styles.cell)}>
                <h3 {...sx(styles.cellTitle)}>{item.title}</h3>
                <p {...sx(styles.cellDesc)}>{item.desc}</p>
                <div {...sx(styles.cellTagRow)}>
                  <span {...cxSx(badge({ variant: "outline" }), styles.cellTag)}>{item.tag}</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* PROVEN IN PRODUCTION */}
        <section id="proven" {...sx(styles.band)}>
          <Ticks />
          <div {...sx(styles.sectionTight)}>
            <p {...sx(styles.eyebrow)}>
              <span {...sx(styles.spark)} aria-hidden="true" />
              <span>Proven Workloads</span>
            </p>
            <h2 {...sx(styles.h2)}>Real apps running on Elmofire today.</h2>
          </div>
          <div {...sx(styles.grid2)}>
            {PROVEN_APPS.map((item) => (
              <a
                key={item.title}
                data-ef-glow=""
                {...sx(styles.cell, styles.cellLink)}
                href={item.href.startsWith("http") ? item.href : `${props.root}${item.href}`}
                rel={item.href.startsWith("http") ? "noopener" : undefined}
              >
                <span {...sx(styles.cellBadge)}>{item.badge}</span>
                <h3 {...sx(styles.cellTitle)}>{item.title} →</h3>
                <p {...sx(styles.cellDesc)}>{item.desc}</p>
                <div {...sx(styles.cellTagRow)}>
                  <span {...cxSx(badge({ variant: "outline" }), styles.cellTag)}>{item.tag}</span>
                </div>
              </a>
            ))}
          </div>
        </section>

        {/* SECURITY BUILT-IN */}
        <section id="security" {...sx(styles.band)}>
          <Ticks />
          <div {...sx(styles.sectionTight)}>
            <p {...sx(styles.eyebrow)}>
              <span {...sx(styles.spark)} aria-hidden="true" />
              <span>Security Built-In</span>
            </p>
            <h2 {...sx(styles.h2)}>Fail-closed by default.</h2>
            <p {...sx(styles.lead)}>
              No passwords, no silent fallbacks, and no shared container daemons. Every control-plane and execution boundary fails closed when misconfigured.
            </p>
          </div>
          <div {...sx(styles.grid2)}>
            {SECURITY_ITEMS.map((item) => (
              <article key={item.title} data-ef-glow="" {...sx(styles.cell)}>
                <h3 {...sx(styles.cellTitle)}>
                  {item.title}
                  {item.struck ? <span {...sx(styles.struck)}>{item.struck}</span> : null}
                </h3>
                <p {...sx(styles.cellDesc)}>{item.desc}</p>
                <div {...sx(styles.cellTagRow)}>
                  <span {...cxSx(badge({ variant: "outline" }), styles.cellTag)}>{item.tag}</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* BUILT FOR — 3 DEPLOYMENT MODES */}
        <section id="use-cases" {...sx(styles.band)}>
          <Ticks />
          <div {...sx(styles.sectionTight)}>
            <p {...sx(styles.eyebrow)}>
              <span {...sx(styles.spark)} aria-hidden="true" />
              <span>Your Infrastructure</span>
            </p>
            <h2 {...sx(styles.h2)}>One engine. Three ways to run it.</h2>
          </div>
          <div {...sx(styles.grid3)}>
            {DEPLOY_MODES.map((item) => (
              <article key={item.title} data-ef-glow="" {...sx(styles.cell)}>
                <span {...sx(styles.cellBadge)}>{item.label}</span>
                <h3 {...sx(styles.cellTitle)}>{item.title}</h3>
                <p {...sx(styles.cellDesc)}>{item.desc}</p>
                <div {...sx(styles.cellTagRow)}>
                  <span {...cxSx(badge({ variant: "outline" }), styles.cellTag)}>{item.tag}</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* DOCS & REFERENCE */}
        <section {...sx(styles.band)}>
          <Ticks />
          <div {...sx(styles.bridge)}>
            <div {...sx(styles.bridgeCol)}>
              <h3 {...sx(styles.bridgeTitle)}>Documentation</h3>
              <ul {...sx(styles.docList)}>
                {props.guides.map((g) => (
                  <li key={g.href}>
                    <a data-ef-glow="" href={g.href} {...sx(styles.docLink)}>
                      <span>{g.title}</span>
                      <small {...sx(styles.docGroup)}>{g.group} →</small>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div {...sx(styles.bridgeCol, styles.bridgeColLast)}>
              <h3 {...sx(styles.bridgeTitle)}>Internal Packages ({props.namespaces.length})</h3>
              <div {...sx(styles.pkgChips)}>
                {props.namespaces.map((ns) => (
                  <a
                    key={ns.name}
                    data-ef-glow=""
                    {...cxSx(badge({ variant: "outline" }), styles.pkgChip)}
                    href={ns.href}
                  >
                    {ns.name}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section {...sx(styles.band, styles.finalCta)}>
          <Ticks />
          <img
            {...sx(styles.finalLogo)}
            src={`${props.root}media/logo-icon.webp`}
            alt=""
            width="64"
            height="64"
            loading="lazy"
          />
          <h2 {...sx(styles.finalHeading)}>Own your edge. Set sail.</h2>
          <p {...sx(styles.finalCopy)}>
            Open-source under Apache-2.0. Bootstrap a VPS in minutes and run Workers, Durable Objects, and Firecracker sandboxes on your own terms.
          </p>
          <div {...sx(styles.ctaRow, styles.ctaRowCenter)}>
            <a
              {...cxSx(button({ variant: "default", size: "lg" }), styles.btnPrimary)}
              href={startHref}
            >
              Read the docs →
            </a>
            <a
              {...cxSx(button({ variant: "outline", size: "lg" }), styles.btnGhost)}
              href={repoHref}
              rel="noopener"
            >
              GitHub Repository
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
