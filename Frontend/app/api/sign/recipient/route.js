import { bridgeESignature } from "@/lib/esignature_context_bridge";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = req => bridgeESignature(req,"recipient");
export const POST = req => bridgeESignature(req,"recipient");
