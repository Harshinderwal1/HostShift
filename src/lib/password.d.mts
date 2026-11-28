export type PasswordHash = { salt: string; hash: string; algorithm: "argon2id" };

export declare function passwordParts(password: string): Promise<PasswordHash>;
export declare function verifyPassword(password: string, salt: string, expected: string, algorithm?: "argon2id" | "scrypt"): Promise<boolean>;
