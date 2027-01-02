import { CliPreview } from "./_components/CliPreview.tsx";
import { ContainerInspector } from "./_components/ContainerInspector.tsx";
import { InstallBar } from "./_components/InstallBar.tsx";
import type { BludPageProps } from "./_components/types.ts";

export const meta = {
  title: "Elmofire — Self-hosted Cloudflare Workers & Firecracker PaaS",
  description: "Self-hosted Cloudflare Workers & Firecracker microVM PaaS written in Blood. Durable Objects, D1/SQLite, KV, R2, @cloudflare/computer, p99 282 ms cold starts, and stock void CLI — zero Docker.",
  layout: "full",
  footer: true,
  markdown: `# Elmofire

Self-hosted Cloudflare Workers & Firecracker microVM PaaS written in Blood.

Elmofire runs Cloudflare Worker APIs (Workers, Durable Objects, SQLite/D1, KV, R2, Queues, Cron, Static Assets), \`@cloudflare/computer\` agent computers with real \`/dev/fuse\`, hardware-isolated Firecracker CI builds, and Cloudflare Containers on Firecracker microVMs without Docker — controlled by a headless Void-compatible API and the stock \`void\` CLI.

## Measured Production Numbers

- Firecracker HTTP 200 cold start: **252 ms p50 / 282 ms p99** (1 vCPU / 256 MiB, \`n=100/100\`)
- Firecracker \`op:exec\` cold start: **243 ms p50 / 257 ms p99** (\`n=50/50\`)
- Custom KVM + FUSE guest kernel: **17 MiB** (\`vmlinux-6.6.75-x86_64\`)
- Container daemon required: **None** (zero Docker)

## Install

\`\`\`sh
mise use -g github:ryuzcorp/elmofire
\`\`\`

## Documentation

- [Getting Started](guide/getting-started.md)
- [Cloudflare Worker APIs](guide/worker-apis.md)
- [Containers on Firecracker](guide/containers.md)
- [Agent Computers (@cloudflare/computer)](guide/agent-computers.md)
- [Firecracker CI Builds & Logs](guide/ci-builds.md)
- [Deploy cloudflare-os on Elmofire](guide/deploy-cloudflare-os.md)
- [Elmofire vs Coolify, Dokku & Kamal](guide/elmofire-vs-docker-paas.md)
- [Self-Hosted Agent Sandboxes (Firecracker vs Docker)](guide/firecracker-agent-sandboxes.md)
- [Void CLI, Teams & Git](guide/void-cli.md)
- [Security Model](guide/security.md)
- [Self-Hosting](guide/self-hosting.md)
`,
};

const Ticks = () => (
  <>
    <span class="ef-tick ef-tick-tl" aria-hidden="true" />
    <span class="ef-tick ef-tick-tr" aria-hidden="true" />
    <span class="ef-tick ef-tick-bl" aria-hidden="true" />
    <span class="ef-tick ef-tick-br" aria-hidden="true" />
  </>
);

const WORKER_APIS = [
  {
    num: "01",
    title: "Workers",
    desc: "Standard ES modules and fetch() handlers executed natively on BLADE, plus pure Blood Workers compiled to native code.",
    tag: "fetch() · Web Streams · ESM",
  },
  {
    num: "02",
    title: "Durable Objects",
    desc: "Strongly consistent stateful actors with WebSocket hibernation, alarms, and per-object transactional storage.",
    tag: "ctx.storage · WebSockets · Alarms",
  },
  {
    num: "03",
    title: "SQLite / D1",
    desc: "Embedded relational databases bound directly to Workers with zero external database servers to manage.",
    tag: "env.DB.prepare() · WAL",
  },
  {
    num: "04",
    title: "KV & R2",
    desc: "Low-latency key-value reads and S3-style object buckets backed by content-addressed local storage.",
    tag: "env.KV · env.BUCKET",
  },
  {
    num: "05",
    title: "Queues & Cron",
    desc: "Scheduled triggers and background job pipelines coordinated natively inside the control plane.",
    tag: "scheduled() · queue()",
  },
  {
    num: "06",
    title: "Static Assets",
    desc: "Immutable hashed client bundles, SPA fallbacks, and SSR apps like Astro / EmDash served directly from the edge.",
    tag: "env.ASSETS · Passthrough",
  },
];

