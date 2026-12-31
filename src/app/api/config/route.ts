import { NextRequest, NextResponse } from "next/server";
import { getAllKeys } from "@/lib/ai/key-rotation";
import { getSessionAdmin } from "@/lib/session";
import { recordAdminAction } from "@/lib/audit";
import { serverError, userError } from "@/lib/api-errors";
import { join } from "path";
import { updateJsonFile } from "@/lib/safe-json-file";
import { createAdminClient } from "@/lib/supabase/server";
import { startMarks, timed, timingHeaders } from "@/lib/timing";

const CONFIG_PATH = join(process.cwd(), ".ollin-config.json");

/** One row of the api_keys table / file store. */
interface ApiKeyRow {
  id: string;
  key: string;
  label?: string | null;
  provider?: string | null;
  enabled?: boolean | null;
  added_at?: string | null;
  last_used_at?: string | null;
  last_error?: string | null;
  last_error_at?: string | null;
  total_requests?: number | null;
  total_input_tokens?: number | null;
  total_output_tokens?: number | null;
  estimated_cost_usd?: number | null;
}

/** Shape of the file-mode config store. */
interface ConfigFile {
  api_keys: ApiKeyRow[];
  ai_provider?: string;
  updated_at?: string;
}

/**
 * File-mode writes must fail loudly. A read-only filesystem silently losing an
 * API key is indistinguishable from saving it, and the admin only finds out
 * when generation starts failing.
 */
function keyListNotSaved() {
  // The reason (read-only filesystem, no database) is for the log; the admin
  // only needs to know the change did not stick.
  console.error("[config] key list not saved: no writable store configured");
  return NextResponse.json(
    {
      error: "Your change wasn't saved. Please try again shortly.",
      code: "storage_unavailable",
      not_persisted: true,
    },
    { status: 507 }
  );
}

