export const b64uToBuffer = (s: string): ArrayBuffer => {
  const padded = s + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
};

export const decodeB64uField = (label: string, value: unknown): ArrayBuffer => {
  if (typeof value !== "string") throw new Error(`${label} is not a string`);
  return b64uToBuffer(value);
};

export const bufferToB64u = (buf: ArrayBuffer): string => {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const readParam = (name: string, fallback?: string): string => {
  if (typeof window === "undefined") return fallback ?? "";
  const fromUrl = new URLSearchParams(window.location.search).get(name);
  return fromUrl ?? fallback ?? "";
};

export const createPasskey = async (
  opts: { challenge: string; rpId: string; timeout?: number },
  email: string,
  displayName?: string,
): Promise<{ credentialId: string; attestationObject: string; clientDataJson: string }> => {
  if (!window.PublicKeyCredential) {
    throw new Error("This browser does not support WebAuthn passkeys.");
  }
  const challengeBuf = decodeB64uField("challenge", opts.challenge);
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: challengeBuf,
      rp: { name: "elmofire", id: opts.rpId },
      user: {
        id: new TextEncoder().encode(email),
        name: email,
        displayName: displayName || email,
      },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
      timeout: opts.timeout ?? 60000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("empty attestation");
  const attestation = cred.response as AuthenticatorAttestationResponse;
  return {
    credentialId: bufferToB64u(cred.rawId),
    attestationObject: bufferToB64u(attestation.attestationObject),
    clientDataJson: bufferToB64u(attestation.clientDataJSON),
  };
};
