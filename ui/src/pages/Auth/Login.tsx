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
  const grant = atom("");
  const isRecovery = atom(false);
  // True once the server reports the account already holds keys: only then is
  // the email-recovery wording shown. Fresh emails enroll directly, no OTP.
  const recoveryAvailable = atom(false);
  const busy = atom(false);
  const statusError = atom("");

  const handlePasskey = async () => {
    if (busy()) return;
    statusError.set("");
    if (!email().includes("@")) {
      statusError.set("Enter your account email to sign in.");
      return;
    }
    busy.set(true);
    try {
      const optRes = await fetch("/auth/passkey/options", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email(), kind: "authentication" }),
      });
      if (!optRes.ok) {
        statusError.set("Could not start Passkey challenge. Register first if this is a new account.");
        return;
      }
      const opts = await optRes.json();
      const allow: string[] = opts.allowCredentials ?? [];
      const hasKeys = opts.hasKeys === true || allow.length > 0;
      if (!hasKeys) {
        // No keys enrolled: create the first passkey directly, no OTP detour.
        await handleFirstEnroll();
        return;
      }
      recoveryAvailable.set(true);
      if (!window.PublicKeyCredential) {
        statusError.set("This browser cannot use passkeys. Use email recovery below to enroll one.");
        return;
      }
      let assertion: AuthenticatorAssertionResponse | null = null;
      let rawId: ArrayBuffer | null = null;
      const decodeStep = (label: string, s: unknown): ArrayBuffer => {
        try {
          if (typeof s !== "string") throw new Error(`expected string, got ${typeof s}`);
          return b64uToBuffer(s);
        } catch (decErr) {
          let bad = "none-ascii";
          if (typeof s === "string") {
            for (let i = 0; i < s.length; i++) {
              const c = s.charCodeAt(i);
              if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95 || c === 61)) {
                bad = `U+${c.toString(16).toUpperCase().padStart(4, "0")} at ${i}`;
                break;
              }
            }
          }
          const preview = typeof s === "string" ? `${s.slice(0, 8)}…len=${s.length}` : String(s);
          console.error("passkey decode failed", { label, preview, bad, full: s });
          throw new Error(`decode ${label} [${preview} first-bad=${bad}]: ${decErr instanceof Error ? decErr.message : decErr}`);
        }
      };
      let challengeBuf: ArrayBuffer;
      let allowList: { type: "public-key"; id: ArrayBuffer }[];
      try {
        challengeBuf = decodeStep("challenge", opts.challenge);
        allowList = allow.map((id, i) => ({ type: "public-key" as const, id: decodeStep(`allow[${i}]`, id) }));
      } catch (decErr) {
        const detail = decErr instanceof Error ? decErr.message : String(decErr);
        statusError.set(`Passkey ceremony failed (BadEncoding: ${detail}). Try again when ready.`);
        return;
      }
      try {
        const cred = (await navigator.credentials.get({
          publicKey: {
            challenge: challengeBuf,
            rpId: opts.rpId,
            allowCredentials: allowList,
            userVerification: opts.userVerification ?? "preferred",
            timeout: opts.timeout ?? 60000,
          },
        })) as PublicKeyCredential | null;
        if (!cred) throw new Error("empty assertion");
        assertion = cred.response as AuthenticatorAssertionResponse;
        rawId = cred.rawId;
      } catch (credErr) {
        console.error("passkey ceremony failed", credErr);
        const name = credErr instanceof Error ? credErr.name : "UnknownError";
        const detail = credErr instanceof Error && credErr.message ? `: ${credErr.message}` : "";
        statusError.set(`Passkey ceremony failed (${name}${detail}). Try again when ready.`);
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
          kind: "authentication",
          email: email(),
          challenge: opts.challenge,
          credentialId: bufferToB64u(rawId),
          authData: bufferToB64u(assertion.authenticatorData),
          clientDataJson: bufferToB64u(assertion.clientDataJSON),
          signature: bufferToB64u(assertion.signature),
        }),
      });
      if (!verifyRes.ok) {
        let message = "Passkey assertion was rejected. Check the credential and try again.";
        try {
          const err = await verifyRes.json();
          if (typeof err?.message === "string" && err.message) message = err.message;
        } catch { /* keep default */ }
        statusError.set(message);
        return;
      }
      await finishLogin();
    } finally {
      busy.set(false);
    }
  };

  const handleFirstEnroll = async () => {
    statusError.set("");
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
          let bad = "none-ascii";
          if (typeof s === "string") {
            for (let i = 0; i < s.length; i++) {
              const c = s.charCodeAt(i);
              if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95 || c === 61)) {
                bad = `U+${c.toString(16).toUpperCase().padStart(4, "0")} at ${i}`;
                break;
              }
            }
          }
          const preview = typeof s === "string" ? `${s.slice(0, 8)}…len=${s.length}` : String(s);
          console.error("passkey decode failed", { label, preview, bad, full: s });
          throw new Error(`decode ${label} [${preview} first-bad=${bad}]: ${decErr instanceof Error ? decErr.message : decErr}`);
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
              displayName: email(),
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
        // A grant requirement here means a key landed after our check (or the
        // account already holds keys): fall back to the recovery flow.
        let message = "Passkey enrollment was rejected. Try again.";
        try {
          const err = await verifyRes.json();
          if (typeof err?.message === "string" && err.message) message = err.message;
        } catch { /* keep default */ }
        statusError.set(message);
        if (message.toLowerCase().includes("grant")) recoveryAvailable.set(true);
        return;
      }
      await finishLogin();
    } finally {
      busy.set(false);
    }
  };

  const finishLogin = async () => {
    // The real Void CLI opens the login page with `redirect` (its loopback
    // callback URL); our own link flow uses `redirect_uri`. Accept either.
    const redirectUri = readParam("redirect_uri", props.redirectUri) || readParam("redirect");
    if (redirectUri) {
      // Return directly to a same-origin approval page (e.g. after a 401
      // round-trip from `/auth/link` or `/oauth/authorize`).
      if (redirectUri.startsWith("/") && !redirectUri.startsWith("//") && !redirectUri.startsWith("/\\")) {
        const target = new URL(redirectUri, window.location.origin);
        if (target.origin === window.location.origin) {
          window.location.href = target.pathname + target.search + target.hash;
          return;
        }
      }
      // Hand off to the CLI approval page instead of auto-confirming and
      // redirecting straight to the loopback URL (which dead-ends when the
      // CLI runs on another machine).
      if (window.location.search) {
        window.location.href = `/auth/link${window.location.search}`;
      } else {
        const params = new URLSearchParams({ redirect_uri: redirectUri });
        const state = readParam("state", props.state);
        if (state) params.set("state", state);
        window.location.href = `/auth/link?${params.toString()}`;
      }
      return;
    }
    step.set("done");
  };

  const startRecovery = () => {
    statusError.set("");
    if (!email().includes("@")) {
      statusError.set("Enter your account email to recover it.");
      return;
    }
    grant.set("");
    otp.set("");
    isRecovery.set(true);
    step.set("otp");
  };

  const backToPasskey = () => {
    statusError.set("");
    grant.set("");
    otp.set("");
    isRecovery.set(false);
    step.set("passkey");
  };

  const handleSendOtp = async () => {
    if (busy()) return;
    statusError.set("");
    busy.set(true);
    try {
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
      statusError.set("");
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
      const out = await res.json();
      if (!out.enrollment_token) {
        statusError.set("Email verified but no enrollment grant was issued. Try again.");
        return;
      }
      grant.set(out.enrollment_token);
    } finally {
      busy.set(false);
    }
  };

  const handleRecoverEnroll = async () => {
    if (busy()) return;
    statusError.set("");
    if (!grant()) {
      statusError.set("Verify the Email OTP code first.");
      return;
    }
    busy.set(true);
    try {
      const optRes = await fetch("/auth/passkey/options", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email(), kind: "registration" }),
      });
      if (!optRes.ok) {
        statusError.set("Could not start recovery enrollment. Request a fresh code.");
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
          let bad = "none-ascii";
          if (typeof s === "string") {
            for (let i = 0; i < s.length; i++) {
              const c = s.charCodeAt(i);
              if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95 || c === 61)) {
                bad = `U+${c.toString(16).toUpperCase().padStart(4, "0")} at ${i}`;
                break;
              }
            }
          }
          const preview = typeof s === "string" ? `${s.slice(0, 8)}…len=${s.length}` : String(s);
          console.error("passkey decode failed", { label, preview, bad, full: s });
          throw new Error(`decode ${label} [${preview} first-bad=${bad}]: ${decErr instanceof Error ? decErr.message : decErr}`);
        }
      };
      let challengeBuf: ArrayBuffer;
      try {
        challengeBuf = decodeStep("challenge", opts.challenge);
      } catch (decErr) {
        const detail = decErr instanceof Error ? decErr.message : String(decErr);
        statusError.set(`Recovery enrollment failed (BadEncoding: ${detail}). Try again when ready.`);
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
              displayName: email(),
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
        console.error("recovery enrollment failed", credErr);
        const name = credErr instanceof Error ? credErr.name : "UnknownError";
        const detail = credErr instanceof Error && credErr.message ? `: ${credErr.message}` : "";
        statusError.set(`Recovery enrollment failed (${name}${detail}). Try again when ready.`);
        return;
      }
      if (!attestation || !rawId) {
        statusError.set("Recovery enrollment returned nothing. Try again.");
        return;
      }
      const recoverRes = await fetch("/auth/recover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: email(),
          challenge: opts.challenge,
          credentialId: bufferToB64u(rawId),
          attestationObject: bufferToB64u(attestation.attestationObject),
          clientDataJson: bufferToB64u(attestation.clientDataJSON),
          enrollmentToken: grant(),
        }),
      });
      if (!recoverRes.ok) {
        statusError.set("Recovery enrollment was rejected. Request a fresh code and try again.");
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
              {() =>
                step() === "passkey" ? "Passkey" : step() === "otp" ? "Email recovery" : "Done"
              }
            </span>
          </div>
          <p class={cardDescription()}>
            Sign in with your WebAuthn Passkey — the only login credential.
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

                <p class="elmo-muted">
                  New here? Entering your email above enrolls your first passkey directly.
                </p>

                {() =>
                  recoveryAvailable() ? (
                    <Button class={button({ variant: "outline" })} onClick={startRecovery}>
                      Lost your passkey? Use email recovery
                    </Button>
                  ) : null
                }

                {props.githubEnabled ? (
                  <a href="/auth/callback?provider=github" class={button({ variant: "outline" })}>
                    Continue with GitHub
                  </a>
                ) : null}
              </div>
            ) : step() === "otp" ? (
              <div class="elmo-stack">
                <p class="elmo-muted">
                  Enter the 6-digit verification code sent to {email()} to prove ownership of this
                  address, then enroll a replacement passkey.
                </p>
                <Button class={button({ variant: "outline" })} onClick={handleSendOtp}>
                  {() => (busy() ? "Sending…" : "Send recovery code")}
                </Button>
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

                {() =>
                  grant() ? (
                    <Button class={button({ variant: "default" })} onClick={handleRecoverEnroll}>
                      {() => (busy() ? "Waiting for authenticator…" : "Enroll replacement passkey")}
                    </Button>
                  ) : null
                }

                <Button class={button({ variant: "ghost" })} onClick={backToPasskey}>
                  Back to Passkey sign-in
                </Button>
              </div>
            ) : (
              <div class="elmo-stack">
                {() =>
                  isRecovery() ? (
                    <div class={alert({ variant: "success" })}>
                      <div class={alertDescription()}>
                        Replacement passkey enrolled. Sign in with it now.
                      </div>
                    </div>
                  ) : (
                    <div class={alert({ variant: "success" })}>
                      <div class={alertDescription()}>Authenticated. You may now return to the void CLI.</div>
                    </div>
                  )
                }
                {() =>
                  isRecovery() ? (
                    <Button class={button({ variant: "default" })} onClick={backToPasskey}>
                      Sign in with new passkey
                    </Button>
                  ) : null
                }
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