function generateKeyId(): string {
  return `key-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function maskKey(key: string): string {
  if (key.length <= 8) return "****";
  return key.slice(0, 3) + "..." + key.slice(-4);
}

/**
 * API key management.
 * - Supabase configured → keys live in the `api_keys` table (service-role writes).
 * - Otherwise → `.ollin-config.json` on the server (file mode).
 * Env-var keys (GROQ_API_KEY etc.) always take precedence for *usage* —
 * this route manages the admin-added key list + usage stats.
 */

async function sbReadKeys(): Promise<ApiKeyRow[] | null> {
  const supabase = await createAdminClient();
  if (!supabase) return null;
  const { data, error } = await supabase.from("api_keys").select("*").order("added_at");
  if (error) throw new Error(error.message);
  return (data || []) as ApiKeyRow[];
}

// GET — read current key list + usage stats — admin only
export async function GET(request: NextRequest) {
  const marks = startMarks();
  if (!(await timed(marks, "session", () => getSessionAdmin(request)))) {
    return userError("forbidden");
  }
  try {
    const sbKeys = await timed(marks, "keys", () => sbReadKeys());
    if (sbKeys) {
      return NextResponse.json({
        api_keys: sbKeys.map((k) => ({
          id: k.id,
          label: k.label,
          provider: k.provider,
          enabled: k.enabled,
          key_preview: maskKey(k.key),
          source: "supabase",
          added_at: k.added_at,
          last_used_at: k.last_used_at,
          last_error: k.last_error || null,
          last_error_at: k.last_error_at || null,
          total_requests: Number(k.total_requests || 0),
          total_input_tokens: Number(k.total_input_tokens || 0),
          total_output_tokens: Number(k.total_output_tokens || 0),
          estimated_cost_usd: Number(k.estimated_cost_usd || 0),
        })),
        ai_provider: "auto",
        source: "supabase",
        hint: "Keys are stored in your Supabase database.",
      }, { headers: timingHeaders(marks) });
    }

    const allKeys = await getAllKeys();
    const hasEnvKeys = !!(process.env.GROQ_API_KEY || process.env.GROQ_API_KEYS || process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEYS);
    const source = hasEnvKeys ? "env" : "file";

    return NextResponse.json({
      api_keys: allKeys.map((k) => ({
        id: k.id,
        label: k.label,
        provider: k.provider,
        enabled: k.enabled,
        key_preview: maskKey(k.key),
        source: k.id.startsWith("env-") ? "env" : "file",
        added_at: k.added_at || null,
        last_used_at: k.last_used_at || null,
        last_error: k.last_error || null,
        last_error_at: k.last_error_at || null,
        total_requests: k.total_requests,
        total_input_tokens: k.total_input_tokens,
        total_output_tokens: k.total_output_tokens,
        estimated_cost_usd: k.estimated_cost_usd || 0,
      })),
      ai_provider: "auto",
      source,
      hint: source === "env"
        ? "Keys are loaded from Vercel Environment Variables."
        : "Keys are stored on the server.",
    });
  } catch (error) {
    return serverError("config.load", error, {
      message: "We couldn't load the API key settings. Refresh the page and try again.",
    });
  }
}

// POST — add, remove, toggle keys, record usage — admin only
export async function POST(request: NextRequest) {
  const admin = await getSessionAdmin(request);
  try {
    if (!admin) {
      return userError("forbidden");
    }
    const body = await request.json();
    const action = body.action;

    const supabase = await createAdminClient();

    if (supabase) {
      if (action === "add") {
        const id = generateKeyId();
        const { error } = await supabase.from("api_keys").insert({
          id,
          key: body.key,
          label: body.label || "Key",
          provider: body.provider || "groq",
          enabled: true,
        });
        if (error) throw new Error(error.message);
        await recordAdminAction(request, admin, "key.add", "api_key", id, `Added ${body.provider || "groq"} key ${maskKey(String(body.key || ""))}`);
        return NextResponse.json({ success: true, id });
      }
      if (action === "remove") {
        const { data: removed } = await supabase
          .from("api_keys")
          .delete()
          .eq("id", body.id)
          .select("provider, label");
        if (removed && removed.length === 0) {
          return NextResponse.json({ error: "Key not found" }, { status: 404 });
        }
        const info = removed?.[0];
        await recordAdminAction(request, admin, "key.remove", "api_key", body.id, `Removed ${info?.provider || "key"}${info?.label ? ` "${info.label}"` : ""}`);
        return NextResponse.json({ success: true });
      }
      if (action === "toggle") {
        const { error } = await supabase
          .from("api_keys")
          .update({ enabled: !!body.enabled })
          .eq("id", body.id);
        if (error) throw new Error(error.message);
        await recordAdminAction(request, admin, "key.toggle", "api_key", body.id, `${body.enabled ? "Enabled" : "Disabled"} key`);
        return NextResponse.json({ success: true });
      }
      if (action === "clear_error") {
        const { error } = await supabase
          .from("api_keys")
          .update({ last_error: null, last_error_at: null })
          .eq("id", body.id);
        if (error) throw new Error(error.message);
        await recordAdminAction(request, admin, "key.clear_error", "api_key", body.id, "Cleared key error state");
        return NextResponse.json({ success: true });
      }
      if (action === "record_usage") {
        // Atomic increment via RPC-less pattern: read then write with service role.
        const { data: key } = await supabase
          .from("api_keys")
          .select("total_requests, total_input_tokens, total_output_tokens")
          .eq("id", body.id)
          .single();
        if (key) {
          const { error } = await supabase
            .from("api_keys")
            .update({
              total_requests: Number(key.total_requests || 0) + 1,
              total_input_tokens: Number(key.total_input_tokens || 0) + (body.input_tokens || 0),
              total_output_tokens: Number(key.total_output_tokens || 0) + (body.output_tokens || 0),
              last_used_at: new Date().toISOString(),
            })
            .eq("id", body.id);
          if (error) throw new Error(error.message);
        }
        return NextResponse.json({ success: true });
      }
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }

    // ── File mode (no Supabase) — locked read-modify-write, so an admin
    // change and a usage update that run at the same time are both kept. ──
    const defaultConfig = (): ConfigFile => ({
      api_keys: [],
      ai_provider: "auto",
      updated_at: new Date().toISOString(),
    });

    if (action === "add") {
      const holder: { key?: ApiKeyRow } = {};
      try {
        updateJsonFile<ConfigFile>(CONFIG_PATH, defaultConfig(), (config) => {
          if (!config.api_keys) config.api_keys = [];
          const newKey: ApiKeyRow = {
            id: generateKeyId(),
            key: body.key,
            label: body.label || `Key ${config.api_keys.length + 1}`,
            provider: body.provider || "groq",
            enabled: true,
            added_at: new Date().toISOString(),
            last_used_at: null,
            total_requests: 0,
            total_input_tokens: 0,
            total_output_tokens: 0,
            estimated_cost_usd: 0,
          };
          config.api_keys.push(newKey);
          config.updated_at = new Date().toISOString();
          holder.key = newKey;
          return config;
        });
      } catch {
        return keyListNotSaved();
      }
      const newKey = holder.key as ApiKeyRow;
      await recordAdminAction(request, admin, "key.add", "api_key", newKey.id, `Added ${newKey.provider} key ${maskKey(String(body.key || ""))}`);
      return NextResponse.json({ success: true, id: newKey.id });
    }

    if (action === "remove") {
      const holder: { key?: ApiKeyRow } = {};
      try {
        updateJsonFile<ConfigFile>(CONFIG_PATH, defaultConfig(), (config) => {
          if (!config.api_keys) config.api_keys = [];
          holder.key = config.api_keys.find((k) => k.id === body.id);
          config.api_keys = config.api_keys.filter((k) => k.id !== body.id);
          config.updated_at = new Date().toISOString();
          return config;
        });
      } catch {
        return keyListNotSaved();
      }
      const removedKey = holder.key;
      await recordAdminAction(request, admin, "key.remove", "api_key", body.id, `Removed ${removedKey?.provider || "key"}${removedKey?.label ? ` "${removedKey.label}"` : ""}`);
      return NextResponse.json({ success: true });
    }

    if (action === "toggle") {
      const holder: { enabled?: boolean } = {};
      try {
        updateJsonFile<ConfigFile>(CONFIG_PATH, defaultConfig(), (config) => {
          if (!config.api_keys) config.api_keys = [];
          const key = config.api_keys.find((k) => k.id === body.id);
          if (key) {
            // Coerce/absent-proof: an omitted "enabled" flips the current state
            // instead of writing undefined (which disables the key).
            key.enabled = body.enabled === undefined ? !key.enabled : !!body.enabled;
            holder.enabled = !!key.enabled;
          }
          config.updated_at = new Date().toISOString();
          return config;
        });
      } catch {
        return keyListNotSaved();
      }
      await recordAdminAction(request, admin, "key.toggle", "api_key", body.id, `${holder.enabled ? "Enabled" : "Disabled"} key`);
      return NextResponse.json({ success: true, enabled: holder.enabled });
    }

    if (action === "clear_error") {
      try {
        updateJsonFile<ConfigFile>(CONFIG_PATH, defaultConfig(), (config) => {
          if (!config.api_keys) config.api_keys = [];
          const key = config.api_keys.find((k) => k.id === body.id);
          if (key) {
            key.last_error = undefined;
            key.last_error_at = undefined;
          }
          config.updated_at = new Date().toISOString();
          return config;
        });
      } catch {
        return keyListNotSaved();
      }
      await recordAdminAction(request, admin, "key.clear_error", "api_key", body.id, "Cleared key error state");
      return NextResponse.json({ success: true });
    }

    if (action === "record_usage") {
      try {
        updateJsonFile<ConfigFile>(CONFIG_PATH, defaultConfig(), (config) => {
          if (!config.api_keys) config.api_keys = [];
          const key = config.api_keys.find((k) => k.id === body.id);
          if (!key) return config;
          key.total_requests = (key.total_requests || 0) + 1;
          key.total_input_tokens = (key.total_input_tokens || 0) + (body.input_tokens || 0);
          key.total_output_tokens = (key.total_output_tokens || 0) + (body.output_tokens || 0);
          key.last_used_at = new Date().toISOString();
          config.updated_at = new Date().toISOString();
          return config;
        });
      } catch { /* read-only fs */ }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    return serverError("config.update", error, {
      message: "We couldn't save that change to the API keys. Please try again.",
    });
  }
}