const SECURITY_ITEMS = [
  {
    num: "01",
    title: "Passkeys only",
    struck: "passwords",
    desc: "WebAuthn P-256 passkeys are the sole login credential. Email OTP never signs you in — it only authorizes passkey enrollment and key rotation.",
    tag: "WebAuthn P-256 · bxum.auth",
  },
  {
    num: "02",
    title: "Fail-closed secrets",
    struck: "",
    desc: "ELMO_INTERNAL_SECRET and ELMO_BOOTSTRAP_SECRET reject unsigned uploads, internal routes, and owner claim whenever unset. Project secrets are AES-256-GCM sealed.",
    tag: "AES-256-GCM · 0600 files",
  },
  {
    num: "03",
    title: "Zero Trust & RBAC",
    struck: "",
    desc: "Gate any project or preview deployment behind passkey sessions with one command, alongside team roles and scoped deploy tokens.",
    tag: "void zero-trust · RBAC",
  },
  {
    num: "04",
    title: "KVM & bubblewrap isolation",
    struck: "",
    desc: "Remote Git builds execute inside bubblewrap jails while Cloudflare Containers run inside hardware-isolated Firecracker microVMs on KVM.",
    tag: "bwrap · Firecracker KVM",
  },
];

const PROVEN_APPS = [
  {
    num: "LIVE APP",
    title: "cloudflare-os",
    desc: "Running on cloudflare-os.elmofire.com with Cap'n Web WebSocket RPC, SQLite Durable Objects, KV, R2, and bundled blueprints.",
    tag: "WSS RPC · SQLite DO · R2/KV",
    href: "https://cloudflare-os.elmofire.com",
  },
  {
    num: "AGENT COMPUTERS",
    title: "@cloudflare/computer",
    desc: "Full Tier 3 computerd execution inside Firecracker microVMs with a custom 17 MiB KVM + real /dev/fuse kernel.",
    tag: "Tier 3 · /dev/fuse · vsock",
    href: "guide/agent-computers.html",
  },
  {
    num: "HARDWARE CI",
    title: "Firecracker CI Builds",
    desc: "Isolate untrusted Git builds in ephemeral microVMs with SSE live logs, persistent flock-safe ext4 npm cache, and commit statuses.",
    tag: "p99 257 ms exec · SSE logs",
    href: "guide/ci-builds.html",
  },
  {
    num: "REAL-WORLD APPS",
    title: "EmDash & Ember",
    desc: "Deploy Astro 7 SSR CMSs, real-time Durable Object apps, and static sites using the unmodified stock void@1.22.0 CLI.",
    tag: "Astro 7 · void CLI · Zero Docker",
    href: "guide/worker-apis.html",
  },
];

const USE_CASES = [
  {
    num: "01 / SELF-HOSTING",
    title: "Ordinary self-hosting, upgraded",
    desc: "Run CMSs (EmDash), real-time chat (Ember), personal APIs, and static sites on one VPS with automatic *.yourdomain.com wildcard routing.",
    tag: "1 VPS · Wildcard HTTPS",
  },
  {
    num: "02 / HEADLESS PAAS",
    title: "Build your own PaaS frontend",
    desc: "Elmofire is headless-first with a complete Void-compatible HTTP API. Wrap it with your own dashboard, billing, onboarding, and domain.",
    tag: "Headless API · Bring your UI",
  },
  {
    num: "03 / TEAM CLOUD",
    title: "Private team cloud on your hardware",
    desc: "Give your team branch previews, RBAC, passkey authentication, Zero Trust protection, and live tail logs inside your own VPC or homelab.",
    tag: "Teams · Previews · Tail logs",
  },
  {
    num: "04 / EDGE + MICROVM",
    title: "Edge Workers + Firecracker lab",
    desc: "Pair millisecond Workers and Durable Objects with full Linux Firecracker microVMs for sandboxes, AI agents, and custom runtimes.",
    tag: "Workers + KVM Containers",
  },
];

