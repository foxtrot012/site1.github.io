/* La clé publishable est destinée au navigateur. Aucune clé secrète n'est utilisée ici. */
(function () {
  const projectUrl = "https://pfstenogcpwiyvwfgxxw.supabase.co";
  const publishableKey = "sb_publishable_8lad8ErGS96biJRTWIL_KA_hB1YWG21";

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    window.shopSupabase = null;
    return;
  }

  window.shopSupabase = window.supabase.createClient(projectUrl, publishableKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true
    }
  });
})();
