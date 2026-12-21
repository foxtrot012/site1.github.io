import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function readDefaultKey(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return typeof value.default === "string" ? value.default : null;
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const authHeader = request.headers.get("Authorization") || "";
  const accessToken = authHeader.replace(/^Bearer\s+/i, "");
  if (!accessToken) return jsonResponse({ error: "Authentication required" }, 401);

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey =
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ||
    readDefaultKey(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")) ||
    Deno.env.get("SUPABASE_ANON_KEY");
  const secretKey =
    Deno.env.get("SUPABASE_SECRET_KEY") ||
    readDefaultKey(Deno.env.get("SUPABASE_SECRET_KEYS")) ||
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!projectUrl || !publishableKey || !secretKey) {
    console.error("Missing Supabase function environment configuration.");
    return jsonResponse({ error: "Server configuration is incomplete" }, 500);
  }

  const callerClient = createClient(projectUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: "Bearer " + accessToken } }
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(accessToken);
  if (callerError || !callerData.user) {
    return jsonResponse({ error: "Authentication required" }, 401);
  }

  const { data: isAdmin, error: roleError } = await callerClient.rpc("is_site_admin");
  if (roleError || isAdmin !== true) {
    return jsonResponse({ error: "Administrator access required" }, 403);
  }

  const adminClient = createClient(projectUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  });

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid request body" }, 400);
  }

  const action = payload.action;
  if (action === "list") {
    try {
      const users: Array<{
        id: string;
        email?: string;
        user_metadata?: { full_name?: string };
        banned_until?: string | null;
        created_at?: string;
        last_sign_in_at?: string | null;
      }> = [];
      for (let page = 1; page <= 50; page += 1) {
        const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        const pageUsers = data.users || [];
        users.push(...pageUsers);
        if (pageUsers.length < 1000) break;
      }

      const userIds = users.map((user) => user.id);
      if (!userIds.length) return jsonResponse({ users: [] });

      const [profileResult, adminResult] = await Promise.all([
        adminClient
          .from("profiles")
          .select("id, full_name, phone, delivery_address, city, created_at, is_active")
          .in("id", userIds),
        adminClient.from("site_admins").select("user_id").in("user_id", userIds)
      ]);
      if (profileResult.error || adminResult.error) {
        throw profileResult.error || adminResult.error;
      }

      const profileById = new Map(
        (profileResult.data || []).map((profile) => [profile.id, profile])
      );
      const adminIds = new Set((adminResult.data || []).map((row) => row.user_id));

      const responseUsers = users.map((user) => {
        const profile = profileById.get(user.id);
        const banTime = user.banned_until ? new Date(user.banned_until).getTime() : 0;
        const isBanned = Number.isFinite(banTime) && banTime > Date.now();
        return {
          id: user.id,
          email: user.email || "",
          full_name: profile?.full_name || user.user_metadata?.full_name || "",
          phone: profile?.phone || "",
          delivery_address: profile?.delivery_address || "",
          city: profile?.city || "",
          created_at: user.created_at || profile?.created_at || null,
          last_sign_in_at: user.last_sign_in_at || null,
          is_active: profile?.is_active !== false && !isBanned,
          is_admin: adminIds.has(user.id)
        };
      });

      return jsonResponse({ users: responseUsers });
    } catch (error) {
      console.error("Unable to list users.", error);
      return jsonResponse({ error: "Unable to list users" }, 500);
    }
  }

  if (!["activate", "deactivate", "delete"].includes(String(action))) {
    return jsonResponse({ error: "Unsupported action" }, 400);
  }

  const userId = typeof payload.user_id === "string" ? payload.user_id : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    return jsonResponse({ error: "Invalid user id" }, 400);
  }
  if (userId === callerData.user.id) {
    return jsonResponse({ error: "You cannot modify your own administrator account" }, 403);
  }

  const { data: targetAdmin, error: targetAdminError } = await adminClient
    .from("site_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (targetAdminError) {
    return jsonResponse({ error: "Unable to verify target account" }, 500);
  }
  if (targetAdmin) {
    return jsonResponse({ error: "Administrator accounts are protected" }, 403);
  }

  if (action === "delete") {
    const { error } = await adminClient.auth.admin.deleteUser(userId, false);
    if (error) {
      console.error("Unable to delete customer account.", error);
      return jsonResponse({ error: "Unable to delete account" }, 400);
    }
    return jsonResponse({ success: true, action: "delete" });
  }

  if (action === "deactivate") {
    const { error: profileError } = await adminClient
      .from("profiles")
      .upsert({ id: userId, is_active: false }, { onConflict: "id" });
    if (profileError) {
      console.error("Unable to disable customer profile.", profileError);
      return jsonResponse({ error: "Unable to disable account" }, 500);
    }

    const { error: banError } = await adminClient.auth.admin.updateUserById(userId, {
      ban_duration: "876000h"
    });
    if (banError) {
      console.error("Unable to ban customer sign-in.", banError);
      return jsonResponse({ error: "Site access was disabled, but sign-in could not be blocked" }, 500);
    }
    return jsonResponse({ success: true, action: "deactivate" });
  }

  const { error: unbanError } = await adminClient.auth.admin.updateUserById(userId, {
    ban_duration: "none"
  });
  if (unbanError) {
    console.error("Unable to reactivate customer sign-in.", unbanError);
    return jsonResponse({ error: "Unable to activate account" }, 500);
  }
  const { error: profileError } = await adminClient
    .from("profiles")
    .upsert({ id: userId, is_active: true }, { onConflict: "id" });
  if (profileError) {
    console.error("Unable to enable customer profile.", profileError);
    return jsonResponse({ error: "Sign-in was enabled, but site access could not be restored" }, 500);
  }
  return jsonResponse({ success: true, action: "activate" });
});
