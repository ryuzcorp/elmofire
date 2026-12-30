import { Head } from "@ilha/inertia";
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

interface LoginProps {
  redirectUri?: string;
  state?: string;
  githubEnabled?: boolean;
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

const readParam = (name: string, fallback?: string): string => {
  const fromUrl = new URLSearchParams(window.location.search).get(name);
  return fromUrl ?? fallback ?? "";
};

const Login = (props: LoginProps) => {
  const email = atom("");
  const step = atom<"passkey" | "otp" | "done">("passkey");
  const otp = atom("");
  const busy = atom(false);
  const statusError = atom("");

  const handlePasskey = async () => {
    if (busy()) return;
    statusError.set("");
    if (!email().includes("@")) {
      statusError.set("Enter your account email to start sign-in.");
      return;
    }
    busy.set(true);
    try {
      const optRes = await fetch("/auth/passkey/options", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email(), kind: "login" }),
      });
      if (!optRes.ok) {
        statusError.set("Could not start Passkey challenge. Register first if this is a new account.");
        return;
      }
      const opts = await optRes.json();
      const allow: string[] = opts.allowCredentials ?? [];
      if (allow.length > 0 && window.PublicKeyCredential) {
        let assertion: AuthenticatorAssertionResponse | null = null;
        let rawId: ArrayBuffer | null = null;
        try {
          const cred = (await navigator.credentials.get({
            publicKey: {
              challenge: b64uToBuffer(opts.challenge),
              rpId: opts.rpId,
              allowCredentials: allow.map((id) => ({ type: "public-key" as const, id: b64uToBuffer(id) })),
              userVerification: opts.userVerification ?? "preferred",
              timeout: opts.timeout ?? 60000,
            },
          })) as PublicKeyCredential | null;
          if (!cred) throw new Error("empty assertion");
          assertion = cred.response as AuthenticatorAssertionResponse;
          rawId = cred.rawId;
        } catch {
          statusError.set("Passkey ceremony was cancelled. Try again when ready.");
          return;
        }
        if (!assertion || !rawId) {
          statusError.set("Passkey ceremony returned nothing. Try again.");
          return;
        }
        const verifyRes = await fetch("/auth/passkey/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            mode: "authentication",
            email: email(),
            credentialId: bufferToB64u(rawId),
            authenticatorData: bufferToB64u(assertion.authenticatorData),
            clientDataJSON: bufferToB64u(assertion.clientDataJSON),
            signature: bufferToB64u(assertion.signature),
          }),
        });
        if (!verifyRes.ok) {
          statusError.set("Passkey assertion was rejected. Check the credential and try again.");
          return;
        }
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
        statusError.set("Could not send the Email OTP code.");
        return;
      }
      step.set("otp");
    } finally {
      busy.set(false);
    }
  };

  const handleOtpVerify = async () => {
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
        statusError.set("Invalid or expired 6-digit Email OTP.");
        return;
      }
      const redirectUri = readParam("redirect_uri", props.redirectUri);
      if (redirectUri) {
        const confirmRes = await fetch("/auth/link/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            redirect_uri: redirectUri,
            state: readParam("state", props.state),
            code_challenge: readParam("code_challenge"),
            code_challenge_method: readParam("code_challenge_method") || "S256",
            scope: "deploy projects:read projects:write",
          }),
        });
        if (!confirmRes.ok) {
          statusError.set("Authenticated, but the CLI handoff failed. Retry from the terminal.");
          step.set("done");
          return;
        }
        const out = await confirmRes.json();
        window.location.href = out.redirect_to;
        return;
      }
      step.set("done");
    } finally {
      busy.set(false);
    }
  };

  return (
    <>
      <Head title="Sign in" />
      <section class={card()}>
        <div class={cardHeader()}>
          <div class="elmo-row">
            <h1 class={cardTitle()}>Sign in</h1>
            <span class={badge({ variant: "secondary" })}>
              {() => (step() === "passkey" ? "Factor 1 · Passkey" : "Factor 2 · Email OTP")}
            </span>
          </div>
          <p class={cardDescription()}>
            Authenticate with your WebAuthn Passkey followed by a 6-digit Email OTP.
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
            step() === "passkey" ? (
              <div class="elmo-stack">
                <div class="elmo-field">
                  <label class={label()} for="login-email">
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autocomplete="username webauthn"
                    placeholder="you@domain.com"
                    class={input()}
                    value={email()}
                    oninput={(e) => email.set(e.currentTarget.value)}
                  />
                </div>

                <Button class={button({ variant: "default" })} onClick={handlePasskey}>
                  {() => (busy() ? "Working…" : "Continue with Passkey")}
                </Button>

                {props.githubEnabled ? (
                  <a href="/auth/callback?provider=github" class={button({ variant: "outline" })}>
                    Continue with GitHub
                  </a>
                ) : null}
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

                <Button class={button({ variant: "default" })} onClick={handleOtpVerify}>
                  {() => (busy() ? "Verifying…" : "Verify Email OTP")}
                </Button>
              </div>
            ) : (
              <div class={alert({ variant: "success" })}>
                <div class={alertDescription()}>Authenticated. You may now return to the void CLI.</div>
              </div>
            )
          }
        </div>

        <div class={cardFooter()}>
          <span class="elmo-muted">Compatible with `npx void auth login`</span>
        </div>
      </section>
    </>
  );
};

export default Login;
