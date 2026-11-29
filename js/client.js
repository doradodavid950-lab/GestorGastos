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

// Cierra la sesión de este dispositivo y manda al login.
// 1) Intenta avisar al servidor (máximo 4 s, para no quedar colgado con mala señal).
// 2) Pase lo que pase, borra la sesión guardada en este dispositivo. Si solo dependiera de signOut(),
//    un fallo de red dejaría la sesión guardada y el login te devolvería al panel.
async function cerrarSesion() {
  try { await Promise.race([db.auth.signOut(), new Promise(r => setTimeout(r, 4000))]); } catch (_) {}
  [localStorage, sessionStorage].forEach(st => {
    try { Object.keys(st).filter(k => k.startsWith("sb-")).forEach(k => st.removeItem(k)); } catch (_) {}
  });
  location.replace("login.html");
}

// App instalable (PWA): registra el service worker para que el navegador ofrezca "Instalar app".
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("service-worker.js").catch(() => {}));
}
