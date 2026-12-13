import { z } from "zod";
import { sql } from "../db.js";
import { DomainError } from "./errors.js";

export interface Profile {
  id: string;
  role: "hirer" | "speaker" | "admin";
  full_name: string;
  email: string | null;
  org_id: string | null;
  job_title: string | null;
  time_zone: string;
}

export async function getProfile(userId: string): Promise<Profile> {
  const [p] = await sql<Profile[]>`
    select id, role, full_name, email, org_id, job_title, time_zone from profiles where id = ${userId}`;
  if (p) return p;
  // The auth trigger normally creates it; this covers users created before the migration ran.
  const [created] = await sql<Profile[]>`
    insert into profiles (id, email) select id, email from auth.users where id = ${userId}
    on conflict (id) do update set id = excluded.id
    returning id, role, full_name, email, org_id, job_title, time_zone`;
  if (!created) throw new DomainError(401, "unknown user");
  return created;
}

export async function me(userId: string) {
  const p = await getProfile(userId);
  const [org] = p.org_id ? await sql<{ id: string; name: string }[]>`select id, name from organizations where id = ${p.org_id}` : [];
  const [speaker] = await sql<{ id: string; slug: string; status: string }[]>`
    select id, slug, status from speakers where profile_id = ${userId}`;
  return { ...p, organization: org ?? null, speaker: speaker ?? null };
}

export const UpdateMe = z.object({
  full_name: z.string().trim().min(1).max(120).optional(),
  job_title: z.string().trim().max(120).nullable().optional(),
  time_zone: z.string().max(64).optional(),
  company_name: z.string().trim().min(1).max(160).optional(),
});

export async function updateMe(userId: string, input: z.infer<typeof UpdateMe>) {
  const p = await getProfile(userId);
  if (input.time_zone && !validTimeZone(input.time_zone)) throw new DomainError(400, "unknown time zone");
  await sql`update profiles set
      full_name = coalesce(${input.full_name ?? null}, full_name),
      job_title = ${input.job_title === undefined ? sql`job_title` : input.job_title},
      time_zone = coalesce(${input.time_zone ?? null}, time_zone)
    where id = ${userId}`;
  if (input.company_name) await setCompany(p, input.company_name);
  return me(userId);
}

/** V1 keeps one hirer per organization; renaming updates it. Teams arrive later. */
export async function setCompany(p: Profile, name: string): Promise<string> {
  if (p.org_id) {
    await sql`update organizations set name = ${name} where id = ${p.org_id}`;
    return p.org_id;
  }
  const domain = p.email?.split("@")[1]?.toLowerCase() ?? null;
  const [org] = await sql<{ id: string }[]>`insert into organizations (name, domain) values (${name}, ${domain}) returning id`;
  await sql`update profiles set org_id = ${org.id} where id = ${p.id}`;
  return org.id;
}

export async function requireAdmin(userId: string): Promise<Profile> {
  const p = await getProfile(userId);
  if (p.role !== "admin") throw new DomainError(403, "admins only");
  return p;
}

export function validTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
