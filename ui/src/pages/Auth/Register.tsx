import { Head, Link } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardFooter, cardHeader, cardTitle } from "coatx/card";
import { input } from "coatx/input";
import { label } from "coatx/label";
import { atom } from "ilha";

const b64uToBuffer = (s: string): ArrayBuffer => {
  const padded = s + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
};

const bufferToB64u = (buf: ArrayBuffer): string => {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const Register = () => {
  const email = atom("");
  const displayName = atom("");
  const step = atom<"details" | "passkey" | "done">("details");
  const busy = atom(false);
  const statusError = atom("");

  const startEnroll = async () => {
    if (busy()) return;
    statusError.set("");
    if (!email().includes("@")) {
      statusError.set("Enter a valid email address.");
      return;
    }
    step.set("passkey");
  };

  const handleEnrollPasskey = async () => {
    if (busy()) return;
    statusError.set("");
    busy.set(true);
    try {
      const optRes = await fetch("/auth/passkey/options", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email(), kind: "registration" }),
      });
      if (!optRes.ok) {
        statusError.set("Could not start Passkey enrollment. Try again.");
        return;
      }
      const opts = await optRes.json();
      let attestation: AuthenticatorAttestationResponse | null = null;
      let rawId: ArrayBuffer | null = null;
      const decodeStep = (label: string, s: unknown): ArrayBuffer => {
        try {
          if (typeof s !== "string") throw new Error(`expected string, got ${typeof s}`);
          return b64uToBuffer(s);
        } catch (decErr) {
          const preview = typeof s === "string" ? `${s.slice(0, 8)}…len=${s.length}` : String(s);
          console.error("passkey decode failed", { label, preview, decErr });
          throw new Error(`decode ${label} [${preview}]: ${decErr instanceof Error ? decErr.message : decErr}`);
        }
      };
      let challengeBuf: ArrayBuffer;
      try {
        challengeBuf = decodeStep("challenge", opts.challenge);
      } catch (decErr) {
        const detail = decErr instanceof Error ? decErr.message : String(decErr);
        statusError.set(`Passkey enrollment failed (BadEncoding: ${detail}). Try again when ready.`);
        return;
      }
      try {
        const cred = (await navigator.credentials.create({
          publicKey: {
            challenge: challengeBuf,
            rp: { name: "elmofire", id: opts.rpId },
            user: {
              id: new TextEncoder().encode(email()),
              name: email(),
              displayName: displayName() || email(),
            },
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
            timeout: opts.timeout ?? 60000,
          },
        })) as PublicKeyCredential | null;
        if (!cred) throw new Error("empty attestation");
        attestation = cred.response as AuthenticatorAttestationResponse;
        rawId = cred.rawId;
      } catch (credErr) {
        console.error("passkey enrollment failed", credErr);
        const name = credErr instanceof Error ? credErr.name : "UnknownError";
        const detail = credErr instanceof Error && credErr.message ? `: ${credErr.message}` : "";
        statusError.set(`Passkey enrollment failed (${name}${detail}). Try again when ready.`);
        return;
      }
      if (!attestation || !rawId) {
        statusError.set("Passkey enrollment returned nothing. Try again.");
        return;
      }
      const verifyRes = await fetch("/auth/passkey/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "registration",
          email: email(),
          challenge: opts.challenge,
          credentialId: bufferToB64u(rawId),
          attestationObject: bufferToB64u(attestation.attestationObject),
          clientDataJson: bufferToB64u(attestation.clientDataJSON),
        }),
      });
      if (!verifyRes.ok) {
        // The server requires a grant only when the address already holds
        // keys: point those users at sign-in / recovery instead.
        let message = "Passkey enrollment was rejected. Try again.";
        try {
          const err = await verifyRes.json();
          if (typeof err?.message === "string" && err.message) message = err.message;
        } catch { /* keep default */ }
        statusError.set(
          message.toLowerCase().includes("grant")
            ? "This address already has a passkey. Sign in instead, or use email recovery on the sign-in page."
            : message,
        );
        return;
      }
      step.set("done");
    } finally {
      busy.set(false);
    }
  };

  return (
    <>
      <Head title="Create account" />
      <section class={card()}>
        <div class={cardHeader()}>
          <div class="elmo-row">
            <h1 class={cardTitle()}>Enroll Passkey Account</h1>
            <span class={badge({ variant: "secondary" })}>
              {() =>
                step() === "details"
                  ? "Step 1 · Email"
                  : step() === "passkey"
                    ? "Step 2 · Enroll Passkey"
                    : "Enrolled"}
            </span>
          </div>
          <p class={cardDescription()}>Enter your email, then register your Passkey — no codes needed.</p>
        </div>

        <div class={`${cardContent()} elmo-stack`}>
          {() =>
            statusError() ? (
              <div class={alert({ variant: "destructive" })}>
                <div class={alertDescription()}>{statusError()}</div>
              </div>
            ) : null
          }

          {() =>
            step() === "details" ? (
              <div class="elmo-stack">
                <div class="elmo-field">
                  <label class={label()} for="reg-name">
                    Display name
                  </label>
                  <input
                    id="reg-name"
                    class={input()}
                    value={displayName()}
                    oninput={(e) => displayName.set(e.currentTarget.value)}
                  />
                </div>

                <div class="elmo-field">
                  <label class={label()} for="reg-email">
                    Email address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    class={input()}
                    value={email()}
                    oninput={(e) => email.set(e.currentTarget.value)}
                  />
                </div>

                <Button class={button({ variant: "default" })} onClick={startEnroll}>
                  {() => "Continue"}
                </Button>
              </div>
            ) : step() === "passkey" ? (
              <div class="elmo-stack">
                <p class="elmo-muted">
                  Register your Passkey for {email()} with your authenticator.
                </p>
                <Button class={button({ variant: "default" })} onClick={handleEnrollPasskey}>
                  {() => (busy() ? "Waiting for authenticator…" : "Enroll Passkey")}
                </Button>
              </div>
            ) : (
              <div class={alert({ variant: "success" })}>
                <div class={alertDescription()}>
                  Passkey enrolled. <Link href="/auth/login">Sign in</Link> to continue.
                </div>
              </div>
            )
          }
        </div>

        <div class={cardFooter()}>
          <Link href="/auth/login" class="elmo-muted">
            Already enrolled? Sign in
          </Link>
        </div>
      </section>
    </>
  );
};

export default Register;
