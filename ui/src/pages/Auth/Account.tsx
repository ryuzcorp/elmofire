import { Head, Link } from "@ilha/inertia";
import { Button } from "@ilha/ui-sdk/button";
import { OTPInput, OTPInputGroup, OTPInputSeparator, OTPInputSlot } from "@ilha/ui-sdk/otp-input";
import { alert, alertDescription } from "coatx/alert";
import { badge } from "coatx/badge";
import { button } from "coatx/button";
import { card, cardContent, cardDescription, cardFooter, cardHeader, cardTitle } from "coatx/card";
import { inputOtp, inputOtpGroup, inputOtpSeparator, inputOtpSlot } from "coatx/input-otp";
import { atom } from "ilha";
import { createPasskey } from "../../lib/webauthn";

interface MeUser {
  id: string;
  email: string;
  login?: string;
  displayName?: string;
  role: string;
  plan?: string;
}

interface SessionItem {
  id: string;
  ip: string;
  userAgent: string;
  createdAtMs: number;
  expiresAtMs: number;
  current: boolean;
}

interface PasskeyItem {
  credentialId: string;
  label: string;
  signCount: number;
  createdAtMs: number;
  lastUsedAtMs: number;
}

interface ContainerStatus {
  enabled: boolean;
  kvm: boolean;
  firecracker: boolean;
  kernel: boolean;
  maxInstances: number;
  maxContainersGlobal?: number;
  memMib?: number;
  vcpus?: number;
}

interface ContainerMetrics {
  activeVms: number;
  maxContainersGlobal: number;
  memMibPerVm: number;
  vcpusPerVm: number;
  hostMemTotalMib: number;
  hostMemAvailableMib: number;
  totalRssMib: number;
  loadAvg1m: string;
}

const formatTime = (ms: number): string => {
  if (!ms) return "Never";
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ms);
  }
};

const shortId = (value: string): string =>
  value.length > 18 ? `${value.slice(0, 10)}…${value.slice(-6)}` : value;

