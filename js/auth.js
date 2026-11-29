// Lógica de autenticación de Bolsillo (login, registro, restablecer, completar, panel).
(() => {
  "use strict";

  const VERSION_TERMINOS = "2026-11";
  const $ = id => document.getElementById(id);
  const pagina = document.body.dataset.page;
  const base = location.origin + location.pathname.replace(/[^/]*$/, "");

  // ---------- Utilidades ----------
  function msg(texto, tipo = "error") {
    const m = $("msg"); if (!m) return;
    m.className = "msg " + tipo;
    m.textContent = texto;
  }
  function limpiar() { const m = $("msg"); if (m) { m.className = "msg"; m.textContent = ""; } }

  function ocupado(btn, on) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.disabled = on;
    btn.textContent = on ? "Un momento…" : btn.dataset.label;
  }

  function traducir(e) {
    const t = ((e && e.message) || "").toLowerCase();
    if (t.includes("invalid login")) return "Correo o contraseña incorrectos.";
    if (t.includes("email not confirmed")) return "Confirma tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.";
    if (t.includes("rate limit") || t.includes("too many") || t.includes("security purposes")) return "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
    if (t.includes("same password")) return "La nueva contraseña debe ser distinta a la anterior.";
    if (t.includes("password should") || t.includes("weak")) return "La contraseña es muy débil.";
    if (t.includes("failed to fetch") || t.includes("network")) return "No hay conexión. Revisa tu internet.";
    return "Algo salió mal. Inténtalo de nuevo.";
  }

  const correoValido = c => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c);
  const reglas = p => ({ len: p.length >= 8, may: /[A-Z]/.test(p), num: /\d/.test(p) });

  function pintarFuerza(p) {
    const r = reglas(p);
    const n = [r.len, r.may, r.num, p.length >= 12].filter(Boolean).length;
    document.querySelectorAll("#barra i").forEach((i, k) => i.classList.toggle("on", k < n));
    $("req-len")?.classList.toggle("ok", r.len);
    $("req-may")?.classList.toggle("ok", r.may);
    $("req-num")?.classList.toggle("ok", r.num);
  }

  function errorPassword(p, p2) {
    const r = reglas(p);
    if (!r.len || !r.may || !r.num) return "La contraseña debe tener mínimo 8 caracteres, una mayúscula y un número.";
    if (p !== p2) return "Las contraseñas no coinciden.";
    return null;
  }

  // Ojo para mostrar/ocultar contraseña
  document.querySelectorAll(".eye").forEach(b => b.addEventListener("click", () => {
    const i = $(b.dataset.for); if (!i) return;
    const ver = i.type === "password";
    i.type = ver ? "text" : "password";
    b.setAttribute("aria-pressed", String(ver));
    b.setAttribute("aria-label", ver ? "Ocultar contraseña" : "Mostrar contraseña");
  }));

  // ---------- Sesión y destino ----------
  async function sesion() {
    const { data } = await db.auth.getSession();
    return data.session;
  }

  async function destino() {
    const s = await sesion();
    if (!s) return "login.html";
    const { data } = await db.from("perfiles")
      .select("mayor_de_edad, acepto_terminos_en")
      .eq("id", s.user.id).maybeSingle();
    return data && data.mayor_de_edad && data.acepto_terminos_en ? "dashboard.html" : "completar.html";
  }

  async function ir() { location.replace(await destino()); }

  async function conGoogle() {
    limpiar();
    localStorage.setItem("bolsillo_recordar", "1");
    const { error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: base + "completar.html" }
    });
    if (error) msg(traducir(error));
  }

  // ---------- Páginas ----------
  function errorUrl() {
    const q = new URLSearchParams(location.search + "&" + location.hash.slice(1));
    const d = q.get("error_description");
    if (d) msg("Google/Supabase respondió: " + d);
  }

  function initLogin() {
    errorUrl();
    sesion().then(s => { if (s) ir(); });
    $("btn-google").addEventListener("click", conGoogle);
    $("form-login").addEventListener("submit", async e => {
      e.preventDefault(); limpiar();
      const correo = $("correo").value.trim(), pass = $("pass").value;
      if (!correoValido(correo) || !pass) return msg("Escribe tu correo y tu contraseña.");
      const btn = $("btn-enviar");
      localStorage.setItem("bolsillo_recordar", $("recordar").checked ? "1" : "0");
      ocupado(btn, true);
      const { error } = await db.auth.signInWithPassword({ email: correo, password: pass });
      if (error) { ocupado(btn, false); return msg(traducir(error)); }
      await ir();
    });
  }

  function initRegistro() {
    errorUrl();
    sesion().then(s => { if (s) ir(); });
    $("btn-google").addEventListener("click", conGoogle);
    $("pass").addEventListener("input", e => pintarFuerza(e.target.value));
    $("form-registro").addEventListener("submit", async e => {
      e.preventDefault(); limpiar();
      const nombre = $("nombre").value.trim().replace(/\s+/g, " ");
      const correo = $("correo").value.trim();
      const pass = $("pass").value, pass2 = $("pass2").value;
      if (nombre.length < 2) return msg("Escribe tu nombre completo.");
      if (!correoValido(correo)) return msg("Escribe un correo válido.");
      const ep = errorPassword(pass, pass2);
      if (ep) return msg(ep);
      if (!$("mayor").checked) return msg("Debes confirmar que eres mayor de 18 años.");
      if (!$("terminos").checked) return msg("Debes aceptar los términos y la política de datos.");
      const btn = $("btn-enviar");
      localStorage.setItem("bolsillo_recordar", "1");
      ocupado(btn, true);
      const { data, error } = await db.auth.signUp({
        email: correo,
        password: pass,
        options: {
          emailRedirectTo: base + "login.html",
          data: {
            nombre,
            mayor_de_edad: true,
            acepto_terminos: true,
            version_terminos: VERSION_TERMINOS,
            acepto_novedades: $("novedades").checked
          }
        }
      });
      if (error) { ocupado(btn, false); return msg(traducir(error)); }
      if (data.session) return ir(); // confirmación de correo desactivada
      ocupado(btn, false);
      $("form-registro").reset(); pintarFuerza("");
      msg("Listo. Si el correo es nuevo, te enviamos un enlace para confirmarlo. Si ya tienes cuenta, inicia sesión.", "ok");
    });
  }

  function initRestablecer() {
    const url = location.href;
    const venceEnlace = /error_code=|error_description=|[?&#]error=/.test(url);
    const traeEnlace = /[?&]code=|type=recovery/.test(url);

    function mostrarNueva() {
      $("form-correo").hidden = true;
      $("form-nueva").hidden = false;
      limpiar();
    }

    db.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") mostrarNueva(); });

    if (venceEnlace) {
      msg("El enlace no es válido o ya venció. Solicita uno nuevo.");
    } else if (traeEnlace) {
      msg("Validando enlace…", "ok");
      setTimeout(() => {
        if ($("form-nueva").hidden) msg("El enlace no es válido o ya venció. Solicita uno nuevo.");
      }, 6000);
    }

    $("form-correo").addEventListener("submit", async e => {
      e.preventDefault(); limpiar();
      const correo = $("correo").value.trim();
      if (!correoValido(correo)) return msg("Escribe un correo válido.");
      const btn = $("btn-correo"); ocupado(btn, true);
      const { error } = await db.auth.resetPasswordForEmail(correo, { redirectTo: base + "restablecer.html" });
      ocupado(btn, false);
      if (error && /rate|too many|security purposes/i.test(error.message || "")) return msg(traducir(error));
      msg("Si el correo está registrado, te enviamos un enlace para restablecer la contraseña.", "ok");
    });

    $("pass").addEventListener("input", e => pintarFuerza(e.target.value));
    $("form-nueva").addEventListener("submit", async e => {
      e.preventDefault(); limpiar();
      const ep = errorPassword($("pass").value, $("pass2").value);
      if (ep) return msg(ep);
      const btn = $("btn-nueva"); ocupado(btn, true);
      const { error } = await db.auth.updateUser({ password: $("pass").value });
      if (error) { ocupado(btn, false); return msg(traducir(error)); }
      msg("Contraseña actualizada. Entrando…", "ok");
      setTimeout(ir, 1200);
    });
  }

  async function initCompletar() {
    const s = await sesion();
    if (!s) return location.replace("login.html");
    if ((await destino()) === "dashboard.html") return location.replace("dashboard.html");

    // Solo las cuentas nuevas (registro con Google) llegan hasta aquí: recién ahora se muestra el formulario.
    $("cargando").style.display = "none";
    $("form-completar").style.display = "";

    $("btn-salir").addEventListener("click", async () => {
      await db.auth.signOut();
      location.replace("login.html");
    });
    $("form-completar").addEventListener("submit", async e => {
      e.preventDefault(); limpiar();
      if (!$("mayor").checked) return msg("Debes confirmar que eres mayor de 18 años.");
      if (!$("terminos").checked) return msg("Debes aceptar los términos y la política de datos.");
      const btn = $("btn-enviar"); ocupado(btn, true);
      const { data, error } = await db.from("perfiles").update({
        mayor_de_edad: true,
        acepto_terminos_en: new Date().toISOString(),
        version_terminos: VERSION_TERMINOS,
        acepto_novedades: $("novedades").checked
      }).eq("id", s.user.id).select("id");
      if (error || !data || !data.length) { ocupado(btn, false); return msg("No pudimos guardar tu autorización. Inténtalo de nuevo."); }
      location.replace("dashboard.html");
    });
  }

  async function initDashboard() {
    const s = await sesion();
    if (!s) return location.replace("login.html");
    const dest = await destino();
    if (dest !== "dashboard.html") return location.replace(dest);

    $("btn-salir").addEventListener("click", async () => {
      await db.auth.signOut();
      location.replace("login.html");
    });

    const { data: perfil } = await db.from("perfiles").select("nombre").eq("id", s.user.id).maybeSingle();
    const primero = ((perfil && perfil.nombre) || "").split(" ")[0];
    $("saludo").textContent = primero ? "Hola, " + primero : "Hola";

    const { data: cats, error } = await db.from("categorias").select("nombre, color, tipo").order("tipo").order("nombre");
    if (error) return msg("No pudimos cargar tus categorías.");
    const cont = $("chips");
    (cats || []).forEach(c => {
      const chip = document.createElement("span"); chip.className = "chip";
      const punto = document.createElement("i");
      punto.style.background = /^#[0-9A-Fa-f]{6}$/.test(c.color) ? c.color : "#7B61FF";
      chip.append(punto, document.createTextNode(c.nombre));
      cont.append(chip);
    });
  }

  const inits = { login: initLogin, registro: initRegistro, restablecer: initRestablecer, completar: initCompletar, dashboard: initDashboard };
  if (inits[pagina]) inits[pagina]();
})();
