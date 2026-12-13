import { z } from "zod";

const Env = z.object({
  PORT: z.coerce.number().default(8080),
  SUPABASE_URL: z.string().url(),
  DATABASE_URL: z.string(),
  // Search: a fast model turns a brief into filters; a stronger model writes the "why this speaker" lines.
  ANTHROPIC_API_KEY: z.string().optional(),
  BRIEF_MODEL: z.string().default("claude-haiku-5-5"),
  MATCH_MODEL: z.string().default("claude-sonnet-5-5"),
  SEARCHES_PER_HOUR: z.coerce.number().default(30),
  // Email (Resend). Without a key, or with EMAIL=off, messages are logged instead of sent.
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Pairlight <hello@example.com>"),
  EMAIL: z.enum(["on", "off"]).default("on"),
  APP_URL: z.string().url().default("http://localhost:8081"),
  CORS_ORIGINS: z.string().optional(),
  JOBS: z.enum(["on", "off"]).default("on"),
  SENTRY_DSN: z.string().optional(),
});

export const env = Env.parse(process.env);
