import { redirect } from "next/navigation";

// The scan overview moved to the admin section of Profile & Settings. The
// screener itself now opens on its first scanner.
export default function ScreenerIndexPage() {
  redirect("/screener/alpha-zone");
}
