import { Head, Link } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardFooter, cardHeader, cardTitle } from "coatx/card";
import { atom } from "ilha";
import { readParam } from "../../lib/webauthn";

interface EmailConfirmProps {
  email?: string;
  token?: string;
}

const EmailConfirm = (props: EmailConfirmProps) => {
  const token = readParam("token", props.token);
  const email = atom(props.email || readParam("email"));
  const busy = atom(false);
  const status = atom<"idle" | "confirmed" | "error">("idle");
  const message = atom("");

  const handleConfirm = async () => {
    if (busy()) return;
    if (!token) {
      status.set("error");
      message.set("Missing confirmation token. Open the link from your email again.");
      return;
    }
    busy.set(true);
    message.set("");
    try {
      const res = await fetch("/email/destinations/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!res.ok) {
        let errText = "Confirmation link is invalid, expired, or already used.";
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
      const out = await res.json();
      if (typeof out?.email === "string" && out.email) email.set(out.email);
      status.set("confirmed");
      message.set("Destination verified and ready to receive mail.");
    } catch {
      status.set("error");
      message.set("Network error while confirming destination. Try again.");
    } finally {
      busy.set(false);
    }
  };

  return (
    <>
      <Head title="Confirm Email Destination" />
      <section class={card()}>
        <div class={cardHeader()}>
          <div class="elmo-row">
            <h1 class={cardTitle()}>Confirm Email Destination</h1>
            {() =>
              status() === "confirmed" ? (
                <span class={badge({ variant: "outline" })}>Verified</span>
              ) : null
            }
          </div>
          <p class={cardDescription()}>
            Verify <strong>{() => email() || "this address"}</strong> to receive inbound or
            forwarded mail from elmofire.
          </p>
        </div>
        <div class={`${cardContent()} elmo-stack`}>
          {() =>
            status() === "confirmed" ? (
              <div class={alert({ variant: "success" })}>
                <div class={alertDescription()}>{message()}</div>
              </div>
            ) : status() === "error" ? (
              <div class={alert({ variant: "destructive" })}>
                <div class={alertDescription()}>{message()}</div>
              </div>
            ) : null
          }
          {() =>
            status() !== "confirmed" ? (
              <div>
                <Button class={button({ variant: "default" })} onClick={handleConfirm}>
                  {() => (busy() ? "Confirming…" : "Confirm Destination")}
                </Button>
              </div>
            ) : null
          }
        </div>
        <div class={cardFooter()}>
          <Link href="/auth/login" class="elmo-muted">
            Back to sign in
          </Link>
        </div>
      </section>
    </>
  );
};

export default EmailConfirm;
