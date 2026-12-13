import { createRemoteJWKSet, jwtVerify } from "jose";
import type { MiddlewareHandler } from "hono";
import { env } from "./env.js";

// Supabase Auth signs session JWTs with the project's asymmetric keys, published at this JWKS URL.
const jwks = createRemoteJWKSet(new URL(`${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`));

export type AuthVars = { Variables: { userId: string } };
export type MaybeAuthVars = { Variables: { userId: string | null } };

async function verify(header: string | undefined): Promise<string | null> {
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), jwks, {
      issuer: `${env.SUPABASE_URL}/auth/v1`,
      audience: "authenticated",
    });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export const requireUser: MiddlewareHandler<AuthVars> = async (c, next) => {
  const userId = await verify(c.req.header("authorization"));
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  c.set("userId", userId);
  await next();
};

/** For public routes that show more to a signed-in user. */
export const optionalUser: MiddlewareHandler<MaybeAuthVars> = async (c, next) => {
  c.set("userId", await verify(c.req.header("authorization")));
  await next();
};
