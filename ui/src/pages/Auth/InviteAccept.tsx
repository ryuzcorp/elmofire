import { Head, Link } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardFooter, cardHeader, cardTitle } from "coatx/card";
import { atom } from "ilha";
import { readParam } from "../../lib/webauthn";

interface InviteAcceptProps {
  token?: string;
  project?: string;
}

const InviteAccept = (props: InviteAcceptProps) => {
  const token = readParam("token", props.token);
  const project = props.project || readParam("project") || "project";
  const busy = atom<"accept" | "decline" | "">("");
  const status = atom<"idle" | "accepted" | "declined" | "error">("idle");
  const message = atom("");

  const respond = async (action: "accept" | "decline") => {
    if (busy()) return;
    if (!token) {
      status.set("error");
      message.set("Missing invitation token.");
      return;
    }
    busy.set(action);
    message.set("");
    try {
      const path = `/project-invitations/${encodeURIComponent(token)}/${action}`;
      const res = await fetch(path, {
        method: "POST",
        headers: action === "accept" ? { "content-type": "application/json" } : undefined,
        body: action === "accept" ? JSON.stringify({}) : undefined,
      });
      if (res.status === 401) {
        const next = `${window.location.pathname}${window.location.search}`;
        window.location.href = `/auth/login?redirect_uri=${encodeURIComponent(next)}`;
        return;
      }
      if (!res.ok) {
        let errText =
          action === "accept"
            ? "Could not accept this invitation."
            : "Could not decline this invitation.";
        try {
          const body = await res.json();
          if (typeof body?.message === "string" && body.message) errText = body.message;
        } catch {
          /* keep default */
        }
        status.set("error");
        message.set(errText);
        return;
      }
      if (action === "accept") {
        status.set("accepted");
        message.set(`You joined ${project}. Use the void CLI or your account page to continue.`);
      } else {
        status.set("declined");
        message.set("Invitation declined.");
      }
    } catch {
      status.set("error");
      message.set("Network error while updating invitation. Try again.");
    } finally {
      busy.set("");
    }
  };

  return (
    <>
      <Head title="Project Invitation" />
      <section class={card()}>
        <div class={cardHeader()}>
          <div class="elmo-row">
            <h1 class={cardTitle()}>Join {project}</h1>
            {() =>
              status() === "accepted" ? (
                <span class={badge({ variant: "outline" })}>Accepted</span>
              ) : status() === "declined" ? (
                <span class={badge({ variant: "secondary" })}>Declined</span>
              ) : null
            }
          </div>
          <p class={cardDescription()}>
            Accept this team invitation to deploy and inspect resources via `void`.
          </p>
        </div>
        <div class={`${cardContent()} elmo-stack`}>
          {() =>
            status() === "accepted" ? (
              <div class={alert({ variant: "success" })}>
                <div class={alertDescription()}>{message()}</div>
              </div>
            ) : status() === "declined" ? (
              <div class={alert()}>
                <div class={alertDescription()}>{message()}</div>
              </div>
            ) : status() === "error" ? (
              <div class={alert({ variant: "destructive" })}>
                <div class={alertDescription()}>{message()}</div>
              </div>
            ) : null
          }
          {() =>
            status() === "idle" || status() === "error" ? (
              <div class="elmo-row" style="flex-wrap:wrap;justify-content:flex-start">
                <Button class={button({ variant: "default" })} onClick={() => respond("accept")}>
                  {() => (busy() === "accept" ? "Accepting…" : "Accept Invitation")}
                </Button>
                <Button class={button({ variant: "outline" })} onClick={() => respond("decline")}>
                  {() => (busy() === "decline" ? "Declining…" : "Decline")}
                </Button>
              </div>
            ) : null
          }
        </div>
        <div class={cardFooter()}>
          <Link href="/account" class="elmo-muted">
            Go to account
          </Link>
        </div>
      </section>
    </>
  );
};

export default InviteAccept;