export default function Home(props: BludPageProps) {
  const startHref = props.guides[0]?.href ?? `${props.root}guide/getting-started.html`;
  const refHref = props.namespaces[0]?.href ?? `${props.root}api/elmo.core/index.html`;
  const repoHref = props.repository || "https://github.com/ryuzcorp/elmofire";

  return (
    <div class="ef-page">
      <div class="ef-rail">
        {/* HERO */}
        <section class="ef-band ef-hero">
          <Ticks />
          <div class="ef-hero-grid">
            <div>
              <div class="ef-hero-pill">
                <span class="ef-spark" aria-hidden="true" />
                <span>
                  Elmofire {props.version || "0.1"} · Written in Blood · Apache-2.0
                </span>
              </div>
              <h1 class="ef-h1">
                Self-hosted edge PaaS,
                <br />
                <span class="ef-cyan">written in Blood.</span>
              </h1>
              <p class="ef-hero-lead">
                Run Cloudflare Worker APIs, Durable Objects, SQLite/D1, KV, R2, and{" "}
                <strong>Firecracker microVM Containers</strong> on your own servers — with zero Docker and full{" "}
                <code>void</code> CLI compatibility.
              </p>
              <div class="ef-cta-row">
                <a class="ef-btn ef-btn-primary" href={startHref}>
                  Get started →
                </a>
                <a class="ef-btn ef-btn-ghost" href={refHref}>
                  API Reference
                </a>
              </div>
              <InstallBar />
            </div>

            <div class="ef-hero-crest ef-hero-ship">
              <Ticks />
              <div class="ef-ship-frame">
                <video
                  class="ef-ship-video"
                  autoplay
                  loop
                  muted
                  playsinline
                  preload="metadata"
                  poster={`${props.root}media/ship-poster.webp`}
                  width="960"
                  height="720"
                  aria-label="3D Elmofire ship with cyan St. Elmo's Fire electric arcs on its three masts"
                >
                  <source src={`${props.root}media/ship-loop.webm`} type="video/webm" />
                  <source src={`${props.root}media/ship-loop.mp4`} type="video/mp4" />
                </video>
                <img
                  class="ef-ship-poster"
                  src={`${props.root}media/ship-poster.webp`}
                  alt="3D Elmofire ship with cyan St. Elmo's Fire electric arcs on its three masts"
                  width="960"
                  height="720"
                  fetchpriority="high"
                />
                <div class="ef-ship-vignette" aria-hidden="true" />
              </div>
              <div class="ef-crest-meta">
                <span>FIRECRACKER KVM · 17 MiB KERNEL</span>
                <span class="ef-cyan">p99 282 ms</span>
              </div>
            </div>
          </div>
        </section>

        {/* METRICS STRIP */}
        <section class="ef-band ef-metrics" aria-label="Platform benchmarks and highlights">
          <div class="ef-metric">
            <div class="ef-metric-val">252 ms p50</div>
            <div class="ef-metric-lbl">Firecracker cold start (p99 282 ms)</div>
          </div>
          <div class="ef-metric">
            <div class="ef-metric-val">17 MiB Kernel</div>
            <div class="ef-metric-lbl">KVM + /dev/fuse, zero Docker</div>
          </div>
          <div class="ef-metric">
            <div class="ef-metric-val">1 Binary</div>
            <div class="ef-metric-lbl">Control plane, proxy, WS relay</div>
          </div>
          <div class="ef-metric">
            <div class="ef-metric-val">void@1.22.0</div>
            <div class="ef-metric-lbl">Stock CLI, passkeys only</div>
          </div>
        </section>

        {/* PROVEN WITH REAL APPS */}
        <section id="proven" class="ef-band">
          <Ticks />
          <div class="ef-section-pad ef-section-tight">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>00 // Proven in Production</span>
            </p>
            <h2 class="ef-h2">Real Cloudflare workloads. Self-hosted today.</h2>
          </div>
          <div class="ef-grid-2 ef-proof-grid">
            {PROVEN_APPS.map((item) => (
              <a
                key={item.title}
                class="ef-cell ef-cell-link"
                href={item.href.startsWith("http") ? item.href : `${props.root}${item.href}`}
                rel={item.href.startsWith("http") ? "noopener" : undefined}
              >
                <span class="ef-cell-num">{item.num}</span>
                <h3>{item.title} →</h3>
                <p>{item.desc}</p>
                <span class="ef-cell-tag">{item.tag}</span>
              </a>
            ))}
          </div>
        </section>

        {/* CLOUDFLARE WORKER APIS */}
        <section id="worker-apis" class="ef-band">
          <Ticks />
          <div class="ef-section-pad">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>01 // Cloudflare Worker APIs</span>
            </p>
            <h2 class="ef-h2">Standard edge primitives. Local native speed.</h2>
            <p class="ef-lead">
              Deploy standard Cloudflare Workers apps — from Astro + EmDash CMS to real-time Durable Object apps like Ember — directly onto your own hardware via BLADE.
            </p>
          </div>
          <div class="ef-grid-3">
            {WORKER_APIS.map((item) => (
              <article key={item.num} class="ef-cell">
                <span class="ef-cell-num">{item.num}</span>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
                <span class="ef-cell-tag">{item.tag}</span>
              </article>
            ))}
          </div>
        </section>

        {/* CLOUDFLARE CONTAINERS ON FIRECRACKER */}
        <section id="containers" class="ef-band ef-section-pad">
          <Ticks />
          <p class="ef-eyebrow">
            <span class="ef-spark" aria-hidden="true" />
            <span>02 // Cloudflare Containers on Firecracker</span>
          </p>
          <h2 class="ef-h2">
            Real Linux microVMs. <span class="ef-cyan">Zero Docker daemon.</span>
          </h2>
          <p class="ef-lead">
            Elmofire implements Cloudflare's <code>ctx.container</code> API on top of Firecracker microVMs over KVM — giving every container a dedicated kernel, writable ext4 scratch disk, and hardware isolation.
          </p>

          <div class="ef-split">
            <ContainerInspector />
            <div class="ef-schematic">
              <p class="ef-sch-title">Request Isolation Path</p>
              <div class="ef-stack-node">
                <div class="ef-stack-name">elmo edge proxy</div>
                <div class="ef-stack-sub">Wildcard *.domain TLS · Zero Trust check</div>
              </div>
              <div class="ef-stack-arrow">↓</div>
              <div class="ef-stack-node">
                <div class="ef-stack-name">BLADE Worker + Durable Object</div>
                <div class="ef-stack-sub">ctx.container.start() · getTcpPort()</div>
              </div>
              <div class="ef-stack-arrow">↓</div>
              <div class="ef-stack-node" data-accent="true">
                <div class="ef-stack-name">Firecracker microVM (KVM)</div>
                <div class="ef-stack-sub">vmlinux · rootfs · writable ext4 scratch</div>
              </div>
              <ul class="ef-spec-list">
                <li>
                  <span>Runtime</span>
                  <span class="ef-cyan">Firecracker v1.19+</span>
                </li>
                <li>
                  <span>Container daemon</span>
                  <span>None required</span>
                </li>
                <li>
                  <span>Filesystem</span>
                  <span>Per-VM ext4 scratch</span>
                </li>
                <li>
                  <span>Lifecycle</span>
                  <span>Auto-sleep + cold wake</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* WRITTEN IN BLOOD & SELF-HOSTING */}
        <section id="self-hosting" class="ef-band ef-section-pad">
          <Ticks />
          <p class="ef-eyebrow">
            <span class="ef-spark" aria-hidden="true" />
            <span>03 // Written in Blood · Self-Hosting</span>
          </p>
          <h2 class="ef-h2">One native stack. Run it anywhere.</h2>
          <p class="ef-lead">
            Built end-to-end in Blood on <code>bxum</code> and <code>blade</code> — no JVM, no heavy orchestrator, no cloud lock-in. Install with <code>mise</code>, run via GHCR Docker, or drop a binary onto Linux amd64/arm64.
          </p>

          <div class="ef-flow">
            <div class="ef-flow-card">
              <span class="ef-cell-num">CONTROL PLANE</span>
              <h3>elmo</h3>
              <p>Single native Blood binary serving the Void API, SQLite state, artifact store, OAuth/passkeys, and tenant proxy.</p>
            </div>
            <div class="ef-flow-arrow" aria-hidden="true">
              →
            </div>
            <div class="ef-flow-card" data-accent="true">
              <span class="ef-cell-num">EXECUTION</span>
              <h3>blade + kvm</h3>
              <p>Per-project isolated Worker runtimes, Durable Objects, SQLite/D1, and Firecracker microVM Containers.</p>
            </div>
            <div class="ef-flow-arrow" aria-hidden="true">
              →
            </div>
            <div class="ef-flow-card">
              <span class="ef-cell-num">EDGE ROUTING</span>
              <h3>*.yourdomain.com</h3>
              <p>Automatic production, branch preview, and custom domain routing with WebSockets and asset passthrough.</p>
            </div>
          </div>
        </section>

        {/* VOID CLI, TEAMS & GIT */}
        <section id="void-cli" class="ef-band ef-section-pad">
          <Ticks />
          <p class="ef-eyebrow">
            <span class="ef-spark" aria-hidden="true" />
            <span>04 // Void CLI · Teams · Git</span>
          </p>
          <h2 class="ef-h2">Stock Void CLI. Teams and Git built in.</h2>
          <p class="ef-lead">
            Point the unmodified <code>void@1.22.0</code> CLI at your instance with <code>VOID_API_URL</code>. Manage projects, encrypted secrets, custom domains, RBAC invitations, Zero Trust rules, and Git branch previews.
          </p>

          <div class="ef-split">
            <CliPreview />
            <div class="ef-schematic">
              <p class="ef-sch-title">Verified Void Capabilities</p>
              <ul class="ef-spec-list" style="margin-top:0;padding-top:0;border-top:0">
                <li>
                  <span>Discovery</span>
                  <span class="ef-cyan">/.well-known/void-platform</span>
                </li>
                <li>
                  <span>Auth</span>
                  <span>Passkey + cross-machine CLI token</span>
                </li>
                <li>
                  <span>Projects</span>
                  <span>list · link · status · deploy · rollback</span>
                </li>
                <li>
                  <span>Secrets</span>
                  <span>put · list · delete (auto-restart)</span>
                </li>
                <li>
                  <span>Teams</span>
                  <span>invite · pending · RBAC roles</span>
                </li>
                <li>
                  <span>Edge</span>
                  <span>domains · zero-trust · purge-cache</span>
                </li>
                <li>
                  <span>Observability</span>
                  <span>tail logs · request summaries</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* SECURITY MODEL */}
        <section id="security" class="ef-band">
          <Ticks />
          <div class="ef-section-pad">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>05 // Fail-Closed Security Model</span>
            </p>
            <h2 class="ef-h2">No passwords. No silent fallbacks.</h2>
            <p class="ef-lead">
              Every security boundary in Elmofire fails closed when misconfigured — from required master secrets to passkey-only authentication and hardware VM isolation.
            </p>
          </div>
          <div class="ef-grid-2">
            {SECURITY_ITEMS.map((item) => (
              <article key={item.num} class="ef-cell">
                <span class="ef-cell-num">{item.num}</span>
                <h3>
                  {item.title}
                  {item.struck ? <span class="ef-struck">{item.struck}</span> : null}
                </h3>
                <p>{item.desc}</p>
                <span class="ef-cell-tag">{item.tag}</span>
              </article>
            ))}
          </div>
        </section>

        {/* USE CASES */}
        <section id="use-cases" class="ef-band">
          <Ticks />
          <div class="ef-section-pad">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>06 // Built For</span>
            </p>
            <h2 class="ef-h2">One engine. Four ways to run it.</h2>
            <p class="ef-lead">
              Use Elmofire out of the box as a personal cloud, or embed its headless API underneath your own platform product.
            </p>
          </div>
          <div class="ef-grid-2">
            {USE_CASES.map((item) => (
              <article key={item.num} class="ef-cell">
                <span class="ef-cell-num">{item.num}</span>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
                <span class="ef-cell-tag">{item.tag}</span>
              </article>
            ))}
          </div>
        </section>

        {/* DOCS & BLOOD REFERENCE BRIDGE */}
        <section class="ef-band">
          <Ticks />
          <div class="ef-bridge">
            <div class="ef-bridge-col">
              <h3>Documentation Guides</h3>
              <ul class="ef-doc-list">
                {props.guides.map((g) => (
                  <li key={g.href}>
                    <a href={g.href}>
                      <span>{g.title}</span>
                      <small>{g.group} →</small>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div class="ef-bridge-col">
              <h3>Blood Packages ({props.namespaces.length})</h3>
              <div class="ef-pkg-chips">
                {props.namespaces.map((ns) => (
                  <a key={ns.name} class="ef-pkg-chip" href={ns.href}>
                    {ns.name}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section class="ef-band ef-final">
          <Ticks />
          <img src={`${props.root}media/logo-icon.webp`} alt="" width="72" height="72" loading="lazy" />
          <h2>
            Deploy on your own edge.
          </h2>
          <p>
            Open-source under Apache-2.0. Install the CLI in seconds and own your Workers, Durable Objects, and Firecracker Containers.
          </p>
          <div class="ef-cta-row">
            <a class="ef-btn ef-btn-primary" href={startHref}>
              Read the docs →
            </a>
            <a class="ef-btn ef-btn-ghost" href={repoHref}>
              GitHub Repository
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
