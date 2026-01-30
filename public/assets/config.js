// Runtime config for native app / static hosting.
// - For web (Express) mode, you can leave these empty and rely on /api/*.
// - For App (Capacitor/WebView) mode, set API_BASE_URL to your deployed server origin (e.g. https://app.example.com).
// - For direct-to-Supabase mode, fill SUPABASE_* in at build time (advanced).
//
// IMPORTANT: Use SUPABASE_ANON_KEY (public). Never ship service_role.
window.__WLM_CONFIG__ = window.__WLM_CONFIG__ || {
  API_BASE_URL: '',
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
};
