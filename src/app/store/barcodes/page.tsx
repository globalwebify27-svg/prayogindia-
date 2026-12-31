"use client";

import { BarcodeGeneratorWorkspace } from "@/components/barcodes/BarcodeGeneratorWorkspace";

export default function StoreBarcodesPage() {
  return (
    <BarcodeGeneratorWorkspace
      productsApiUrl="/api/store/inventory"
      catalogHref="/store/inventory"
    />
  );
}
