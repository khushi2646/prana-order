import { redirect } from 'next/navigation';

// The separate edit screen is gone: products are edited on their own page. Old links land there.
export default async function EditProductRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/products/${id}`);
}
