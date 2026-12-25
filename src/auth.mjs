const PBKDF2_ITERATIONS = 310000;
const HASH_ALGORITHM = "SHA-256";
const encoder = new TextEncoder();

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

async function derivePassword(password, salt, iterations = PBKDF2_ITERATIONS) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]
  );
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: HASH_ALGORITHM,
    salt,
    iterations
  }, key, 256));
}

export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256) {
    throw new TypeError("密码长度必须为 12 至 256 个字符。");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePassword(password, salt);
  return {
    algorithm: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64Url(salt),
    hash: toBase64Url(hash)
  };
}

export async function verifyPassword(password, stored) {
  if (typeof password !== "string" || !stored ||
      stored.algorithm !== "PBKDF2-SHA256" ||
      stored.iterations !== PBKDF2_ITERATIONS ||
      typeof stored.salt !== "string" || typeof stored.hash !== "string") {
    return false;
  }
  try {
    const actual = await derivePassword(password, fromBase64Url(stored.salt));
    return constantTimeEqual(actual, fromBase64Url(stored.hash));
  } catch {
    return false;
  }
}

export function createSessionToken() {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashSessionToken(token) {
  if (typeof token !== "string" || token.length < 32 || token.length > 128) {
    throw new TypeError("无效的会话令牌。");
  }
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return toBase64Url(new Uint8Array(digest));
}
