/* ============ LÓGICA DEL PANEL (js/app.js) ============
 Flujo: iniciar() -> cargar() -> render() -> funciones que pintan cada zona.
 Dónde cambiar cosas:
  - Estado global ............ const S (mes, datos cargados, filtro)
  - Puntos del gráfico ....... puntos()   (ALTO = puntos por columna)
  - Panel lateral ............ lateral()
  - Alertas "Te toca a ti" ... revisar()
  - Formularios .............. abrir() / modal()
 Todos los textos se insertan con textContent (nunca innerHTML): es a propósito, evita inyección de código. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hoy = new Date(), mesHoy = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  // Estado global: S.mes = mes que se está viendo; S.tx/cats/metas/presu = datos traídos de Supabase
  const S = { uid: null, mes: mesHoy, cats: [], tx: [], metas: [], filtro: "todas", tipo: "gasto", presu: [], edit: null };
  let fmt = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
  let req = 0;

  // Aviso temporal abajo de la pantalla. err=1 lo pone en rojo.
  function toast(t, err) {
    const e = el("div", "toast" + (err ? " e" : ""), t); $("toasts").append(e);
    setTimeout(() => { e.style.opacity = 0; e.style.transition = "opacity .3s"; setTimeout(() => e.remove(), 300); }, 3200);
  }
  // Anima un número desde su valor anterior hasta el nuevo (e = elemento, v = valor).
  function contar(e, v) {
    e.classList.remove("skel");
    const a = e._v || 0; e._v = v;
    if (reduce || a === v) { e.textContent = fmt.format(v); return; }
    const t0 = performance.now();
    (function paso(t) {
      const k = Math.min((t - t0) / 700, 1), q = 1 - Math.pow(1 - k, 3);
      e.textContent = fmt.format(Math.round(a + (v - a) * q));
      if (k < 1) requestAnimationFrame(paso);
    })(t0);
  }
  // Muestra "▲ 8% vs mes pasado". malo=1 invierte el color (si los gastos suben es malo).
  function pill(id, cur, prev, malo) {
    const p = $(id);
    if (!prev) { p.hidden = true; return; }
    const d = (cur - prev) / Math.abs(prev) * 100;
    p.hidden = false; p.className = "pill" + ((d > 0) === !!malo && d !== 0 ? " bad" : "");
    p.textContent = `${d >= 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(1).replace(".", ",")}% vs mes pasado`;
  }

  // ---------- Datos ----------
  // Trae de Supabase: presupuestos, transacciones (6 meses), categorías y metas. Luego pinta todo con render().
  let _hist = null;   // historial completo (lo usan las estadísticas del perfil); se borra cuando cambian los datos
  async function cargar() {
    _hist = null;
    const r = ++req, m = S.mes;
    const a = new Date(m.getFullYear(), m.getMonth() - 5, 1), b = new Date(m.getFullYear(), m.getMonth() + 1, 1);
    const [pr, t, c, g] = await Promise.all([
      db.from("presupuestos").select("id,categoria_id,limite").eq("mes", iso(S.mes)),
      db.from("transacciones").select("id,categoria_id,tipo,monto,fecha,nota,metodo_pago")
        .gte("fecha", iso(a)).lt("fecha", iso(b)).order("fecha", { ascending: false }).order("id", { ascending: false }).limit(1000),
      db.from("categorias").select("id,nombre,tipo,color").order("nombre"),
      db.from("metas").select("id,nombre,monto_objetivo,monto_ahorrado,fecha_limite").order("creado_en")
    ]);
    if (r !== req) return;
    if (t.error || c.error || g.error || pr.error) return toast("No pudimos cargar tus datos. Revisa tu conexión.", 1);
    S.tx = t.data.map(x => ({ ...x, monto: +x.monto }));
    S.presu = pr.data.map(x => ({ ...x, limite: +x.limite })); S.cats = c.data; S.metas = g.data.map(x => ({ ...x, monto_objetivo: +x.monto_objetivo, monto_ahorrado: +x.monto_ahorrado }));
    render();
  }
  const catDe = id => S.cats.find(c => c.id === id);
  const delMes = k => S.tx.filter(x => x.fecha.startsWith(k));
  const suma = (l, tipo) => l.filter(x => x.tipo === tipo).reduce((s, x) => s + x.monto, 0);
  const mesTxt = d => { const s = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric" }).format(d); return s[0].toUpperCase() + s.slice(1); };
  const fechaTxt = f => new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(f + "T00:00:00Z")).replace(".", "");

  // ---------- Render ----------
  // Calcula totales del mes y llama a cada función que pinta una parte de la pantalla.
  function render() {
    const k = key(S.mes), mes = delMes(k), pm = new Date(S.mes.getFullYear(), S.mes.getMonth() - 1, 1), prev = delMes(key(pm));
    const ing = suma(mes, "ingreso"), gas = suma(mes, "gasto"), pi = suma(prev, "ingreso"), pg = suma(prev, "gasto");
    $("mtxt").textContent = mesTxt(S.mes); $("next").disabled = S.mes >= mesHoy;
    const esAct = key(S.mes) === key(hoy), ult = new Date(S.mes.getFullYear(), S.mes.getMonth() + 1, 0).getDate(), rest = ult - hoy.getDate() + 1, saldo = ing - gas;
    $("sub").textContent = esAct ? `Hoy es ${hoy.getDate()} y el mes cierra el ${ult}.` : `Mirando ${mesTxt(S.mes).toLowerCase()}.`;
    $("h-dia").textContent = saldo < 0 ? "Este mes salió más plata de la que entró." : !esAct ? "Así cerró ese mes." : saldo === 0 ? "No queda nada libre este mes." : `Repartido, son ${fmt.format(Math.floor(saldo / rest))} por día hasta el ${ult}.`;
    contar($("s-saldo"), ing - gas); contar($("s-ing"), ing); contar($("s-gas"), gas);
    const aho = S.metas.reduce((s, m) => s + m.monto_ahorrado, 0); contar($("s-aho"), aho);
    $("d-aho").textContent = S.metas.length ? `${S.metas.length} ${S.metas.length === 1 ? "meta" : "metas"}` : "Sin metas aún";
    pill("d-saldo", ing - gas, pi - pg, 0); pill("d-ing", ing, pi, 0); pill("d-gas", gas, pg, 1);
    puntos(mes); lateral(mes); sobresMini(mes); revisar(mes); lista($("recent"), mes.slice(0, 6), true); lista($("lista"), mes.filter(x => S.filtro === "todas" || x.tipo === S.filtro), false); metas(); presupuestos(mes); metasVista();
  }
  // ---- PUNTOS: gasto de cada día del mes (cada punto vale "unidad" pesos) ----
  function puntos(mes) {
    const box = $("dots"); box.replaceChildren();
    const ult = new Date(S.mes.getFullYear(), S.mes.getMonth() + 1, 0).getDate();   // días del mes
    const dias = Array(ult).fill(0);                                                // gasto de cada día
    mes.filter(x => x.tipo === "gasto").forEach(x => { dias[+x.fecha.slice(8, 10) - 1] += x.monto; });
    const ALTO = 14;                                                                // CAMBIA AQUÍ: máximo de puntos por columna
    const max = Math.max(...dias), unidad = max ? Math.max(1000, Math.ceil(max / ALTO / 1000) * 1000) : 1000;
    const hoyDia = key(S.mes) === key(hoy) ? hoy.getDate() : 0;                     // 0 si miras un mes pasado
    dias.forEach((v, i) => {
      const col = el("div", "dcol" + (i + 1 === hoyDia ? " now" : "") + (hoyDia && i + 1 > hoyDia ? " fut" : ""));
      col.style.setProperty("--i", i); col.dataset.d = i + 1; col.title = `Día ${i + 1}: ${fmt.format(v)}`;
      col.append(el("b", "", i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : ""));   // número de día (abajo)
      const n = Math.ceil(v / unidad);
      for (let k = 0; k < n; k++) col.append(el("i"));                              // un punto por cada "unidad"
      if (!n) col.append(el("i", "z"));                                             // punto tenue = día sin gasto
      box.append(col);
    });
    $("unidad").textContent = `Cada punto = ${fmt.format(unidad)}`;
    // Frase de análisis: la categoría que más pesa
    const por = {}; mes.filter(x => x.tipo === "gasto").forEach(x => { const n = (catDe(x.categoria_id) || { nombre: "Sin categoría" }).nombre; por[n] = (por[n] || 0) + x.monto; });
    const top = Object.entries(por).sort((a, b) => b[1] - a[1])[0], tot = Object.values(por).reduce((s, v) => s + v, 0);
    $("insight").textContent = top ? `${top[0]} es lo que más pesa: ${Math.round(top[1] / tot * 100)}% de lo gastado en el mes.` : "Aún no anotas gastos este mes. Anota el primero y aquí verás tu ritmo.";
  }

  // ---- PANEL LATERAL: categorías ordenadas por gasto + contadores del menú ----
  const corto = n => new Intl.NumberFormat("es-CO", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  function lateral(mes) {
    const ul = $("cats"); ul.replaceChildren();
    S.cats.filter(c => c.tipo === "gasto").map(c => ({ c, v: suma(mes.filter(x => x.categoria_id === c.id), "gasto") }))
      .sort((a, b) => b.v - a.v).forEach(({ c, v }) => {
        const li = el("li"), d = el("i", "dot"); if (/^#[0-9A-Fa-f]{6}$/.test(c.color)) d.style.background = c.color;
        li.append(d, el("span", "", c.nombre), el("em", "", v ? "$" + corto(v) : "–")); ul.append(li);
      });
    $("n-mov").textContent = mes.length; $("n-pre").textContent = S.presu.length; $("n-met").textContent = S.metas.length;
  }

  // ---- Estado de un sobre según lo gastado: [texto, clase] ----
  const estado = r => r >= 1 ? ["Te pasaste", "o"] : r >= .8 ? ["Cerca del límite", "w"] : ["Va bien", "k"];
  const gastoDe = (mes, id) => mes.filter(x => x.tipo === "gasto" && x.categoria_id === id).reduce((s, x) => s + x.monto, 0);

  // ---- SOBRES (resumen): barritas tipo código de barras + estado ----
  function sobresMini(mes) {
    const ul = $("sobres"); ul.replaceChildren();
    if (!S.presu.length) { ul.append(el("li", "empty", "Aún no defines sobres. Ponle un límite mensual a una categoría y la seguimos aquí.")); return; }
    S.presu.slice(0, 5).forEach(p => {
      const c = catDe(p.categoria_id) || { nombre: "Categoría" }, r = gastoDe(mes, p.categoria_id) / p.limite, [txt, cl] = estado(r);
      const li = el("li", "sob"), ticks = el("div", "ticks" + (r >= 1 ? " red" : "")), on = Math.min(28, Math.round(r * 28));
      for (let k = 0; k < 28; k++) ticks.append(el("i", k < on ? "on" : ""));         // 28 barritas; las "on" son lo gastado
      const chip = el("span", "chip " + cl); chip.append(el("i"), txt);
      li.append(el("b", "", c.nombre), ticks, chip); ul.append(li);
    });
  }

  // ---- TE TOCA A TI: cosas que conviene revisar (sobres, metas, ingresos) ----
  function revisar(mes) {
    const ul = $("revisar"); ul.replaceChildren(); const lista = [];
    S.presu.forEach(p => { const r = gastoDe(mes, p.categoria_id) / p.limite, c = catDe(p.categoria_id) || { nombre: "una categoría" };
      if (r >= 1) lista.push([`Te pasaste en ${c.nombre}`, `Gastaste ${fmt.format(gastoDe(mes, p.categoria_id))} de ${fmt.format(p.limite)}.`, "Ajustar sobre", "presupuestos"]);
      else if (r >= .8) lista.push([`${c.nombre} va por el ${Math.round(r * 100)}%`, "Te queda poco de este sobre.", "Ver sobres", "presupuestos"]); });
    S.metas.filter(m => m.fecha_limite && m.monto_ahorrado < m.monto_objetivo && (new Date(m.fecha_limite) - hoy) / 864e5 <= 30 && new Date(m.fecha_limite) >= hoy)
      .forEach(m => lista.push([`${m.nombre} vence pronto`, `Faltan ${fmt.format(m.monto_objetivo - m.monto_ahorrado)} para llegar.`, "Aportar", "metas"]));
    if (key(S.mes) === key(hoy) && !suma(mes, "ingreso")) lista.push(["Aún no anotas ingresos", "Sin ingresos el saldo del mes no es real.", "Anotar ingreso", null]);
    $("n-rev").textContent = lista.length;
    if (!lista.length) { ul.append(el("li", "empty", "Todo en orden. No hay nada pendiente.")); return; }
    lista.slice(0, 4).forEach(([t, d, b, v]) => {
      const li = el("li", "need"), x = el("div"), btn = el("button", "pillbtn", b);
      x.append(el("b", "", t), el("small", "", d));
      if (v) btn.dataset.v = v; else btn.onclick = () => { abrir(); setTipo("ingreso"); };   // "data-v" cambia de vista solo
      li.append(x, btn); ul.append(li);
    });
  }

  // Pinta una lista de transacciones. corta=true es la del resumen (sin botones de editar/eliminar).
  function lista(ul, l, corta) {
    ul.replaceChildren();
    if (!l.length) { const li = el("li", "empty", corta ? "Sin movimientos este mes." : "No hay movimientos para mostrar."); ul.append(li); return; }
    l.forEach((x, i) => {
      const c = catDe(x.categoria_id), nom = c ? c.nombre : "Sin categoría", li = el("li", "tx"); li.style.setProperty("--i", Math.min(i, 12));
      const av = el("div", "av", (x.nota || nom)[0].toUpperCase()); if (c && /^#[0-9A-Fa-f]{6}$/.test(c.color)) av.style.setProperty("--c", c.color);
      const tt = el("div", "tt"); tt.append(el("b", "", x.nota || nom), el("small", "", `${nom} · ${x.metodo_pago} · ${fechaTxt(x.fecha)}`));
      li.append(av, tt, el("span", "am" + (x.tipo === "ingreso" ? " in" : ""), (x.tipo === "ingreso" ? "+" : "−") + fmt.format(x.monto)));
      if (!corta) {
        const ed = el("button", "del ed", "✎"); ed.setAttribute("aria-label", "Editar"); ed.onclick = () => abrir(x); const b = el("button", "del", "✕"); b.setAttribute("aria-label", "Eliminar"); let t;
        b.onclick = async () => {
          if (!b.classList.contains("ask")) { b.classList.add("ask"); b.textContent = "¿Eliminar?"; t = setTimeout(() => { b.classList.remove("ask"); b.textContent = "✕"; }, 3000); return; }
          clearTimeout(t); b.disabled = true;
          const { error } = await db.from("transacciones").delete().eq("id", x.id);
          if (error) { b.disabled = false; return toast("No se pudo eliminar.", 1); }
          li.style.transition = "opacity .25s, transform .25s"; li.style.opacity = 0; li.style.transform = "translateX(16px)";
          toast("Transacción eliminada"); setTimeout(cargar, 250);
        };
        li.append(ed, b);
      }
      ul.append(li);
    });
  }
  // Metas resumidas del resumen (máximo 4).
  function metas() {
    const box = $("metas"); box.replaceChildren();
    if (!S.metas.length) { box.append(el("p", "empty", "Aún no tienes metas de ahorro.")); return; }
    S.metas.slice(0, 4).forEach((m, i) => {
      const pc = Math.min(100, Math.round(m.monto_ahorrado / m.monto_objetivo * 100)), d = el("div", "meta"), r = el("div");
      r.append(el("span", "", m.nombre), el("span", "", `${fmt.format(m.monto_ahorrado)} / ${fmt.format(m.monto_objetivo)}`));
      const pb = el("div", "pb"), f = el("i"); f.style.width = pc + "%"; f.style.animationDelay = i * 90 + "ms"; pb.append(f); d.append(r, pb); box.append(d);
    });
  }

  // ---------- Navegación ----------
  // Muestra la vista que diga el # de la URL (resumen, movimientos, presupuestos, metas).
  function vista() {
    const h = location.hash.slice(1), v = ["movimientos", "presupuestos", "metas", "perfil"].includes(h) ? h : "resumen";
    ["resumen", "movimientos", "presupuestos", "metas", "perfil"].forEach(n => { const s = $("v-" + n); if (n === v) { s.hidden = false; s.style.animation = "none"; void s.offsetWidth; s.style.animation = ""; } else s.hidden = true; });
    document.querySelectorAll(".ni[data-v]").forEach(b => b.getAttribute("data-v") === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
    $("crumb").textContent = "Bolsillo / " + { resumen: "Resumen", movimientos: "Libreta", presupuestos: "Sobres", metas: "Metas", perfil: "Perfil" }[v];
    if (v === "perfil") actividad();   // calcula las estadísticas al abrir el perfil
    scrollTo(0, 0);
  }
  document.addEventListener("click", e => {
    const v = e.target.closest("[data-v]"); if (v) location.hash = v.dataset.v;
    if (e.target.closest("[data-a=nueva]")) abrir();
  });
  addEventListener("hashchange", vista);
  $("prev").onclick = () => { S.mes = new Date(S.mes.getFullYear(), S.mes.getMonth() - 1, 1); cargar(); };
  $("next").onclick = () => { S.mes = new Date(S.mes.getFullYear(), S.mes.getMonth() + 1, 1); cargar(); };
  $("filtro").onclick = e => {
    const b = e.target.closest("[data-f]"); if (!b) return; S.filtro = b.dataset.f;
    const bs = [...$("filtro").children]; bs.forEach((x, i) => { x.setAttribute("aria-checked", x === b); if (x === b) $("filtro").style.setProperty("--k", i); });
    render();
  };
  // Cerrar sesión: antes de salir pregunta con un cuadro (Sí, cerrar sesión / Cancelar). Lo usan los tres botones de salir.
  function salir() {
    const dg = $("dg"), f = el("form", "f"); f.noValidate = true;
    const p = el("p", "", "Se cerrará tu sesión en este dispositivo y tendrás que volver a iniciarla para entrar."); p.style.color = "var(--mut)";
    const ba = el("div", "ba");
    const cn = el("button", "btn g", "Cancelar"); cn.type = "button"; cn.onclick = () => cerrarD(dg);
    const si = el("button", "btn", "Sí, cerrar sesión");
    ba.append(cn, si); f.append(el("h2", "", "¿Cerrar sesión?"), p, ba);
    f.onsubmit = async e => { e.preventDefault(); si.disabled = cn.disabled = true; si.textContent = "Cerrando…"; await db.auth.signOut(); location.replace("login.html"); };
    dg.replaceChildren(f); abrirD(dg); cn.focus();
  }
  $("salir").onclick = $("salir2").onclick = $("salir3").onclick = salir; // cerrar sesión (riel móvil, encabezado móvil y panel lateral)

  // ---------- Modal de transacción ----------
  const dlg = $("dlg");
  function cats() {
    const s = $("cat"); s.replaceChildren(new Option("Sin categoría", ""));
    S.cats.filter(c => c.tipo === S.tipo).forEach(c => s.append(new Option(c.nombre, c.id)));
  }
  // Cambia entre Salió/Entró en el formulario y recarga las categorías que corresponden.
  function setTipo(t) { S.tipo = t; [...$("tipo").children].forEach((b, i) => { b.setAttribute("aria-checked", b.dataset.t === t); if (b.dataset.t === t) $("tipo").style.setProperty("--k", i); }); cats(); }
  const abrirD = d => { d.showModal(); requestAnimationFrame(() => d.classList.add("in")); };
  const cerrarD = d => { d.classList.remove("in"); setTimeout(() => d.close(), reduce ? 0 : 220); };
  // Abre el formulario. Con una transacción (x) entra en modo editar; sin nada, es nueva.
  function abrir(x) {
    S.edit = x && x.id ? x : null; $("ftx").reset(); $("fmsg").className = "msg";
    $("dt").textContent = S.edit ? "Editar transacción" : "Nueva transacción";
    setTipo(S.edit ? x.tipo : "gasto"); $("fecha").value = S.edit ? x.fecha : iso(hoy);
    if (S.edit) { $("monto").value = new Intl.NumberFormat("es-CO").format(x.monto); $("cat").value = x.categoria_id || ""; $("met").value = x.metodo_pago; $("nota").value = x.nota || ""; }
    abrirD(dlg); $("monto").focus();
  }
  function cerrar() { cerrarD(dlg); }
  $("tipo").onclick = e => { const b = e.target.closest("[data-t]"); if (b) setTipo(b.dataset.t); };
  $("cancel").onclick = cerrar;
  dlg.addEventListener("cancel", e => { e.preventDefault(); cerrar(); });
  dlg.addEventListener("click", e => { if (e.target === dlg) cerrar(); });
  $("dg").addEventListener("cancel", e => { e.preventDefault(); cerrarD($("dg")); });
  $("dg").addEventListener("click", e => { if (e.target === $("dg")) cerrarD($("dg")); });
  $("monto").addEventListener("input", e => { const n = e.target.value.replace(/\D/g, "").slice(0, 11); e.target.value = n ? new Intl.NumberFormat("es-CO").format(+n) : ""; });
  $("ftx").addEventListener("submit", async e => {
    e.preventDefault();
    const err = t => { $("fmsg").textContent = t; $("fmsg").className = "msg on"; };
    const monto = +$("monto").value.replace(/\D/g, ""), fecha = $("fecha").value;
    if (!monto) return err("Escribe un monto mayor a 0.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < "2000-01-01" || fecha > "2100-12-31") return err("Elige una fecha válida.");
    const b = $("guardar"); b.disabled = true;
    const fila = { tipo: S.tipo, monto, fecha, metodo_pago: $("met").value, nota: $("nota").value.trim() || null, categoria_id: $("cat").value ? +$("cat").value : null };
    const { error } = S.edit ? await db.from("transacciones").update(fila).eq("id", S.edit.id) : await db.from("transacciones").insert(fila);
    b.disabled = false;
    if (error) return err("No pudimos guardar. Inténtalo de nuevo.");
    cerrar(); toast(S.edit ? "Cambios guardados" : S.tipo === "gasto" ? "Gasto guardado" : "Ingreso guardado");
    const d = new Date(fecha + "T00:00:00"); if (key(d) !== key(S.mes) && d <= hoy) S.mes = new Date(d.getFullYear(), d.getMonth(), 1);
    cargar();
  });

  // ---------- Formulario genérico ----------
  // Formulario genérico. campos = [{id,l,t,ph,v,max}], ok(valores) devuelve un texto de error o nada si todo salió bien.
  function modal(titulo, campos, ok, extra) {
    const dg = $("dg"), f = el("form", "f"); f.noValidate = true; f.append(el("h2", "", titulo));
    campos.forEach(c => {
      const w = el("div"), l = el("label", "", c.l), i = el("input"); l.htmlFor = i.id = "g-" + c.id;
      i.type = c.t === "date" ? "date" : "text"; i.placeholder = c.ph || ""; i.maxLength = c.max || 200; i.autocomplete = "off";
      if (c.t === "money") { i.inputMode = "numeric"; i.oninput = () => { const n = i.value.replace(/\D/g, "").slice(0, 11); i.value = n ? new Intl.NumberFormat("es-CO").format(+n) : ""; }; }
      if (c.v != null) i.value = c.v; w.append(l, i); f.append(w);
    });
    const m = el("p", "msg"); m.setAttribute("role", "alert"); const ba = el("div", "ba");
    const cn = el("button", "btn g", "Cancelar"); cn.type = "button"; cn.onclick = () => cerrarD(dg);
    const g = el("button", "btn", "Guardar"); if (extra) ba.append(extra); ba.append(cn, g); f.append(m, ba);
    f.onsubmit = async e => {
      e.preventDefault(); const v = {};
      campos.forEach(c => { const x = $("g-" + c.id).value.trim(); v[c.id] = c.t === "money" ? +x.replace(/\D/g, "") : x; });
      g.disabled = true; const r = await ok(v); g.disabled = false;
      if (r) { m.textContent = r; m.className = "msg on"; } else cerrarD(dg);
    };
    dg.replaceChildren(f); abrirD(dg); f.querySelector("input").focus();
  }
  // Botón de eliminar que pide un segundo toque para confirmar.
  function dosToques(b, fn) {
    let t; const txt = b.textContent;
    b.onclick = () => {
      if (!b.classList.contains("ask")) { b.classList.add("ask"); b.textContent = "¿Eliminar?"; t = setTimeout(() => { b.classList.remove("ask"); b.textContent = txt; }, 3000); return; }
      clearTimeout(t); b.disabled = true; fn();
    };
  }

  // ---------- Presupuestos ----------
  // Vista Sobres: un límite mensual por categoría y su progreso.
  function presupuestos(mes) {
    const box = $("presu"); box.replaceChildren();
    const gasto = id => mes.filter(x => x.tipo === "gasto" && x.categoria_id === id).reduce((s, x) => s + x.monto, 0);
    const tl = S.presu.reduce((s, p) => s + p.limite, 0), ts = S.presu.reduce((s, p) => s + gasto(p.categoria_id), 0);
    box.append(el("h2", "", "Presupuesto de " + mesTxt(S.mes).toLowerCase()),
      el("p", "sub", tl ? `Llevas ${fmt.format(ts)} de ${fmt.format(tl)} presupuestados (${Math.round(ts / tl * 100)}%).` : "Define un límite mensual por categoría para controlar tus gastos."));
    const ul = el("ul"); ul.style.marginTop = "10px";
    S.cats.filter(c => c.tipo === "gasto").forEach(c => {
      const p = S.presu.find(x => x.categoria_id === c.id), g = gasto(c.id), li = el("li", "pr"), tt = el("div", "tt");
      tt.append(el("b", "", c.nombre), el("small", "", p ? `${fmt.format(g)} de ${fmt.format(p.limite)}` : `${fmt.format(g)} gastados · sin límite`));
      if (p) {
        const r = g / p.limite, pb = el("div", "pb"), f = el("i", r >= 1 ? "o" : r >= .8 ? "w" : ""); f.style.width = Math.min(100, r * 100) + "%"; pb.append(f); tt.append(pb);
        if (r >= 1) tt.append(el("small", "", `Te pasaste por ${fmt.format(g - p.limite)}`));
      }
      const b = el("button", "btn g", p ? "Editar" : "Definir límite");
      b.onclick = () => {
        let q = null;
        if (p) { q = el("button", "btn g", "Quitar"); q.type = "button"; q.onclick = async () => { const { error } = await db.from("presupuestos").delete().eq("id", p.id); if (error) return toast("No se pudo quitar.", 1); cerrarD($("dg")); toast("Límite quitado"); cargar(); }; }
        modal("Límite de " + c.nombre, [{ id: "l", l: "Límite mensual", t: "money", ph: "0", v: p ? new Intl.NumberFormat("es-CO").format(p.limite) : "" }], async v => {
          if (!v.l) return "Escribe un límite mayor a 0.";
          const { error } = await db.from("presupuestos").upsert({ usuario_id: S.uid, categoria_id: c.id, tipo: "gasto", mes: iso(S.mes), limite: v.l }, { onConflict: "usuario_id,categoria_id,mes" });
          if (error) return "No pudimos guardar el límite."; toast("Límite guardado"); cargar();
        }, q);
      };
      li.append(tt, b); ul.append(li);
    });
    box.append(ul);
  }

  // ---------- Metas ----------
  // Vista Metas: tarjetas con progreso, aportar y eliminar.
  function metasVista() {
    const box = $("mgrid"); box.replaceChildren();
    if (!S.metas.length) { box.append(el("p", "empty card", "Aún no tienes metas. Crea la primera con “Nueva meta”.")); return; }
    S.metas.forEach((m, i) => {
      const pc = Math.min(100, Math.round(m.monto_ahorrado / m.monto_objetivo * 100)), c = el("div", "card"); c.style.setProperty("--i", i);
      const pb = el("div", "pb"), f = el("i"); f.style.width = pc + "%"; pb.append(f);
      const ra = el("div", "ra"), del = el("button", "del", "✕"); del.setAttribute("aria-label", "Eliminar meta");
      if (pc < 100) { const a = el("button", "btn", "Aportar"); a.onclick = () => modal("Aportar a " + m.nombre, [{ id: "a", l: "Monto a aportar", t: "money", ph: "0" }], async v => {
        if (!v.a) return "Escribe un monto mayor a 0.";
        const { error } = await db.from("metas").update({ monto_ahorrado: m.monto_ahorrado + v.a }).eq("id", m.id);
        if (error) return "No pudimos guardar el aporte."; toast("Aporte guardado"); cargar();
      }); ra.append(a); }
      dosToques(del, async () => { const { error } = await db.from("metas").delete().eq("id", m.id); if (error) { del.disabled = false; return toast("No se pudo eliminar.", 1); } toast("Meta eliminada"); cargar(); });
      ra.append(del);
      c.append(el("h2", "", m.nombre), el("strong", "big", fmt.format(m.monto_ahorrado)),
        el("small", "sub", `de ${fmt.format(m.monto_objetivo)} · ${pc}%${m.fecha_limite ? " · para el " + fechaTxt(m.fecha_limite) : ""}`), el("div", "", ""), pb);
      c.lastChild.style.marginTop = "12px"; if (pc >= 100) c.append(el("span", "pill", "¡Meta cumplida!")); c.append(ra); box.append(c);
    });
  }
  $("nmeta").onclick = () => modal("Nueva meta", [
    { id: "n", l: "Nombre", ph: "Ej: Portátil nuevo", max: 60 }, { id: "o", l: "Monto objetivo", t: "money", ph: "0" },
    { id: "a", l: "Ya tengo ahorrado (opcional)", t: "money", ph: "0" }, { id: "f", l: "Fecha límite (opcional)", t: "date" }
  ], async v => {
    if (!v.n) return "Escribe un nombre para la meta.";
    if (!v.o) return "El monto objetivo debe ser mayor a 0.";
    if (v.f && v.f < iso(hoy)) return "La fecha límite no puede estar en el pasado.";
    const { error } = await db.from("metas").insert({ nombre: v.n, monto_objetivo: v.o, monto_ahorrado: v.a || 0, fecha_limite: v.f || null });
    if (error) return "No pudimos crear la meta."; toast("Meta creada"); cargar();
  });

  // ---------- PERFIL ----------
  // Rellena la vista Perfil con los datos guardados (S.perfil viene de la tabla "perfiles")
  function perfilVista() {
    const p = S.perfil; if (!p) return;
    const largo = f => f ? new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric" }).format(new Date(f)) : "";
    $("p-ini").textContent = (p.nombre || "B")[0].toUpperCase();
    $("p-nom2").textContent = p.nombre || "Sin nombre";
    $("p-nombre").value = p.nombre || ""; $("p-correo").value = S.email || ""; $("p-nov").checked = !!p.acepto_novedades;
    $("p-tel").value = p.telefono || ""; $("p-ciudad").value = p.ciudad || ""; $("p-ocu").value = p.ocupacion || "";
    $("p-correo2").textContent = [S.email, p.ciudad, p.ocupacion].filter(Boolean).join(" · ");   // línea bajo el nombre
    $("ch-desde").lastChild.textContent = p.creado_en ? "Desde " + largo(p.creado_en) : "Miembro";
    $("ch-mon").textContent = "Moneda " + (p.moneda || "COP").trim(); $("ch-prov").textContent = S.prov === "google" ? "Entras con Google" : "Entras con correo";
    $("ch-edad").hidden = !p.mayor_de_edad;
    const mon = (p.moneda || "COP").trim(), sel = $("p-moneda");
    if (![...sel.options].some(o => o.value === mon)) sel.append(new Option(mon, mon));
    sel.value = mon;
    $("f-clave").hidden = S.prov !== "email";   // con Google no hay contraseña que cambiar aquí
    $("p-terms").textContent = p.acepto_terminos_en ? `Aceptaste los términos el ${largo(p.acepto_terminos_en)} (versión ${p.version_terminos || "inicial"}).` : "Aún no has aceptado los términos.";
  }
  // Después de guardar: actualiza saludo, panel lateral, moneda y vuelve a pintar los números
  function aplicarPerfil() {
    const p = S.perfil, n = (p.nombre || "").split(" ")[0];
    $("saludo").textContent = n ? `Hola, ${n}` : "Hola";
    $("u-nom").textContent = p.nombre || "Tú"; $("u-ini").textContent = (p.nombre || "B")[0].toUpperCase();
    try { fmt = new Intl.NumberFormat("es-CO", { style: "currency", currency: (p.moneda || "COP").trim(), maximumFractionDigits: 0 }); } catch (_) {}
    perfilVista(); render();
  }
  // Muestra un error o éxito dentro de un formulario (m = el <p class="msg">)
  const aviso = (m, t, ok) => { m.textContent = t; m.className = "msg" + (t ? " on" : ""); m.style.background = ok ? "#E7F6D0" : ""; m.style.color = ok ? "#3D6A0B" : ""; };

  // Guardar nombre, moneda y novedades
  $("f-perfil").addEventListener("submit", async e => {
    e.preventDefault(); const m = $("p-msg"); aviso(m, "");
    const nombre = $("p-nombre").value.trim().replace(/\s+/g, " ");
    if (nombre.length < 2) return aviso(m, "Escribe tu nombre completo (mínimo 2 letras).");
    const b = $("p-guardar"); b.disabled = true;
    const tel = $("p-tel").value.trim(), ciudad = $("p-ciudad").value.trim(), ocu = $("p-ocu").value.trim();
    if (tel && !/^\+?[0-9 ()-]{7,20}$/.test(tel)) { b.disabled = false; return aviso(m, "El teléfono solo puede tener números, espacios, + y guiones (mínimo 7 dígitos)."); }
    if (ciudad.length > 60 || ocu.length > 60) { b.disabled = false; return aviso(m, "Ciudad y ocupación pueden tener máximo 60 caracteres."); }
    const fila = { nombre, moneda: $("p-moneda").value, acepto_novedades: $("p-nov").checked, telefono: tel || null, ciudad: ciudad || null, ocupacion: ocu || null };
    const { error } = await db.from("perfiles").update(fila).eq("id", S.uid);
    b.disabled = false;
    if (error) return aviso(m, "No pudimos guardar tus cambios. Inténtalo de nuevo.");
    Object.assign(S.perfil, fila); aplicarPerfil(); toast("Perfil actualizado");
  });
  // Cambiar contraseña (mismas reglas que el registro)
  $("f-clave").addEventListener("submit", async e => {
    e.preventDefault(); const m = $("c-msg"); aviso(m, "");
    const a = $("p-c1").value, b2 = $("p-c2").value;
    if (a.length < 8 || !/[A-Z]/.test(a) || !/\d/.test(a)) return aviso(m, "La contraseña debe tener mínimo 8 caracteres, una mayúscula y un número.");
    if (a !== b2) return aviso(m, "Las contraseñas no coinciden.");
    const btn = $("c-guardar"); btn.disabled = true;
    const { error } = await db.auth.updateUser({ password: a });
    btn.disabled = false;
    if (error) return aviso(m, /same/i.test(error.message || "") ? "La nueva contraseña debe ser distinta a la actual." : "No pudimos cambiar la contraseña. Inténtalo de nuevo.");
    $("f-clave").reset(); toast("Contraseña actualizada");
  });
  // Descargar todos tus datos en un archivo JSON (derecho de acceso, Ley 1581)
  async function todo(tabla) {
    const o = [];
    for (let i = 0; ; i += 1000) { const { data, error } = await db.from(tabla).select("*").range(i, i + 999); if (error) throw error; o.push(...data); if (data.length < 1000) break; }
    return o;
  }
  $("p-export").onclick = async () => {
    const b = $("p-export"); b.disabled = true;
    try {
      const [categorias, transacciones, presupuestos, metas] = await Promise.all(["categorias", "transacciones", "presupuestos", "metas"].map(todo));
      const blob = new Blob([JSON.stringify({ exportado_en: new Date().toISOString(), correo: S.email, perfil: S.perfil, categorias, transacciones, presupuestos, metas }, null, 2)], { type: "application/json" });
      const a = el("a"); a.href = URL.createObjectURL(blob); a.download = "bolsillo-mis-datos.json"; document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
      toast("Descarga lista");
    } catch (_) { toast("No pudimos preparar la descarga.", 1); }
    b.disabled = false;
  };
  // Estadísticas del perfil: usan TODO el historial de transacciones (se carga una vez y se guarda en _hist)
  async function actividad() {
    try { if (!_hist) _hist = (await todo("transacciones")).map(x => ({ ...x, monto: +x.monto })); } catch (_) { return; }
    const t = _hist, ing = suma(t, "ingreso"), gas = suma(t, "gasto"), uso = {};
    t.forEach(x => { if (x.tipo === "gasto" && x.categoria_id) uso[x.categoria_id] = (uso[x.categoria_id] || 0) + 1; });
    const top = Object.entries(uso).sort((a, b) => b[1] - a[1])[0];
    $("st-mov").textContent = t.length; $("st-dias").textContent = new Set(t.map(x => x.fecha)).size;
    $("st-ing").textContent = fmt.format(ing); $("st-gas").textContent = fmt.format(gas);
    $("st-cat").textContent = top ? (catDe(+top[0]) || { nombre: "–" }).nombre : "–";
    $("st-met").textContent = `${S.metas.filter(m => m.monto_ahorrado >= m.monto_objetivo).length} de ${S.metas.length}`;
  }
  // Zona delicada: borra todas las transacciones del usuario (pide un segundo toque; RLS solo deja borrar las tuyas)
  const btnBorrar = $("p-borrar"), txtBorrar = btnBorrar.textContent;
  dosToques(btnBorrar, async () => {
    const { error } = await db.from("transacciones").delete().eq("usuario_id", S.uid);
    btnBorrar.disabled = false; btnBorrar.classList.remove("ask"); btnBorrar.textContent = txtBorrar;
    if (error) return toast("No se pudo borrar.", 1);
    toast("Libreta vaciada"); cargar();
  });

  // ---------- Inicio ----------
  // Arranque: verifica sesión y perfil (si falta aceptar términos manda a completar.html), luego carga los datos.
  async function iniciar() {
    const { data } = await db.auth.getSession(); const s = data.session;
    if (!s) return location.replace("login.html");
    S.uid = s.user.id;
    const { data: p } = await db.from("perfiles").select("nombre,moneda,mayor_de_edad,acepto_terminos_en,creado_en,version_terminos,acepto_novedades,telefono,ciudad,ocupacion").eq("id", S.uid).maybeSingle();
    if (!p || !p.mayor_de_edad || !p.acepto_terminos_en) return location.replace("completar.html");
    try { fmt = new Intl.NumberFormat("es-CO", { style: "currency", currency: (p.moneda || "COP").trim(), maximumFractionDigits: 0 }); } catch (_) {}
    const n = (p.nombre || "").split(" ")[0]; $("saludo").textContent = n ? `Hola, ${n}` : "Hola";
    $("u-nom").textContent = p.nombre || "Tú"; $("u-ini").textContent = (p.nombre || "B")[0].toUpperCase();
    S.perfil = p; S.email = s.user.email; S.prov = (s.user.app_metadata || {}).provider; perfilVista();   // datos para la vista Perfil
    db.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") location.replace("login.html"); });
    vista(); cargar();
  }
  iniciar();
})();
