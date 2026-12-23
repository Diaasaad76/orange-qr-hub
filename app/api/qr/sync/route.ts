import { NextResponse } from "next/server";
import { dbErrorStatus, dbStore, probeSupabase } from "@/lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token") || req.headers.get("x-sync-token");
    const expectedSecret = process.env.SYNC_SECRET;

    if (expectedSecret && token !== expectedSecret) {
      return NextResponse.json({ detail: "Unauthorized sync request" }, { status: 401 });
    }

    const probe = await probeSupabase();
    if (probe.error) {
      return NextResponse.json(
        {
          exported_at: new Date().toISOString(),
          count: 0,
          supabase_configured: probe.configured,
          supabase_error: probe.error,
          detail: probe.error,
          history: [],
          templates: [],
          surveys: [],
        },
        { status: 503 }
      );
    }

    const [history, templates, surveys] = await Promise.all([
      dbStore.getHistory(),
      dbStore.getTemplates(),
      dbStore.getSurveys(),
    ]);

    return NextResponse.json({
      exported_at: new Date().toISOString(),
      count: history.length,
      supabase_configured: probe.configured,
      supabase_error: null,
      history,
      templates,
      surveys,
    });
  } catch (error: any) {
    return NextResponse.json(
      { detail: error.message, supabase_error: error.message },
      { status: dbErrorStatus(error) }
    );
  }
}
