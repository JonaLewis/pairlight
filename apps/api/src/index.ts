import * as Sentry from "@sentry/node";
import { env } from "./env.js";

Sentry.init({ dsn: env.SENTRY_DSN, tracesSampleRate: 0.2 });

import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { startJobs } from "./jobs.js";

serve({ fetch: app.fetch, port: env.PORT }, (i) => console.log(`api listening on :${i.port}`));
if (env.JOBS === "on") startJobs();
