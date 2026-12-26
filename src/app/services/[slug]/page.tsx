import { Metadata } from "next";
import { getServiceContentBySlug } from "@/lib/servicesContentStore";
import { ServiceDetailView } from "@/components/services/ServiceDetailView";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const service = getServiceContentBySlug(slug);

  const title = service
    ? `${service.name} | Prayog India Services`
    : "Service Details | Prayog India";
  const description = service
    ? service.shortDescription
    : "Turnkey technology and educational lab setup services.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: service ? [{ url: service.image }] : [],
    },
  };
}

export default async function ServiceSlugPage({ params }: Props) {
  const { slug } = await params;
  const service = getServiceContentBySlug(slug);
  return <ServiceDetailView slug={slug} initialService={service} />;
}
