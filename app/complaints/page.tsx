import { FeedbackBody } from "@/components/feedback/FeedbackBody";
import { getReviews } from "@/lib/feedback";
import { SITE } from "@/lib/constants";

export const metadata = {
  title: "Complaints & Feedback",
  description: `File a ${SITE.name} complaint with a ticket number, track the reply, or leave a review.`,
};

// Step 5: server supplies approved reviews, island handles forms + lookup.
export default async function ComplaintsPage() {
  const { reviews } = await getReviews();
  return <FeedbackBody initialReviews={reviews} />;
}