const Account = () => {
  const loading = atom(true);
  const unauthenticated = atom(false);
  const me = atom<MeUser | null>(null);
  const sessions = atom<SessionItem[]>([]);
  const passkeys = atom<PasskeyItem[]>([]);
  const containers = atom<ContainerStatus | null>(null);
  const containerMetrics = atom<ContainerMetrics | null>(null);
  const busy = atom(false);
  const statusError = atom("");
  const statusOk = atom("");

  // Add-passkey OTP flow
  const addStep = atom<"idle" | "otp" | "enroll">("idle");
  const otp = atom("");
  const grant = atom("");

  const loadAll = async () => {
    loading.set(true);
    statusError.set("");
    try {
      const [meRes, sessRes, pkRes, ctRes, cmRes] = await Promise.all([
        fetch("/me"),
        fetch("/me/sessions"),
        fetch("/me/passkeys"),
        fetch("/containers/status"),
        fetch("/containers/metrics"),
      ]);
      if (meRes.status === 401 || sessRes.status === 401 || pkRes.status === 401) {
        unauthenticated.set(true);
        return;
      }
      if (meRes.ok) {
        const body = await meRes.json();
        me.set(body?.user ?? body ?? null);
      }
      if (sessRes.ok) {
        const body = await sessRes.json();
        sessions.set(Array.isArray(body) ? body : []);
      }
      if (pkRes.ok) {
        const body = await pkRes.json();
        passkeys.set(Array.isArray(body) ? body : []);
      }
      if (ctRes.ok) {
        containers.set((await ctRes.json()) as ContainerStatus);
      }
      if (cmRes.ok) {
        containerMetrics.set((await cmRes.json()) as ContainerMetrics);
      }
      unauthenticated.set(false);
    } catch {
      statusError.set("Failed to load account details.");
    } finally {
      loading.set(false);
    }
  };

  if (typeof window !== "undefined") {
    void loadAll();
  }

  const revokeSession = async (id: string) => {
    if (busy()) return;
    busy.set(true);
    statusError.set("");
    statusOk.set("");
    try {
      const res = await fetch(`/me/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        statusError.set("Could not revoke session.");
        return;
      }
      statusOk.set("Session revoked.");
      await loadAll();
    } finally {
      busy.set(false);
    }
  };

  const revokeAllSessions = async () => {
    if (busy()) return;
    busy.set(true);
    statusError.set("");
    statusOk.set("");
    try {
      const res = await fetch("/me/sessions/revoke", { method: "POST" });
      if (!res.ok) {
        statusError.set("Could not revoke sessions.");
        return;
      }
      statusOk.set("Signed out of all sessions.");
      unauthenticated.set(true);
      sessions.set([]);
    } finally {
      busy.set(false);
    }
  };

  const deletePasskey = async (credentialId: string) => {
    if (busy()) return;
    busy.set(true);
    statusError.set("");
    statusOk.set("");
    try {
      const res = await fetch(`/me/passkeys/${encodeURIComponent(credentialId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        let msg = "Could not delete passkey.";
        try {
          const body = await res.json();
          if (typeof body?.message === "string" && body.message) msg = body.message;
        } catch {
          /* keep default */
        }
        statusError.set(msg);
        return;
      }
      statusOk.set("Passkey removed.");
      await loadAll();
    } finally {
      busy.set(false);
    }
  };

  const startAddPasskey = async () => {
    const user = me();
    if (!user || busy()) return;
    busy.set(true);
    statusError.set("");
    statusOk.set("");
    try {
      const res = await fetch("/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: user.email }),
      });
      if (res.status === 429) {
        statusError.set("Too many codes requested. Wait a few minutes and try again.");
        return;
      }
      if (!res.ok) {
        statusError.set("Could not send verification code.");
        return;
      }
      otp.set("");
      grant.set("");
      addStep.set("otp");
      statusOk.set(`Verification code sent to ${user.email}.`);
    } finally {
      busy.set(false);
    }
  };

  const verifyAddOtp = async () => {
    const user = me();
    if (!user || busy()) return;
    busy.set(true);
    statusError.set("");
    statusOk.set("");
    try {
      const res = await fetch("/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: user.email, code: otp() }),
      });
      if (!res.ok) {
        statusError.set("Invalid or expired verification code.");
        return;
      }
      const out = await res.json();
      if (!out?.enrollment_token) {
        statusError.set("Verification succeeded but no enrollment grant was issued.");
        return;
      }
      grant.set(out.enrollment_token);
      addStep.set("enroll");
    } finally {
      busy.set(false);
    }
  };

  const enrollAdditionalPasskey = async () => {
    const user = me();
    if (!user || busy()) return;
    busy.set(true);
    statusError.set("");
    statusOk.set("");
    try {
      const optRes = await fetch("/auth/passkey/options", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: user.email, kind: "registration" }),
      });
      if (!optRes.ok) {
        statusError.set("Could not start passkey enrollment.");
        return;
      }
      const opts = await optRes.json();
      let att;
      try {
        att = await createPasskey(opts, user.email, user.displayName || user.email);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        statusError.set(`Passkey enrollment failed: ${msg}`);
        return;
      }
      const addRes = await fetch("/auth/passkey/add", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          challenge: opts.challenge,
          credentialId: att.credentialId,
          attestationObject: att.attestationObject,
          clientDataJson: att.clientDataJson,
          enrollmentToken: grant(),
        }),
      });
      if (!addRes.ok) {
        statusError.set("Passkey enrollment was rejected.");
        return;
      }
      addStep.set("idle");
      grant.set("");
      otp.set("");
      statusOk.set("New passkey added.");
      await loadAll();
    } finally {
      busy.set(false);
    }
  };

  return (
    <>
      <Head title="Account" />
      <section class={card()}>
        <div class={cardHeader()}>
          <div class="elmo-row">
            <h1 class={cardTitle()}>Account Security</h1>
            {() => {
              const user = me();
              return user ? <span class={badge({ variant: "secondary" })}>{user.plan || user.role}</span> : null;
            }}
          </div>
          <p class={cardDescription()}>
            {() => {
              const user = me();
              return user ? user.login || user.email : "Manage passkeys and active CLI/browser sessions.";
            }}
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
            statusOk() ? (
              <div class={alert({ variant: "success" })}>
                <div class={alertDescription()}>{statusOk()}</div>
              </div>
            ) : null
          }

          {() =>
            loading() ? (
              <p class="elmo-muted">Loading account…</p>
            ) : unauthenticated() ? (
              <div class="elmo-stack">
                <p>You are not signed in.</p>
                <div>
                  <a href="/auth/login?redirect_uri=/account" class={button({ variant: "default" })}>
                    Sign in with Passkey
                  </a>
                </div>
              </div>
            ) : (
              <div class="elmo-stack">
                <div class="elmo-stack">
                  <div class="elmo-row">
                    <h2>Passkeys</h2>
                    {() =>
                      addStep() === "idle" ? (
                        <Button class={button({ variant: "outline" })} onClick={startAddPasskey}>
                          Add passkey
                        </Button>
                      ) : null
                    }
                  </div>
                  {() =>
                    addStep() === "otp" ? (
                      <div class="elmo-stack">
                        <p class="elmo-muted">Enter the 6-digit code sent to your email.</p>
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
                        <div class="elmo-row" style="justify-content:flex-start">
                          <Button class={button({ variant: "default" })} onClick={verifyAddOtp}>
                            {() => (busy() ? "Verifying…" : "Verify code")}
                          </Button>
                          <Button class={button({ variant: "ghost" })} onClick={() => addStep.set("idle")}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : addStep() === "enroll" ? (
                      <div class="elmo-row" style="justify-content:flex-start">
                        <Button class={button({ variant: "default" })} onClick={enrollAdditionalPasskey}>
                          {() => (busy() ? "Waiting for authenticator…" : "Enroll new passkey")}
                        </Button>
                        <Button class={button({ variant: "ghost" })} onClick={() => addStep.set("idle")}>
                          Cancel
                        </Button>
                      </div>
                    ) : null
                  }
                  {() =>
                    passkeys().length === 0 ? (
                      <p class="elmo-muted">No passkeys enrolled.</p>
                    ) : (
                      <div class="elmo-stack">
                        {passkeys().map((pk) => (
                          <div class="elmo-row" style="flex-wrap:wrap;gap:0.5rem">
                            <div>
                              <strong>{pk.label}</strong>{" "}
                              <span class="elmo-muted">({shortId(pk.credentialId)})</span>
                              <div class="elmo-muted">
                                Last used: {formatTime(pk.lastUsedAtMs)} · Sign count: {pk.signCount}
                              </div>
                            </div>
                            <Button
                              class={button({ variant: "outline" })}
                              disabled={passkeys().length <= 1 || busy()}
                              onClick={() => deletePasskey(pk.credentialId)}
                            >
                              Remove
                            </Button>
                          </div>
                        ))}
                      </div>
                    )
                  }
                </div>

                <div class="elmo-stack">
                  <div class="elmo-row">
                    <h2>Active sessions</h2>
                    <Button class={button({ variant: "destructive" })} onClick={revokeAllSessions}>
                      Sign out everywhere
                    </Button>
                  </div>
                  {() =>
                    sessions().length === 0 ? (
                      <p class="elmo-muted">No active sessions.</p>
                    ) : (
                      <div class="elmo-stack">
                        {sessions().map((s) => (
                          <div class="elmo-row" style="flex-wrap:wrap;gap:0.5rem">
                            <div>
                              <strong>{shortId(s.id)}</strong>{" "}
                              {s.current ? <span class={badge({ variant: "outline" })}>Current</span> : null}
                              <div class="elmo-muted">
                                {s.ip || "Unknown IP"} · Expires {formatTime(s.expiresAtMs)}
                              </div>
                            </div>
                            <Button
                              class={button({ variant: "outline" })}
                              onClick={() => revokeSession(s.id)}
                            >
                              Revoke
                            </Button>
                          </div>
                        ))}
                      </div>
                    )
                  }
                </div>

                {() => {
                  const cs = containers();
                  const cm = containerMetrics();
                  if (!cs) return null;
                  return (
                    <div class="elmo-stack">
                      <div class="elmo-row">
                        <h2>Containers (Firecracker)</h2>
                        <span class={badge({ variant: cs.enabled ? "outline" : "secondary" })}>
                          {cs.enabled ? "Enabled" : "Not configured"}
                        </span>
                      </div>
                      <p class="elmo-muted">
                        KVM: {cs.kvm ? "ready" : "missing"} · Firecracker: {cs.firecracker ? "ready" : "missing"} ·
                        Kernel: {cs.kernel ? "ready" : "missing"} · Max instances: {cs.maxInstances}
                      </p>
                      {cm ? (
                        <p class="elmo-muted">
                          Active VMs: {cm.activeVms}/{cm.maxContainersGlobal} · VM spec: {cm.vcpusPerVm} vCPU /{" "}
                          {cm.memMibPerVm} MiB · Host RAM avail: {cm.hostMemAvailableMib}/{cm.hostMemTotalMib} MiB ·
                          VM RSS: {cm.totalRssMib} MiB · Load (1m): {cm.loadAvg1m}
                        </p>
                      ) : null}
                    </div>
                  );
                }}
              </div>
            )
          }
        </div>

        <div class={cardFooter()}>
          <Link href="/auth/login" class="elmo-muted">
            Sign-in page
          </Link>
        </div>
      </section>
    </>
  );
};

export default Account;
