import { BlogBody } from "@/components/blog/BlogBody";
import { TIPS } from "@/lib/tips";
import { SITE } from "@/lib/constants";

export const metadata = {
  title: "Car Tips Blog",
  description: `Practical car care notes from ${SITE.name} technicians, written for Lagos driving conditions.`,
};

// Step 8: static tips catalogue. Admin CMS (Step 9) can replace the source.
export default function BlogPage() {
  return <BlogBody tips={TIPS} />;
}
