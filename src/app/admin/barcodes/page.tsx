"use client";

import { BarcodeGeneratorWorkspace } from "@/components/barcodes/BarcodeGeneratorWorkspace";

export default function AdminBarcodesPage() {
  return (
    <BarcodeGeneratorWorkspace
      productsApiUrl="/api/admin/products?limit=50"
      catalogHref="/admin/products"
    />
  );
}
