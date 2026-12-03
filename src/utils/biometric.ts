export interface BiometricCapability {
  supported: boolean;
  platformAvailable: boolean;
  inIframe: boolean;
}

export type BiometricErrorReason = 'blocked' | 'cancelled' | 'unavailable' | 'unsupported';

function getRpConfig() {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':');
  return isIp || !hostname ? { name: 'FreshStock' } : { name: 'FreshStock', id: hostname };
}

function getRpId(): string | undefined {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':');
  return isIp || !hostname ? undefined : hostname;
}

export async function checkBiometricCapability(): Promise<BiometricCapability> {
  let inIframe = false;
  try {
    inIframe = typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    inIframe = true;
  }

  const supported =
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials?.create === 'function';

  if (!supported) {
    return { supported: false, platformAvailable: false, inIframe };
  }

  try {
    const platformAvailable = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return { supported: true, platformAvailable, inIframe };
  } catch {
    return { supported: true, platformAvailable: false, inIframe };
  }
}

export async function registerPlatformBiometric(
  userName: string
): Promise<{ ok: true; credentialId: string } | { ok: false; reason: BiometricErrorReason }> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials?.create) {
    return { ok: false, reason: 'unsupported' };
  }

  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }

  try {
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16);
    window.crypto.getRandomValues(userId);

    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: getRpConfig(),
        user: {
          id: userId,
          name: 'manager@freshstock.local',
          displayName: userName || 'Store Manager',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 45000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!cred) {
      return { ok: false, reason: 'cancelled' };
    }
    const b64 = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
    return { ok: true, credentialId: b64 };
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    if (err?.name === 'SecurityError' || msg.includes('publickey-credentials') || msg.includes('permissions policy')) {
      return { ok: false, reason: 'blocked' };
    }
    if (err?.name === 'NotAllowedError') {
      return { ok: false, reason: inIframe ? 'blocked' : 'cancelled' };
    }
    if (err?.name === 'NotSupportedError' || err?.name === 'InvalidStateError') {
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: false, reason: 'unsupported' };
  }
}

export async function verifyPlatformBiometric(credentialId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials?.get || !credentialId) {
    return false;
  }
  try {
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const rawId = Uint8Array.from(atob(credentialId), (c) => c.charCodeAt(0));
    const rpId = getRpId();
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        ...(rpId ? { rpId } : {}),
        allowCredentials: [{ id: rawId, type: 'public-key', transports: ['internal'] }],
        userVerification: 'required',
        timeout: 45000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}
