import { NextResponse } from "next/server";
import { bridgeDownload } from "@/lib/download_bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req, context) {
  const params = await context.params;
  const itemId = String(params?.itemId || "").trim();
  if (!itemId || itemId.length > 512 || /[\x00-\x1F\x7F]/u.test(itemId)) {
    return NextResponse.json({ detail: {
      error: "invalid_vault_item_id", message: "A valid Vault item ID is required.",
    } }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }
  return bridgeDownload(req, `/api/v1/analyzer/vault/items/${encodeURIComponent(itemId)}/download`, {
    requireAuth: true, fallbackName: "vault-item", backendError: "vault_backend_unreachable",
  });
}
