import { Head, Link } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { OTPInput, OTPInputGroup, OTPInputSeparator, OTPInputSlot } from "@ilha/ui-sdk/otp-input";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardFooter, cardHeader, cardTitle } from "coatx/card";
import { input } from "coatx/input";
import { inputOtp, inputOtpGroup, inputOtpSeparator, inputOtpSlot } from "coatx/input-otp";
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
  const step = atom<"details" | "otp" | "passkey" | "done">("details");
  const otp = atom("");
  const grant = atom("");
  const busy = atom(false);
  const statusError = atom("");

  const handleSendOtp = async () => {
    if (busy()) return;
    statusError.set("");
    if (!email().includes("@")) {
      statusError.set("Enter a valid email address.");
      return;
    }
    busy.set(true);
    try {
      const res = await fetch("/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email() }),
      });
      if (res.status === 429) {
        statusError.set("Too many codes requested. Wait a few minutes and try again.");
        return;
      }
      if (!res.ok) {
        statusError.set("Could not send the verification code.");
        return;
      }
      step.set("otp");
    } finally {
      busy.set(false);
    }
  };

  const handleVerifyOtp = async () => {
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
        statusError.set("Invalid or expired 6-digit code.");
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
        statusError.set("Could not start Passkey enrollment. Verify your email first.");
        return;
      }
      const opts = await optRes.json();
      let attestation: AuthenticatorAttestationResponse | null = null;
      let rawId: ArrayBuffer | null = null;
      try {
        const cred = (await navigator.credentials.create({
          publicKey: {
            challenge: b64uToBuffer(opts.challenge),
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
      } catch {
        statusError.set("Passkey enrollment was cancelled. Try again when ready.");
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
        statusError.set("Passkey enrollment was rejected. Try again.");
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
                  : step() === "otp"
                    ? "Step 2 · Verify OTP"
                    : step() === "passkey"
                      ? "Step 3 · Enroll Passkey"
                      : "Enrolled"}
            </span>
          </div>
          <p class={cardDescription()}>Verify your email via OTP, then register your primary Passkey.</p>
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

                <Button class={button({ variant: "default" })} onClick={handleSendOtp}>
                  {() => (busy() ? "Sending…" : "Send Verification OTP")}
                </Button>
              </div>
            ) : step() === "otp" ? (
              <div class="elmo-stack">
                <p class="elmo-muted">Enter the 6-digit verification code sent to {email()}.</p>
                <OTPInput
                  maxLength={6}
                  aria-label="6-digit Email OTP"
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

                <Button class={button({ variant: "default" })} onClick={handleVerifyOtp}>
                  {() => (busy() ? "Verifying…" : "Verify Email OTP")}
                </Button>
              </div>
            ) : step() === "passkey" ? (
              <div class="elmo-stack">
                <p class="elmo-muted">
                  Email verified. Register your primary Passkey for {email()}.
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
