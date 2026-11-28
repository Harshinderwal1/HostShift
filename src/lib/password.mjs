import { argon2, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const ARGON2_OPTIONS = Object.freeze({
  parallelism: 1,
  memory: 65_536,
  passes: 3,
  tagLength: 32,
});

function deriveArgon2id(password, salt) {
  return new Promise((resolve, reject) => {
    argon2("argon2id", {
      message: Buffer.from(password, "utf8"),
      nonce: Buffer.from(salt, "hex"),
      ...ARGON2_OPTIONS,
    }, (error, derivedKey) => error ? reject(error) : resolve(derivedKey));
  });
}

export async function passwordParts(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await deriveArgon2id(password, salt)).toString("hex");
  return { salt, hash, algorithm: "argon2id" };
}

export async function verifyPassword(password, salt, expected, algorithm = "scrypt") {
  let actual;
  try {
    actual = algorithm === "argon2id"
      ? await deriveArgon2id(password, salt)
      : scryptSync(password, salt, 64);
  } catch {
    return false;
  }
  const target = Buffer.from(expected, "hex");
  return actual.length === target.length && timingSafeEqual(actual, target);
}
