import postgres from "postgres";
import { env } from "./env.js";

// Plain Postgres as the database owner (no Supabase client): the API is the one place product rules live.
// prepare: false because Supabase's transaction pooler doesn't support prepared statements.
export const sql = postgres(env.DATABASE_URL, { prepare: false, onnotice: () => {} });
export type Sql = typeof sql;
