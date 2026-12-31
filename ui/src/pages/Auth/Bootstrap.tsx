import { Head } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { OTPInput, OTPInputGroup, OTPInputSeparator, OTPInputSlot } from "@ilha/ui-sdk/otp-input";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardHeader, cardTitle } from "coatx/card";
import { input } from "coatx/input";
import { inputOtp, inputOtpGroup, inputOtpSeparator, inputOtpSlot } from "coatx/input-otp";
import { label } from "coatx/label";
import { atom } from "ilha";

interface BootstrapProps {
  appDomain?: string;
  installationId?: string;
}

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

const Bootstrap = (props: BootstrapProps) => {
  const email = atom("");
  const bootstrapSecret = atom("");
  const step = atom<"details" | "otp" | "passkey" | "done">("details");
  const otp = atom("");
  const grant = atom("");
  const busy = atom(false);
  const statusError = atom("");

  const handleSendOtp = async () => {
    if (busy()) return;
    statusError.set("");
    if (!email().includes("@")) {
      statusError.set("Enter the operator email address.");
      return;
    }
    busy.set(true);
    try {
      const res = await fetch("/auth/bootstrap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email(), secret: bootstrapSecret() }),
      });
      if (res.status === 403) {
        statusError.set("This instance is already bootstrapped. Sign in instead.");
        return;
      }
      if (!res.ok) {
        statusError.set("Could not start bootstrap. Check the operator email and secret.");
        return;
      }
      const sendRes = await fetch("/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email() }),
      });
      if (sendRes.status === 429) {
        statusError.set("Too many codes requested. Wait a few minutes and try again.");
        return;
      }
      if (!sendRes.ok) {
        statusError.set("Owner session created, but the verification code could not be sent.");
        return;
      }
      step.set("otp");
    } finally {
      busy.set(false);
    }
  };

  const handleConfirm = async () => {
    if (busy()) return;
    statusError.set("");
    busy.set(true);
    try {
      const res = await fetch("/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email(), code: otp() }),
      });
      if (res.status === 429) {
        statusError.set("Too many attempts. Request a fresh code and try again.");
        return;
      }
      if (!res.ok) {
        statusError.set("Invalid or expired code.");
        return;
      }
      const out = await res.json();
      if (!out.enrollment_token) {
        statusError.set("Email verified but no enrollment grant was issued. Try again.");
        return;
      }
      grant.set(out.enrollment_token);
      step.set("passkey");
    } finally {
      busy.set(false);
    }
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
        statusError.set("Could not start owner Passkey enrollment.");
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
              displayName: `owner ${email()}`,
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
          enrollmentToken: grant(),
        }),
      });
      if (!verifyRes.ok) {
        statusError.set("Owner Passkey enrollment was rejected. Try again.");
        return;
      }
      step.set("done");
    } finally {
      busy.set(false);
    }
  };

  return (
    <>
      <Head title="Bootstrap Setup" />
      <section class={card()}>
        <div class={cardHeader()}>
          <div class="elmo-row">
            <h1 class={cardTitle()}>Initialize elmofire</h1>
            <span class={badge({ variant: "info" })}>{props.installationId ?? "local"}</span>
          </div>
          <p class={cardDescription()}>
            Enroll the initial platform owner Passkey and verify your operator email for{" "}
            <code>{props.appDomain ?? "apps.elmo.localhost"}</code>.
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

          {() =>
            step() === "details" ? (
              <div class="elmo-stack">
                <div class="elmo-field">
                  <label class={label()} for="bootstrap-secret">
                    Bootstrap secret
                  </label>
                  <input
                    id="bootstrap-secret"
                    type="password"
                    class={input()}
                    value={bootstrapSecret()}
                    oninput={(e) => bootstrapSecret.set(e.currentTarget.value)}
                  />
                </div>

                <div class="elmo-field">
                  <label class={label()} for="owner-email">
                    Owner email
                  </label>
                  <input
                    id="owner-email"
                    type="email"
                    placeholder="operator@domain.com"
                    class={input()}
                    value={email()}
                    oninput={(e) => email.set(e.currentTarget.value)}
                  />
                </div>

                <Button class={button({ variant: "default" })} onClick={handleSendOtp}>
                  {() => (busy() ? "Sending…" : "Verify Email & Enroll Passkey")}
                </Button>
              </div>
            ) : step() === "otp" ? (
              <div class="elmo-stack">
                <p class="elmo-muted">Enter the 6-digit code sent to {email()}.</p>
                <OTPInput
                  maxLength={6}
                  aria-label="6-digit bootstrap OTP"
                  class={inputOtp()}
                  onValueChange={(val: string) => otp.set(val)}
                >
                  <OTPInputGroup class={inputOtpGroup()}>
                    <OTPInputSlot index={0} class={(s) => inputOtpSlot({ active: s.active })} />
                    <OTPInputSlot index={1} class={(s) => inputOtpSlot({ active: s.active })} />
                    <OTPInputSlot index={2} class={(s) => inputOtpSlot({ active: s.active })} />
                  </OTPInputGroup>
                  <OTPInputSeparator class={inputOtpSeparator()}>-</OTPInputSeparator>
                  <OTPInputGroup class={inputOtpGroup()}>
                    <OTPInputSlot index={3} class={(s) => inputOtpSlot({ active: s.active })} />
                    <OTPInputSlot index={4} class={(s) => inputOtpSlot({ active: s.active })} />
                    <OTPInputSlot index={5} class={(s) => inputOtpSlot({ active: s.active })} />
                  </OTPInputGroup>
                </OTPInput>

                <Button class={button({ variant: "default" })} onClick={handleConfirm}>
                  {() => (busy() ? "Confirming…" : "Confirm & Continue")}
                </Button>
              </div>
            ) : step() === "passkey" ? (
              <div class="elmo-stack">
                <p class="elmo-muted">Operator email verified. Enroll the owner Passkey.</p>
                <Button class={button({ variant: "default" })} onClick={handleEnrollPasskey}>
                  {() => (busy() ? "Waiting for authenticator…" : "Enroll Owner Passkey")}
                </Button>
              </div>
            ) : (
              <div class={alert({ variant: "success" })}>
                <div class={alertDescription()}>
                  Platform initialized. The owner account is ready to deploy.
                </div>
              </div>
            )
          }
        </div>
      </section>
    </>
  );
};

export default Bootstrap;
