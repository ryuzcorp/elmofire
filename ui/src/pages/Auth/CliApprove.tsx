import { Head, Link } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardFooter, cardHeader, cardTitle } from "coatx/card";
import { input } from "coatx/input";
import { label } from "coatx/label";
import { atom } from "ilha";
import { readParam } from "../../lib/webauthn";

interface CliApproveProps {
  clientId?: string;
  scope?: string;
  resource?: string;
  redirectUri?: string;
  state?: string;
}

// How long to wait for the CLI's loopback callback server before deciding
// this browser cannot reach it (i.e. the CLI runs on another machine).
const LOOPBACK_PROBE_TIMEOUT_MS = 2500;

// Probe whether the loopback redirect target is reachable from this browser.
// Parses the port out of the redirect URL and fetches the loopback origin:
// any TCP response (even a 404) resolves the fetch, so only a network
// error/timeout means unreachable. Never throws — errors mean unreachable.
// Test hook (live code, not dead): setting `window.__elmoLoopbackProbe` to
// "reachable"/"unreachable" forces the result so both post-approval layouts
// are reachable in browser/smoke tests without touching the network.
const probeLoopback = async (redirectToUrl: string): Promise<boolean> => {
  const w: unknown = window;
  const forced =
    typeof w === "object" && w !== null && "__elmoLoopbackProbe" in w
      ? w.__elmoLoopbackProbe
      : undefined;
  if (forced === "reachable") return true;
  if (forced === "unreachable") return false;
  let port = "";
  try {
    port = new URL(redirectToUrl).port;
  } catch {
    return false;
  }
  if (!port) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LOOPBACK_PROBE_TIMEOUT_MS);
  try {
    await fetch(`http://localhost:${port}/`, { mode: "no-cors", signal: ctrl.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

const CliApprove = (props: CliApproveProps) => {
  const busy = atom(false);
  const statusError = atom("");
  const clientId = readParam("client_id", props.clientId) || "void-cli";
  const scope = readParam("scope", props.scope) || "deploy";
  const resource = readParam("resource", props.resource);
  const redirectUri = readParam("redirect_uri", props.redirectUri) || readParam("redirect");
  const state = readParam("state", props.state);
  const codeChallenge = readParam("code_challenge");
  const scopes = scope.split(/\s+/).filter(Boolean);
  const isMcp =
    resource.replace(/\/$/, "").endsWith("/mcp") ||
    scopes.some((s) => s === "mcp:read" || s === "mcp:deploy" || s.startsWith("mcp:"));
  // Loopback callback target returned by `/auth/link/confirm` (secondary
  // action when the CLI runs on this same machine).
  const redirectTo = atom("");
  // Cross-machine path: bearer token minted on approval and shown first.
  const manualToken = atom("");
  const manualBusy = atom(false);
  const manualError = atom("");
  // Flips to true when the post-approval probe proves the loopback target is
  // unreachable, tightening the copy and button emphasis without blocking render.
  const loopbackUnreachable = atom(false);
  const copied = atom<"token" | "snippet" | "">("");
  const shell = atom<"sh" | "fish" | "pwsh">("sh");
  const apiUrl = typeof window !== "undefined" ? window.location.origin : "https://api.elmofire.com";
  const snippet = () => {
    const t = manualToken();
    if (shell() === "fish") return `set -gx VOID_TOKEN ${t}\nset -gx VOID_API_URL ${apiUrl}`;
    if (shell() === "pwsh") return `$env:VOID_TOKEN="${t}"\n$env:VOID_API_URL="${apiUrl}"`;
    return `export VOID_TOKEN=${t} VOID_API_URL=${apiUrl}`;
  };

  const decide = async (approved: boolean) => {
    if (busy()) return;
    statusError.set("");
    if (!redirectUri) {
      window.location.href = "/auth/error";
      return;
    }
    busy.set(true);
    try {
      // The CLI handoff confirm endpoint speaks the approve-shaped contract
      // this page already sends and answers with `redirect_to`, landing the
      // browser on the CLI's loopback callback (`?code=&state=`).
      const res = await fetch("/auth/link/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          redirect_uri: redirectUri,
          scope,
          state,
          code_challenge: codeChallenge,
          code_challenge_method: readParam("code_challenge_method") || "S256",
          approved,
        }),
      });
      if (res.status === 401) {
        window.location.href = `/auth/login?redirect_uri=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        return;
      }
      if (!res.ok) {
        statusError.set("Could not record the decision. Try again.");
        return;
      }
      const out = await res.json();
      if (!approved) {
        window.location.href = out.redirect_to;
        return;
      }
      // Approved: stay on the page with the manual token pre-fetched first
      // (cross-machine path needs zero hunting) and the loopback return as
      // a secondary action below. Probe the loopback without blocking
      // render: the page defaults to the token-first layout and the probe
      // only flips the copy/loopback emphasis when the CLI's callback is
      // unreachable.
      const target = out.redirect_to ?? "";
      // MCP OAuth clients listen on loopback and complete PKCE exchange right away —
      // never mint a long-lived 30-day CLI token for them.
      if (isMcp && target) {
        window.location.href = target;
        return;
      }
      redirectTo.set(target);
      loopbackUnreachable.set(false);
      void fetchManualToken();
      void probeLoopback(target).then((ok) => {
        if (!ok) loopbackUnreachable.set(true);
      });
    } finally {
      busy.set(false);
    }
  };

  const fetchManualToken = async () => {
    if (manualBusy()) return;
    manualError.set("");
    copied.set("");
    manualBusy.set(true);
    try {
      const res = await fetch("/auth/cli/manual-token", { method: "POST" });
      if (res.status === 401) {
        window.location.href = `/auth/login?redirect_uri=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        return;
      }
      if (!res.ok) {
        manualError.set("Could not mint a manual token. Try again shortly.");
        return;
      }
      const out = await res.json();
      const t = out.token ?? out.access_token ?? "";
      if (!t) {
        manualError.set("The server returned an empty token. Try again.");
        return;
      }
      manualToken.set(t);
    } finally {
      manualBusy.set(false);
    }
  };

  const copyText = async (text: string, which: "token" | "snippet") => {
    try {
      await navigator.clipboard.writeText(text);
      copied.set(which);
    } catch {
      manualError.set("Copy failed — select the text manually.");
    }
  };

  // Shared manual-token body: error alert plus either the minted token
  // display or the Generate button. `primary` selects the Generate button
  // variant — primary when the manual path leads (loopback unreachable),
  // secondary when it sits below the loopback button. Rendered in exactly
  // one post-approval branch at a time, so the input ids stay unique.
  const renderManualToken = (primary: boolean) => (
    <div class="elmo-stack">
      {() =>
        manualError() ? (
          <div class={alert({ variant: "destructive" })}>
            <div class={alertDescription()}>{manualError()}</div>
          </div>
        ) : null
      }
      {() =>
        manualToken() ? (
          <div class="elmo-stack">
            <div class="elmo-field">
              <label class={label()} for="manual-token">
                Manual token
              </label>
              <input
                id="manual-token"
                type="text"
                readonly
                class={input()}
                value={manualToken()}
                onclick={(e) => e.currentTarget.select()}
              />
            </div>
            <div class="elmo-row" style="flex-wrap:wrap;justify-content:flex-start">
              <Button class={button({ variant: "outline" })} onClick={() => copyText(manualToken(), "token")}>
                {() => (copied() === "token" ? "Copied" : "Copy token")}
              </Button>
              <span class="elmo-muted">Valid for 30 days · manage in <Link href="/account">/account</Link></span>
            </div>
            <div class="elmo-field">
              <label class={label()} for="manual-snippet">
                Export on the CLI machine
              </label>
              <div class="elmo-row" style="flex-wrap:wrap;justify-content:flex-start">
                <Button class={button({ variant: shell() === "sh" ? "default" : "outline" })} onClick={() => shell.set("sh")}>
                  sh / bash / zsh
                </Button>
                <Button class={button({ variant: shell() === "fish" ? "default" : "outline" })} onClick={() => shell.set("fish")}>
                  fish
                </Button>
                <Button class={button({ variant: shell() === "pwsh" ? "default" : "outline" })} onClick={() => shell.set("pwsh")}>
                  PowerShell
                </Button>
              </div>
              <pre id="manual-snippet">
                <code>{snippet()}</code>
              </pre>
            </div>
            <div class="elmo-row" style="flex-wrap:wrap;justify-content:flex-start">
              <Button class={button({ variant: "outline" })} onClick={() => copyText(snippet(), "snippet")}>
                {() => (copied() === "snippet" ? "Copied" : "Copy snippet")}
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button
              class={button({ variant: primary ? "default" : "secondary" })}
              onClick={fetchManualToken}
            >
              {() => (manualBusy() ? "Working…" : "Generate a manual token")}
            </Button>
          </div>
        )
      }
    </div>
  );

  return (
    <>
      <Head title="Authorize CLI" />
      <section class={card()}>
        <div class={cardHeader()}>
          <div class="elmo-row">
            <h1 class={cardTitle()}>Authorize {clientId}</h1>
            <span class={badge({ variant: "warning" })}>OAuth2 PKCE</span>
          </div>
          <p class={cardDescription()}>
            Grant this CLI session access to deploy and manage your elmofire projects.
          </p>
        </div>

        <div class={`${cardContent()} elmo-stack`}>
          {() =>
            statusError() ? (
              <div class={alert({ variant: "destructive" })}>
                <div class={alertDescription()}>{statusError()}</div>
              </div>
            ) : null
          }

          <div class="elmo-row" style="flex-wrap:wrap;justify-content:flex-start">
            {scopes.map((s) => (
              <span class={badge({ variant: "outline" })}>{s}</span>
            ))}
          </div>
        </div>

        {() =>
          redirectTo() ? (
            loopbackUnreachable() ? (
              <div class={`${cardContent()} elmo-stack`}>
                <div class="elmo-row" style="flex-wrap:wrap;justify-content:flex-start">
                  <span class={badge({ variant: "outline" })}>Approved</span>
                </div>
                <p>
                  The CLI on the other machine can't receive this browser's redirect, so
                  generate a manual token here instead and export it alongside the API URL on
                  that machine.
                </p>
                <div class="elmo-stack">
                  <h2>Manual token</h2>
                  {renderManualToken(true)}
                </div>
                <div>
                  <Button class={button({ variant: "secondary" })} onClick={() => { window.location.href = redirectTo(); }}>
                    CLI is actually on this machine? Try the local redirect
                  </Button>
                </div>
              </div>
            ) : (
            <div class={`${cardContent()} elmo-stack`}>
              <div class="elmo-row" style="flex-wrap:wrap;justify-content:flex-start">
                <span class={badge({ variant: "outline" })}>Approved</span>
              </div>
              <p>
                If your CLI runs on another machine, use this token there instead of the local
                redirect below.
              </p>
              <div class="elmo-stack">
                <h2>Manual token</h2>
                {renderManualToken(false)}
              </div>
              <div>
                <Button class={button({ variant: "secondary" })} onClick={() => { window.location.href = redirectTo(); }}>
                  Return to your CLI
                </Button>
              </div>
            </div>
            )
          ) : (
            <div class={cardFooter()}>
              <Button class={button({ variant: "default" })} onClick={() => decide(true)}>
                {() => (busy() ? "Working…" : "Approve CLI Access")}
              </Button>
              <Button class={button({ variant: "ghost" })} onClick={() => decide(false)}>
                Deny
              </Button>
            </div>
          )
        }
      </section>
    </>
  );
};

export default CliApprove;
