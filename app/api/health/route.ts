import { NextResponse } from "next/server";
import { probeSupabase } from "@/lib/db";

// Lightweight keep-alive & health check (exposes no user data)
export async function GET() {
  const probe = await probeSupabase();
  if (probe.error) {
    return NextResponse.json(
      { ok: false, supabase_configured: probe.configured, error: probe.error },
      { status: 503 }
    );
  }
  return NextResponse.json({ ok: true, supabase_configured: probe.configured });
}
