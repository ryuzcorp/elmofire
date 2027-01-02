import { CliPreview } from "./_components/CliPreview.tsx";
import { ContainerInspector } from "./_components/ContainerInspector.tsx";
import { HeroShip3D } from "./_components/HeroShip3D.tsx";
import { InstallBar } from "./_components/InstallBar.tsx";
import type { BludPageProps } from "./_components/types.ts";

export const meta = {
  title: "Elmofire — Self-Hosted Cloudflare Workers & Firecracker MicroVMs",
  description: "Run Cloudflare Workers, Durable Objects, SQLite, R2, and Firecracker microVM sandboxes on your own servers. 6.1 ms snapshot restore, 4.7 MiB idle RAM, zero Docker, and stock void CLI.",
  layout: "full",
  footer: true,
  markdown: `# Elmofire

Run Cloudflare Workers, Durable Objects, SQLite, R2, and Firecracker microVM sandboxes on your own servers — with zero Docker and stock \`void\` CLI compatibility.

## Measured Production Numbers

- Firecracker snapshot restore (\`PUT /snapshot/load\`): **6.1 ms median** (\`5.5–10.2 ms\`)
- Firecracker restore → guest \`exec\`: **54.8 ms median**
- Firecracker cold boot → guest \`exec\`: **243 ms p50** (\`257 ms p99\`)
- Native control plane: **7.8 MiB binary**, **4.7 MiB idle RSS**
- Custom KVM + FUSE guest kernel: **17 MiB** (\`vmlinux-6.6.75-x86_64\`)

## Quick Start

\`\`\`sh
mise use -g github:ryuzcorp/elmofire
\`\`\`

## Documentation

- [Getting Started](guide/getting-started.md)
- [Firecracker Sandboxes API](guide/sandboxes.md)
- [Cloudflare Worker APIs](guide/worker-apis.md)
- [Containers on Firecracker](guide/containers.md)
- [Agent Computers (@cloudflare/computer)](guide/agent-computers.md)
- [Firecracker CI Builds & Logs](guide/ci-builds.md)
- [Benchmarks](guide/benchmarks.md)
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
    desc: "Run setup-vps.sh on any Linux KVM box to get automatic *.yourdomain.com TLS, nightly encrypted SQLite backups, and zero Docker overhead.",
    tag: "setup-vps.sh · Caddy / Tunnel",
  },
  {
    label: "AGENT INFRASTRUCTURE",
    title: "Sandboxes for every agent.",
    desc: "Give coding agents, computer-use loops, and untrusted code execution a dedicated Linux microVM via REST API — snapshot and wake in 6.1 ms.",
    tag: "POST /sandboxes · 6.1 ms wake",
  },
  {
    label: "HEADLESS PAAS ENGINE",
    title: "Build your own platform.",
    desc: "Wrap Elmofire's Void-compatible HTTP API with your own dashboard, billing, and domain — or run it straight from the CLI for your team.",
    tag: "Headless API · Apache-2.0",
  },
];

const BENCH_BARS = [
  { label: "Snapshot restore (PUT /snapshot/load)", val: "6.1 ms", pct: 4, accent: true },
  { label: "Restore → first guest exec (vsock)", val: "54.8 ms", pct: 23, accent: true },
  { label: "Cold Firecracker boot → guest exec", val: "243 ms", pct: 100, accent: false },
];

export default function Home(props: BludPageProps) {
  const startHref = props.guides[0]?.href ?? `${props.root}guide/getting-started.html`;
  const sandboxesHref = `${props.root}guide/sandboxes.html`;
  const benchHref = `${props.root}guide/benchmarks.html`;
  const repoHref = props.repository || "https://github.com/ryuzcorp/elmofire";

  return (
    <div class="ef-page">
      <div class="ef-rail">
        {/* HERO — Full-bleed interactive 3D ship + fluid ocean */}
        <section class="ef-band ef-hero ef-hero-full">
          <Ticks />
          <HeroShip3D posterSrc={`${props.root}media/ship-poster.webp`} />
          <div class="ef-hero-content">
            <div class="ef-hero-pill">
              <span class="ef-spark" aria-hidden="true" />
              <span>Open-Source · Apache-2.0 · v{props.version || "0.1"}</span>
            </div>
            <h1 class="ef-h1">
              Workers and microVMs.
              <br />
              <span class="ef-cyan">On your own servers.</span>
            </h1>
            <p class="ef-hero-lead">
              Self-hosted Cloudflare Worker APIs, Durable Objects, SQLite, R2, and{" "}
              <strong>Firecracker sandboxes</strong> — packed into a single 7.8 MiB binary with zero Docker and stock{" "}
              <code>void</code> CLI compatibility.
            </p>
            <div class="ef-cta-row">
              <a class="ef-btn ef-btn-primary" href={startHref}>
                Get started →
              </a>
              <a class="ef-btn ef-btn-ghost" href={repoHref} rel="noopener">
                View on GitHub
              </a>
            </div>
            <div class="ef-hero-install">
              <InstallBar />
            </div>
          </div>
        </section>

        {/* MEASURED PRODUCTION METRICS BAR */}
        <section class="ef-band ef-metrics" aria-label="Measured production benchmarks">
          <div class="ef-metric">
            <div class="ef-metric-val">
              <span class="ef-cyan">6.1 ms</span>
            </div>
            <div class="ef-metric-lbl">Firecracker snapshot restore (median)</div>
          </div>
          <div class="ef-metric">
            <div class="ef-metric-val">243 ms</div>
            <div class="ef-metric-lbl">Cold microVM boot to guest exec (p50)</div>
          </div>
          <div class="ef-metric">
            <div class="ef-metric-val">4.7 MiB</div>
            <div class="ef-metric-lbl">Live control-plane RSS (7.8 MiB binary)</div>
          </div>
          <div class="ef-metric">
            <div class="ef-metric-val">Zero Docker</div>
            <div class="ef-metric-lbl">17 MiB KVM + /dev/fuse kernel, vsock</div>
          </div>
        </section>

        {/* DEPLOY WITH ONE COMMAND — Void.cloud inspired centered section */}
        <section id="workflow" class="ef-band ef-section-pad">
          <Ticks />
          <div class="ef-head-center">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>One Workflow</span>
            </p>
            <h2 class="ef-h2">Deploy with one command.</h2>
            <p class="ef-lead">
              Point the stock <code>void</code> CLI at your instance to ship Workers, manage encrypted secrets, run Firecracker CI builds, and spin up agent sandboxes.
            </p>
          </div>
          <div class="ef-showcase-wrap">
            <CliPreview />
          </div>
          <div class="ef-mini-strip">
            <div>
              <strong>Stock void@1.22.0 CLI</strong>
              <span>Discovery, deploy, rollback, secrets, Zero Trust, and tail logs out of the box.</span>
            </div>
            <div>
              <strong>Git PR Previews &amp; SSE Logs</strong>
              <span>Automatic preview URLs on pull requests with live push-streamed Firecracker CI logs.</span>
            </div>
            <div>
              <strong>Encrypted S3 / R2 Backups</strong>
              <span>Online WAL SQLite snapshots with AES-256 encryption and one-command restore.</span>
            </div>
          </div>
        </section>

        {/* AGENT SANDBOXES & FIRECRACKER MICROVMS — E2B / Boat.dev energy */}
        <section id="sandboxes" class="ef-band ef-section-pad">
          <Ticks />
          <div class="ef-head-row">
            <div>
              <p class="ef-eyebrow">
                <span class="ef-spark" aria-hidden="true" />
                <span>Firecracker MicroVMs</span>
              </p>
              <h2 class="ef-h2">
                Every agent gets a machine.
                <br />
                <span class="ef-cyan">Wake it in 6 milliseconds.</span>
              </h2>
              <p class="ef-lead">
                Run untrusted code, AI agent loops, and <code>@cloudflare/computer</code> workloads inside hardware-isolated Linux microVMs — with a clean REST API, <code>ctx.container</code> bindings, and full memory snapshots.
              </p>
            </div>
            <div class="ef-head-actions">
              <a class="ef-btn ef-btn-ghost" href={sandboxesHref}>
                Sandbox API docs →
              </a>
            </div>
          </div>

          <div class="ef-split">
            <ContainerInspector />
            <div class="ef-schematic">
              <p class="ef-sch-title">Measured on Production KVM (n=5)</p>
              <div class="ef-bench-list">
                {BENCH_BARS.map((b) => (
                  <div key={b.label} class="ef-bench-row">
                    <div class="ef-bench-meta">
                      <span>{b.label}</span>
                      <strong class={b.accent ? "ef-cyan" : ""}>{b.val}</strong>
                    </div>
                    <div class="ef-bench-track">
                      <div
                        class="ef-bench-fill"
                        data-accent={b.accent ? "true" : "false"}
                        style={`width:${b.pct}%`}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <ul class="ef-spec-list">
                <li>
                  <span>Hypervisor</span>
                  <span class="ef-cyan">Firecracker KVM</span>
                </li>
                <li>
                  <span>Host transport</span>
                  <span>virtio-vsock (zero TAP/bridge)</span>
                </li>
                <li>
                  <span>Guest kernel</span>
                  <span>17 MiB vmlinux + /dev/fuse</span>
                </li>
                <li>
                  <span>Filesystem</span>
                  <span>RO rootfs + 256 MiB ext4 scratch</span>
                </li>
                <li>
                  <span>Reproduce</span>
                  <a href={benchHref} class="ef-inline-link">./scripts/bench-workers.sh →</a>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* CLOUDFLARE WORKER APIS */}
        <section id="worker-apis" class="ef-band">
          <Ticks />
          <div class="ef-section-pad ef-section-tight">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>Edge Primitives</span>
            </p>
            <h2 class="ef-h2">Standard Worker APIs. Zero lock-in.</h2>
            <p class="ef-lead">
              Keep the Cloudflare developer model you already know—Workers, Durable Objects, SQLite, KV, and R2—running natively on your own Linux servers. Compiled to a lean standalone binary in Blood alongside the Blade runtime.
            </p>
          </div>
          <div class="ef-grid-3">
            {WORKER_APIS.map((item) => (
              <article key={item.title} class="ef-cell">
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
                <span class="ef-cell-tag">{item.tag}</span>
              </article>
            ))}
          </div>
        </section>

        {/* PROVEN IN PRODUCTION */}
        <section id="proven" class="ef-band">
          <Ticks />
          <div class="ef-section-pad ef-section-tight">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>Proven Workloads</span>
            </p>
            <h2 class="ef-h2">Real apps running on Elmofire today.</h2>
          </div>
          <div class="ef-grid-2 ef-proof-grid">
            {PROVEN_APPS.map((item) => (
              <a
                key={item.title}
                class="ef-cell ef-cell-link"
                href={item.href.startsWith("http") ? item.href : `${props.root}${item.href}`}
                rel={item.href.startsWith("http") ? "noopener" : undefined}
              >
                <span class="ef-cell-num">{item.badge}</span>
                <h3>{item.title} →</h3>
                <p>{item.desc}</p>
                <span class="ef-cell-tag">{item.tag}</span>
              </a>
            ))}
          </div>
        </section>

        {/* SECURITY BUILT-IN */}
        <section id="security" class="ef-band">
          <Ticks />
          <div class="ef-section-pad ef-section-tight">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>Security Built-In</span>
            </p>
            <h2 class="ef-h2">Fail-closed by default.</h2>
            <p class="ef-lead">
              No passwords, no silent fallbacks, and no shared container daemons. Every control-plane and execution boundary fails closed when misconfigured.
            </p>
          </div>
          <div class="ef-grid-2">
            {SECURITY_ITEMS.map((item) => (
              <article key={item.title} class="ef-cell">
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

        {/* BUILT FOR — 3 DEPLOYMENT MODES */}
        <section id="use-cases" class="ef-band">
          <Ticks />
          <div class="ef-section-pad ef-section-tight">
            <p class="ef-eyebrow">
              <span class="ef-spark" aria-hidden="true" />
              <span>Your Infrastructure</span>
            </p>
            <h2 class="ef-h2">One engine. Three ways to run it.</h2>
          </div>
          <div class="ef-grid-3">
            {DEPLOY_MODES.map((item) => (
              <article key={item.title} class="ef-cell">
                <span class="ef-cell-num">{item.label}</span>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
                <span class="ef-cell-tag">{item.tag}</span>
              </article>
            ))}
          </div>
        </section>

        {/* DOCS & REFERENCE */}
        <section class="ef-band">
          <Ticks />
          <div class="ef-bridge">
            <div class="ef-bridge-col">
              <h3>Documentation</h3>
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
              <h3>Internal Packages ({props.namespaces.length})</h3>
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
          <img src={`${props.root}media/logo-icon.webp`} alt="" width="64" height="64" loading="lazy" />
          <h2>Own your edge. Set sail.</h2>
          <p>
            Open-source under Apache-2.0. Bootstrap a VPS in minutes and run Workers, Durable Objects, and Firecracker sandboxes on your own terms.
          </p>
          <div class="ef-cta-row">
            <a class="ef-btn ef-btn-primary" href={startHref}>
              Read the docs →
            </a>
            <a class="ef-btn ef-btn-ghost" href={repoHref} rel="noopener">
              GitHub Repository
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
