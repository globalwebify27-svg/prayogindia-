import { Metadata } from "next";
import { ContactView } from "@/components/contact/ContactView";
import { getContactContent } from "@/lib/contactContentStore";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contact Us & Official Office | Prayog India Store",
  description:
    "Reach Prayog India mechatronics engineering support team, office phone, email, address, and WhatsApp.",
};

export default function ContactPage() {
  const content = getContactContent();
  return <ContactView content={content} />;
}
