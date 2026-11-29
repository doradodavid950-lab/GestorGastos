(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hoy = new Date(), mesHoy = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  const S = { uid: null, mes: mesHoy, cats: [], tx: [], metas: [], filtro: "todas", tipo: "gasto", presu: [], edit: null };
  let fmt = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
  let req = 0;

  function toast(t, err) {
    const e = el("div", "toast" + (err ? " e" : ""), t); $("toasts").append(e);
    setTimeout(() => { e.style.opacity = 0; e.style.transition = "opacity .3s"; setTimeout(() => e.remove(), 300); }, 3200);
  }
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
  function pill(id, cur, prev, malo) {
    const p = $(id);
    if (!prev) { p.hidden = true; return; }
    const d = (cur - prev) / Math.abs(prev) * 100;
    p.hidden = false; p.className = "pill" + ((d > 0) === !!malo && d !== 0 ? " bad" : "");
    p.textContent = `${d >= 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(1).replace(".", ",")}% vs mes pasado`;
  }

  // ---------- Datos ----------
  async function cargar() {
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
  function render() {
    const k = key(S.mes), mes = delMes(k), pm = new Date(S.mes.getFullYear(), S.mes.getMonth() - 1, 1), prev = delMes(key(pm));
    const ing = suma(mes, "ingreso"), gas = suma(mes, "gasto"), pi = suma(prev, "ingreso"), pg = suma(prev, "gasto");
    $("mtxt").textContent = mesTxt(S.mes); $("next").disabled = S.mes >= mesHoy;
    $("sub").textContent = `Así van tus finanzas en ${mesTxt(S.mes).toLowerCase()}`;
    contar($("s-saldo"), ing - gas); contar($("s-ing"), ing); contar($("s-gas"), gas);
    const aho = S.metas.reduce((s, m) => s + m.monto_ahorrado, 0); contar($("s-aho"), aho);
    $("d-aho").textContent = S.metas.length ? `${S.metas.length} ${S.metas.length === 1 ? "meta" : "metas"}` : "Sin metas aún";
    pill("d-saldo", ing - gas, pi - pg, 0); pill("d-ing", ing, pi, 0); pill("d-gas", gas, pg, 1);
    flujo(); dona(mes); lista($("recent"), mes.slice(0, 6), true); lista($("lista"), mes.filter(x => S.filtro === "todas" || x.tipo === S.filtro), false); metas(); presupuestos(mes); metasVista();
  }
  function flujo() {
    const w = $("flow"); w.replaceChildren();
    const ms = [...Array(6)].map((_, i) => new Date(S.mes.getFullYear(), S.mes.getMonth() - 5 + i, 1));
    const dat = ms.map(d => { const l = delMes(key(d)); return { d, i: suma(l, "ingreso"), g: suma(l, "gasto") }; });
    const max = Math.max(1, ...dat.map(x => Math.max(x.i, x.g)));
    dat.forEach((x, n) => {
      const c = el("div", "col" + (n === 5 ? " sel" : "")); c.tabIndex = 0;
      const nm = new Intl.DateTimeFormat("es-CO", { month: "short" }).format(x.d).replace(".", "");
      c.setAttribute("aria-label", `${nm}: ingresos ${fmt.format(x.i)}, gastos ${fmt.format(x.g)}`);
      const p = el("div", "pair");
      [["i", x.i], ["o", x.g]].forEach(([cl, v]) => { const b = el("i", "bar " + cl); b.style.setProperty("--h", v ? Math.max(v / max * 100, 2) + "%" : "0%"); b.style.setProperty("--i", n); p.append(b); });
      c.append(p, el("b", "", nm), el("div", "tip", `↑ ${fmt.format(x.i)} · ↓ ${fmt.format(x.g)}`)); w.append(c);
    });
  }
  function dona(mes) {
    const box = $("donut"); box.replaceChildren();
    const por = new Map();
    mes.filter(x => x.tipo === "gasto").forEach(x => { const c = catDe(x.categoria_id) || { nombre: "Sin categoría", color: "#94A3B8" }; const o = por.get(c.nombre) || { n: c.nombre, c: c.color, v: 0 }; o.v += x.monto; por.set(c.nombre, o); });
    const arr = [...por.values()].sort((a, b) => b.v - a.v), tot = arr.reduce((s, x) => s + x.v, 0);
    if (!tot) { box.append(el("p", "empty", "Aún no hay gastos este mes.")); return; }
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 42 42"); svg.setAttribute("class", "ring"); svg.setAttribute("aria-hidden", "true");
    const rc = el("div", "rc"), ul = el("ul", "lgd"); let acc = 0; const segs = [];
    arr.forEach(x => {
      const pc = x.v / tot * 100, c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", 21); c.setAttribute("cy", 21); c.setAttribute("r", 15.9155); c.setAttribute("stroke", /^#[0-9A-Fa-f]{6}$/.test(x.c) ? x.c : "#7B61FF");
      c.setAttribute("stroke-dashoffset", -acc); c.style.strokeDasharray = reduce ? `${Math.max(pc - .6, .1)} 100` : "0 100"; svg.append(c); segs.push([c, pc]); acc += pc;
      const li = el("li"), s = el("span"), d = el("i", "dot"); d.style.background = c.getAttribute("stroke"); s.append(d, x.n);
      li.append(s, el("span", "", `${fmt.format(x.v)} · ${Math.round(pc)}%`)); ul.append(li);
    });
    const mid = el("div", "mid"); mid.append("Total del mes", el("strong", "", fmt.format(tot)));
    rc.append(svg, mid); box.append(rc, ul);
    if (!reduce) requestAnimationFrame(() => requestAnimationFrame(() => segs.forEach(([c, pc]) => c.style.strokeDasharray = `${Math.max(pc - .6, .1)} 100`)));
  }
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
  function vista() {
    const h = location.hash.slice(1), v = ["movimientos", "presupuestos", "metas"].includes(h) ? h : "resumen";
    ["resumen", "movimientos", "presupuestos", "metas"].forEach(n => { const s = $("v-" + n); if (n === v) { s.hidden = false; s.style.animation = "none"; void s.offsetWidth; s.style.animation = ""; } else s.hidden = true; });
    document.querySelectorAll(".ni[data-v]").forEach(b => b.getAttribute("data-v") === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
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
  async function salir() { await db.auth.signOut(); location.replace("login.html"); }
  $("salir").onclick = $("salir2").onclick = salir;

  // ---------- Modal de transacción ----------
  const dlg = $("dlg");
  function cats() {
    const s = $("cat"); s.replaceChildren(new Option("Sin categoría", ""));
    S.cats.filter(c => c.tipo === S.tipo).forEach(c => s.append(new Option(c.nombre, c.id)));
  }
  function setTipo(t) { S.tipo = t; [...$("tipo").children].forEach((b, i) => { b.setAttribute("aria-checked", b.dataset.t === t); if (b.dataset.t === t) $("tipo").style.setProperty("--k", i); }); cats(); }
  const abrirD = d => { d.showModal(); requestAnimationFrame(() => d.classList.add("in")); };
  const cerrarD = d => { d.classList.remove("in"); setTimeout(() => d.close(), reduce ? 0 : 220); };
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
  function dosToques(b, fn) {
    let t; const txt = b.textContent;
    b.onclick = () => {
      if (!b.classList.contains("ask")) { b.classList.add("ask"); b.textContent = "¿Eliminar?"; t = setTimeout(() => { b.classList.remove("ask"); b.textContent = txt; }, 3000); return; }
      clearTimeout(t); b.disabled = true; fn();
    };
  }

  // ---------- Presupuestos ----------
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

  // ---------- Inicio ----------
  async function iniciar() {
    const { data } = await db.auth.getSession(); const s = data.session;
    if (!s) return location.replace("login.html");
    S.uid = s.user.id;
    const { data: p } = await db.from("perfiles").select("nombre,moneda,mayor_de_edad,acepto_terminos_en").eq("id", S.uid).maybeSingle();
    if (!p || !p.mayor_de_edad || !p.acepto_terminos_en) return location.replace("completar.html");
    try { fmt = new Intl.NumberFormat("es-CO", { style: "currency", currency: (p.moneda || "COP").trim(), maximumFractionDigits: 0 }); } catch (_) {}
    const n = (p.nombre || "").split(" ")[0]; $("saludo").textContent = n ? `Hola, ${n}` : "Hola";
    db.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") location.replace("login.html"); });
    vista(); cargar();
  }
  iniciar();
})();
