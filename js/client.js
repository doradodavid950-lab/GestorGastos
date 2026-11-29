// Cliente de Supabase (se usa como "db" en todas las páginas).
// PKCE es el flujo más seguro para el inicio de sesión con Google.
// "Mantener sesión iniciada": si NO está marcado, la sesión vive solo
// mientras la pestaña esté abierta (sessionStorage).
const _almacen = {
  getItem: k => sessionStorage.getItem(k) ?? localStorage.getItem(k),
  setItem: (k, v) => {
    const persistir = localStorage.getItem("bolsillo_recordar") !== "0";
    (persistir ? localStorage : sessionStorage).setItem(k, v);
    (persistir ? sessionStorage : localStorage).removeItem(k);
  },
  removeItem: k => { sessionStorage.removeItem(k); localStorage.removeItem(k); }
};
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: _almacen }
});
