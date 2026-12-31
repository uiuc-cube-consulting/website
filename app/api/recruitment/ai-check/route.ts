// Route shim — real handler in the feature folder. Segment config can't be
// re-exported, so `dynamic` and `maxDuration` are declared here too.
export { GET, POST } from "@/features/03-recruitment-ats/app/api/recruitment/ai-check/route";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
