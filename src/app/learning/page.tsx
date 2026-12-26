import { redirect } from "next/navigation";
import { LEARNING_HUB_URL } from "@/lib/externalLinks";

export default function LearningPage() {
  redirect(LEARNING_HUB_URL);
}
