import { createClient, SupabaseClient } from "@supabase/supabase-js";

export class DbUnavailableError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
    this.name = "DbUnavailableError";
  }
}

export function dbErrorStatus(error: unknown): number {
  return error instanceof DbUnavailableError ? error.status : 500;
}

function getSupabaseConfig(): { url?: string; key?: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_KEY;
  return { url, key };
}

let supabaseInstance: SupabaseClient | null = null;
let supabaseCacheKey = "";

export function isSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseConfig();
  return Boolean(url && key);
}

export function getSupabase(): SupabaseClient | null {
  const { url, key } = getSupabaseConfig();
  if (!url || !key) return null;

  const cacheKey = `${url}|${key}`;
  if (!supabaseInstance || supabaseCacheKey !== cacheKey) {
    supabaseInstance = createClient(url, key, {
      auth: { persistSession: false },
    });
    supabaseCacheKey = cacheKey;
  }
  return supabaseInstance;
}

function requireSupabaseOrLocalFallback(): SupabaseClient | null {
  const sb = getSupabase();
  if (sb) return sb;
  // Never silently serve empty ephemeral memory on Vercel production deployments
  if (process.env.VERCEL) {
    throw new DbUnavailableError(
      "Cloud database (Supabase) environment variables are not configured on Vercel."
    );
  }
  return null;
}

function failSupabase(op: string, error: { message?: string } | null): never {
  const msg = error?.message || "Unknown Supabase error";
  console.error(`Supabase ${op} error:`, msg);
  throw new DbUnavailableError(`Cloud database error (${op}): ${msg}`);
}

export async function probeSupabase(): Promise<{ configured: boolean; error: string | null }> {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      error: process.env.VERCEL
        ? "Supabase environment variables are missing on Vercel (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY)."
        : null,
    };
  }
  const sb = getSupabase()!;
  const { error } = await sb.from("qr_history").select("id").limit(1);
  return { configured: true, error: error ? error.message || String(error) : null };
}

// Local-only fallback when running dev without Supabase configured (non-Vercel)
let memoryHistory: any[] = [];
let memoryTemplates: any[] = [];
let memorySurveys: any[] = [];

export const dbStore = {
  // --- History
  async getHistory() {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { data, error } = await sb
        .from("qr_history")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) failSupabase("getHistory", error);
      return data || [];
    }
    return memoryHistory;
  },

  async addHistory(item: {
    title: string;
    tab: string;
    data_json: string;
    customization_json: string;
    is_favorite?: boolean;
    user_name?: string;
    user_email?: string;
  }) {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { data, error } = await sb
        .from("qr_history")
        .insert([
          {
            title: item.title,
            tab: item.tab,
            data_json: item.data_json,
            customization_json: item.customization_json,
            is_favorite: !!item.is_favorite,
            user_name: item.user_name || "Colleague",
            user_email: item.user_email || "",
          },
        ])
        .select()
        .single();
      if (error) failSupabase("addHistory", error);
      return data;
    }
    const fallbackItem = {
      id: Date.now(),
      created_at: new Date().toISOString(),
      ...item,
    };
    memoryHistory = [fallbackItem, ...memoryHistory].slice(0, 500);
    return fallbackItem;
  },

  async deleteHistory(id: string | number) {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { error } = await sb.from("qr_history").delete().eq("id", id);
      if (error) failSupabase("deleteHistory", error);
      return;
    }
    memoryHistory = memoryHistory.filter((h) => String(h.id) !== String(id));
  },

  async updateHistoryTitle(id: string | number, title: string) {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { error } = await sb.from("qr_history").update({ title }).eq("id", id);
      if (error) failSupabase("updateHistoryTitle", error);
      return;
    }
    const idx = memoryHistory.findIndex((h) => String(h.id) === String(id));
    if (idx !== -1) memoryHistory[idx].title = title;
  },

  async toggleHistoryFavorite(id: string | number) {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { data, error: readErr } = await sb
        .from("qr_history")
        .select("is_favorite")
        .eq("id", id)
        .single();
      if (readErr) failSupabase("toggleHistoryFavorite.read", readErr);
      const { error } = await sb
        .from("qr_history")
        .update({ is_favorite: !data.is_favorite })
        .eq("id", id);
      if (error) failSupabase("toggleHistoryFavorite.write", error);
      return;
    }
    const idx = memoryHistory.findIndex((h) => String(h.id) === String(id));
    if (idx !== -1) memoryHistory[idx].is_favorite = !memoryHistory[idx].is_favorite;
  },

  // --- Templates
  async getTemplates() {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { data, error } = await sb
        .from("qr_templates")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) failSupabase("getTemplates", error);
      return data || [];
    }
    return memoryTemplates;
  },

  async addTemplate(tpl: { name: string; is_default: boolean; config_json: string }) {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { data, error } = await sb.from("qr_templates").insert([tpl]).select().single();
      if (error) failSupabase("addTemplate", error);
      return data;
    }
    const item = { id: Date.now(), created_at: new Date().toISOString(), ...tpl };
    memoryTemplates = [...memoryTemplates, item];
    return item;
  },

  async deleteTemplate(id: string | number) {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { error } = await sb.from("qr_templates").delete().eq("id", id);
      if (error) failSupabase("deleteTemplate", error);
      return;
    }
    memoryTemplates = memoryTemplates.filter((t) => String(t.id) !== String(id));
  },

  // --- Surveys
  async getSurveys() {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { data, error } = await sb
        .from("qr_surveys")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) failSupabase("getSurveys", error);
      return data || [];
    }
    return memorySurveys;
  },

  async addSurvey(survey: { survey_key: string; name: string; base_url: string; fields_json: string }) {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { data, error } = await sb.from("qr_surveys").insert([survey]).select().single();
      if (error) failSupabase("addSurvey", error);
      return data;
    }
    const item = { id: Date.now(), created_at: new Date().toISOString(), ...survey };
    memorySurveys = [...memorySurveys, item];
    return item;
  },

  async deleteSurvey(id: string | number) {
    const sb = requireSupabaseOrLocalFallback();
    if (sb) {
      const { error } = await sb.from("qr_surveys").delete().eq("id", id);
      if (error) failSupabase("deleteSurvey", error);
      return;
    }
    memorySurveys = memorySurveys.filter((s) => String(s.id) !== String(id));
  },
};
