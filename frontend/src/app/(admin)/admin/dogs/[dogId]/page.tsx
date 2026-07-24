import { DogProfile } from "@/components/domain/dog-profile";

export default async function AdminDogPage({
  params,
}: {
  params: Promise<{ dogId: string }>;
}) {
  const { dogId } = await params;
  return <DogProfile dogId={dogId} backHref="/admin/customers" backLabel="Customers" />;
}
