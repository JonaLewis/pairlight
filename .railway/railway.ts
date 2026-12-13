// Railway infrastructure for Pairlight. Preview with `railway config plan`, apply with
// `railway config apply` (run from the repo root; scripts/setup.sh does this for you).
// Each service deploys from GitHub `main` once CI has passed on that commit (`checkSuites: true`).
//
// Variables are not managed here (`managed: false`): scripts/setup.sh sets them with
// `railway variables`, and secrets never go in this file. docs/SETUP.md lists every one.
import { defineRailway, github, project, service } from "railway/iac";

const REPO = "JonaLewis/pairlight";
const REGION = "us-east4-eqdc4a"; // US East (Virginia), next to Supabase us-east-1

export default defineRailway(() => {
  // Hono API: search (Claude), applications and references, bookings, email. Holds every secret.
  const api = service("api", {
    source: github(REPO, { branch: "main", checkSuites: true }),
    build: { builder: "DOCKERFILE", dockerfilePath: "apps/api/Dockerfile", watchPatterns: ["/apps/api/**", "/supabase/**"] },
    healthcheck: "/health",
    replicas: { [REGION]: 1 },
  });

  // Expo web build (static files) served by `serve`. EXPO_PUBLIC_* are baked in at build time.
  const web = service("web", {
    source: github(REPO, { branch: "main", checkSuites: true }),
    build: { builder: "DOCKERFILE", dockerfilePath: "apps/web/Dockerfile", watchPatterns: ["/apps/web/**"] },
    healthcheck: "/",
    replicas: { [REGION]: 1 },
  });

  return project("pairlight", { variables: { managed: false }, resources: [api, web] });
});
