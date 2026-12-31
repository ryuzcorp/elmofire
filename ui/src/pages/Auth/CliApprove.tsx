import { Head } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardFooter, cardHeader, cardTitle } from "coatx/card";
import { input } from "coatx/input";
import { label } from "coatx/label";
import { atom } from "ilha";

interface CliApproveProps {
  clientId?: string;
  scope?: string;
  redirectUri?: string;
  state?: string;
}

const readParam = (name: string, fallback?: string): string => {
  const fromUrl = new URLSearchParams(window.location.search).get(name);
  return fromUrl ?? fallback ?? "";
};

const CliApprove = (props: CliApproveProps) => {
  const busy = atom(false);
  const statusError = atom("");
  const clientId = readParam("client_id", props.clientId) || "void-cli";
  const scope = readParam("scope", props.scope) || "deploy";
  const redirectUri = readParam("redirect_uri", props.redirectUri);
  const state = readParam("state", props.state);
  const codeChallenge = readParam("code_challenge");
  const scopes = scope.split(/\s+/).filter(Boolean);
  // Loopback landing for the approving browser (the primary path: this
  // machine's CLI picks the code up from its callback server).
  const redirectTo = atom("");
  // Cross-machine path: a bearer token minted on demand below, pasted into
  // the CLI machine's environment instead of the loopback callback.
  const manualToken = atom("");
  const manualBusy = atom(false);
  const manualError = atom("");
  const copied = atom<"token" | "snippet" | "">("");
  const snippet = () => `export VOID_TOKEN=${manualToken()} VOID_API_URL=https://api.elmofire.com`;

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
      // Approved: stay on the page so both continuations are one click
      // away — the loopback return (primary) and the manual token below.
      redirectTo.set(out.redirect_to ?? "");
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
            <div class={`${cardContent()} elmo-stack`}>
              <div class="elmo-row" style="flex-wrap:wrap;justify-content:flex-start">
                <span class={badge({ variant: "outline" })}>Approved</span>
              </div>
              <p>
                This browser approved the login. If it runs on the same machine as your CLI, finish
                there.
              </p>
              <div>
                <Button class={button({ variant: "default" })} onClick={() => { window.location.href = redirectTo(); }}>
                  Return to your CLI
                </Button>
              </div>

              <div class="elmo-stack">
                <h2>CLI on another machine?</h2>
                <p>
                  The loopback callback cannot reach a CLI on a different machine. Generate a
                  manual token here instead, then export it alongside the API URL on that machine.
                </p>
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
                      </div>
                      <div class="elmo-field">
                        <label class={label()} for="manual-snippet">
                          Export on the CLI machine
                        </label>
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
                      <Button class={button({ variant: "secondary" })} onClick={fetchManualToken}>
                        {() => (manualBusy() ? "Working…" : "Generate a manual token")}
                      </Button>
                    </div>
                  )
                }
              </div>
            </div>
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
