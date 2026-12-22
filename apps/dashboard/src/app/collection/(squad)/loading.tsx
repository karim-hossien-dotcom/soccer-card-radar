// R5: the Squad page and its loading skeleton live in this route group (the URL is still /collection) so that the
// loading boundary does not wrap /collection/[id]/share: a streamed loading state would turn that page's 404 for a
// sold or unknown card into a 200.
import { SquadSkeleton } from "../../skeleton";

export default function Loading() {
  return <SquadSkeleton />;
}
