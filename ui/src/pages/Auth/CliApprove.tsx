import { Head } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardFooter, cardHeader, cardTitle } from "coatx/card";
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
      window.location.href = out.redirect_to;
    } finally {
      busy.set(false);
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

        <div class={cardFooter()}>
          <Button class={button({ variant: "default" })} onClick={() => decide(true)}>
            {() => (busy() ? "Working…" : "Approve CLI Access")}
          </Button>
          <Button class={button({ variant: "ghost" })} onClick={() => decide(false)}>
            Deny
          </Button>
        </div>
      </section>
    </>
  );
};

export default CliApprove;
