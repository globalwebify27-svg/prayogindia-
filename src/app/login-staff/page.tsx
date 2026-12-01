import { redirect } from "next/navigation";

export default async function LegacyLoginStaffRedirect({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) {
  const params = await searchParams;
  const target = params?.redirect
    ? `/admin/login?redirect=${encodeURIComponent(params.redirect)}`
    : "/admin/login";
  redirect(target);
}
