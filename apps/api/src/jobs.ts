import { runReferenceReminders } from "./domain/applications.js";
import { expireRequests } from "./domain/bookings.js";

/** Background jobs, in-process (one API replica). Each run is idempotent, so a missed tick is harmless. */
export function startJobs() {
  const every = (name: string, minutes: number, fn: () => Promise<unknown>) => {
    const run = () => fn().catch((e) => console.error(`job ${name}`, e));
    setInterval(run, minutes * 60_000);
    run();
  };
  every("expire-requests", 10, () => expireRequests());
  every("reference-reminders", 60, () => runReferenceReminders());
}
