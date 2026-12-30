/* Calendario del panel: vistas de día, semana y mes con los huecos libres a la vista.
   Usa las herramientas del panel (window.VXP) y la función adminAgenda, que trae citas, horarios, bloqueos
   y lo ocupado en el calendario externo de un periodo. La vista "Lista" es la de siempre y vive en panel.html. */
(function () {
  'use strict';
  var PX = 56;            // alto de una hora
  var MIN_ALTO = 24;      // una cita muy corta se dibuja de este alto para poder tocarla
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var VISTAS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['lista', 'Lista']];
  var CLAVE = 'vx_cal_vista';
  var S = { vista: '', dia: '', solo: '', datos: {}, pidiendo: {}, error: '', hoja: null, turno: 0, foco: null, viejo: {}, rango: null };
  var caja = null;

  function P() { return window.VXP; }
  function el(t, c, x) { return P().el(t, c, x); }
  function bot(cls, txt, fn, aria) { var b = el('button', cls, txt); b.type = 'button'; if (aria) b.setAttribute('aria-label', aria); b.addEventListener('click', fn); return b; }

  /* ── fechas y horas (yyyy-mm-dd y minutos; sin depender de la zona del aparato) ── */
  function d2(n) { return ('0' + n).slice(-2); }
  function fecha(f) { var p = f.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); }
  function txt(d) { return d.getUTCFullYear() + '-' + d2(d.getUTCMonth() + 1) + '-' + d2(d.getUTCDate()); }
  function mas(f, n) { var d = fecha(f); d.setUTCDate(d.getUTCDate() + n); return txt(d); }
  function masMes(f, n) { var d = fecha(f), dia = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); var fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(dia, fin)); return txt(d); }
  function dow(f) { return fecha(f).getUTCDay(); }
  function num(f) { return Number(f.slice(8)); }
  function nomMes(f) { return MESES[Number(f.slice(5, 7)) - 1]; }
  function lunes(f) { return mas(f, -((dow(f) + 6) % 7)); }
  function semanaDe(f) { var l = lunes(f), o = []; for (var i = 0; i < 7; i++) o.push(mas(l, i)); return o; }
  function aMin(h) { var p = String(h).split(':').map(Number); return p[0] * 60 + (p[1] || 0); }
  function hm(m) { return d2(Math.floor(m / 60)) + ':' + d2(m % 60); }
  function largo(m) { var h = Math.floor(m / 60), r = m % 60; return [h ? h + ' h' : '', r ? r + ' min' : ''].filter(String).join(' ') || '0 min'; }
  function mayus(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function cuantas(n) { return n + (n === 1 ? ' cita' : ' citas'); }
  function ahora() { return aMin(P().hora() || '0:0'); }

  /* ── datos: se piden por mes completo (6 semanas) y se guardan hasta que algo cambia ── */
  function mesDe(f) { return f.slice(0, 7); }
  function datosDe(f) { return S.datos[mesDe(f)] || null; }
  function cargar(f) {
    var m = mesDe(f), turno = S.turno;
    if ((S.datos[m] && !S.viejo[m]) || S.pidiendo[m]) return;
    var ini = lunes(m + '-01');
    S.pidiendo[m] = true; S.error = '';
    P().api('adminAgenda', ini, mas(ini, 41)).then(function (r) {
      if (turno !== S.turno) return;       // llegó algo más nuevo mientras tanto
      delete S.pidiendo[m]; delete S.viejo[m]; indexar(r); S.datos[m] = r; if (!A) repintar();
    }).catch(function (e) {
      if (turno !== S.turno) return;
      delete S.pidiendo[m]; S.error = (e && e.message) || 'No se pudo cargar tu calendario.'; repintar();
    });
  }
  function indexar(r) { r.porDia = {}; r.citas.forEach(function (c) { (r.porDia[c.fecha] = r.porDia[c.fecha] || []).push(c); }); }
  // Algo cambió: lo que ya se ve se pone al día con lo que trae el panel y lo completo se vuelve a pedir
  function ponerAlDia() {
    var hoy = P().hoy(), nuevas = (P().datos() || {}).citas || [];
    Object.keys(S.datos).forEach(function (m) {
      var r = S.datos[m]; S.viejo[m] = true;
      r.citas = r.citas.filter(function (c) { return c.fecha < hoy; }).concat(nuevas.filter(function (c) { return c.fecha >= r.desde && c.fecha <= r.hasta; })); indexar(r);
    });
  }
  function citasDe(f) { var r = datosDe(S.dia); return (r && r.porDia[f]) || []; }

  /* ── personas (agendas) ── */
  function personas(fechas) {
    var ags = P().agendas(), l = ags.length ? ags.map(function (a) { return { id: a.id, nombre: a.nombre }; }) : [{ id: 'principal', nombre: '' }];
    // Citas de una agenda que ya no está activa: se ven en su propia columna, nunca se esconden
    if (ags.length && fechas.some(function (f) { return citasDe(f).some(function (c) { return !conoce(l, c.agenda); }); })) l.push({ id: '*', nombre: 'Otras' });
    l.forEach(function (p, i) { p.color = 'cal-c' + (p.id === '*' ? 'x' : i % 6); });
    return l;
  }
  function conoce(l, id) { return id === 'principal' || l.some(function (p) { return p.id === id; }); }
  function deQuien(l, id) { var x = l.filter(function (p) { return p.id === id; })[0]; return x || (id === 'principal' ? l[0] : l[l.length - 1]); }
  function citasPer(f, p, l) { return citasDe(f).filter(function (c) { return deQuien(l, c.agenda) === p; }); }
  function ventana(f, p) { var h = datosDe(S.dia).horario[f]; return (h && h[p.id]) || null; }
  function bloqueosPer(f, p) { return datosDe(S.dia).bloqueos.filter(function (b) { return f >= b.desde && f <= b.hasta && (!b.agenda || b.agenda === p.id); }); }
  function externosPer(f, p) { return unir(datosDe(S.dia).externo.filter(function (x) { return x.fecha === f && x.agenda === p.id; })); }
  function unir(l) {
    var o = []; l.slice().sort(function (a, b) { return a.ini - b.ini; }).forEach(function (x) { var u = o[o.length - 1]; if (u && x.ini <= u.fin) u.fin = Math.max(u.fin, x.fin); else o.push({ ini: x.ini, fin: x.fin }); });
    return o;
  }
  // Tiempo libre de una persona ese día (de ahora en adelante), respetando la separación entre citas
  function huecos(f, p, l) {
    var v = ventana(f, p), hoy = P().hoy(); if (!v || f < hoy) return [];
    var sep = datosDe(S.dia).separacion || 0, ini = v[0], o = [];
    if (f === hoy) ini = Math.max(ini, Math.ceil(ahora() / 5) * 5);
    var oc = citasPer(f, p, l).map(function (c) { return { ini: aMin(c.inicio) - sep, fin: aMin(c.fin) + sep }; })
      .concat(bloqueosPer(f, p), externosPer(f, p)).sort(function (a, b) { return a.ini - b.ini; });
    oc.concat([{ ini: v[1], fin: v[1] }]).forEach(function (x) { var z = Math.min(x.ini, v[1]); if (z - ini >= 15) o.push({ ini: ini, fin: z }); ini = Math.max(ini, x.fin); });
    return o;
  }
  // Qué tan lleno está el día: minutos con cita entre minutos abiertos
  function lleno(f, l) {
    var ab = 0, oc = 0; l.forEach(function (p) { var v = ventana(f, p); if (v) ab += v[1] - v[0]; });
    citasDe(f).forEach(function (c) { oc += Math.max(0, aMin(c.fin) - aMin(c.inicio)); });
    return ab ? Math.min(1, oc / ab) : (oc ? 1 : 0);
  }
  function cerrado(f, l) { return !l.some(function (p) { return ventana(f, p); }); }
  function motivoDia(f) { var b = datosDe(S.dia).bloqueos.filter(function (x) { return !x.agenda && f >= x.desde && f <= x.hasta && x.ini === 0 && x.fin === 1440; })[0]; return b ? (b.motivo || 'Bloqueado') : ''; }
  function total(l) { return l.reduce(function (a, c) { return a + (Number(c.total) || 0); }, 0); }

  /* ── partes comunes ── */
  function ir(f, v) { S.dia = f; if (v) S.vista = v; S.error = ''; repintar(); }
  function guardarVista(v) { S.vista = v; try { localStorage.setItem(CLAVE, v); } catch (e) {} }
  function vista() {
    if (!S.vista) { var g = ''; try { g = localStorage.getItem(CLAVE) || ''; } catch (e) {} S.vista = VISTAS.some(function (x) { return x[0] === g; }) ? g : 'lista'; }
    return S.vista;
  }
  function selector() {
    var w = el('div', 'cal-vistas'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', 'Cómo ver tus citas');
    VISTAS.forEach(function (x) {
      var b = bot('cal-vista' + (vista() === x[0] ? ' on' : ''), x[1], function () { guardarVista(x[0]); P().dejarDeEditar(); P().pintarCitas(); });
      b.setAttribute('aria-pressed', vista() === x[0] ? 'true' : 'false'); w.appendChild(b);
    });
    return w;
  }
  function flecha(dir, aria, fn) {
    var b = bot('cal-flecha', null, fn, aria);
    b.insertAdjacentHTML('beforeend', '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + (dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7') + '"/></svg>');
    return b;
  }
  function cabeza(titulo, sub, mover, nombre) {
    var c = el('div', 'cal-cab'), t = el('div', 'cal-tit'), hoy = P().hoy();
    t.appendChild(el('b', null, titulo)); t.appendChild(el('small', null, sub)); t.setAttribute('aria-live', 'polite');
    c.appendChild(flecha(-1, nombre + ' anterior', function () { ir(mover(-1)); })); c.appendChild(t);
    if (S.dia !== hoy) c.appendChild(bot('b gray cal-hoy', 'Hoy', function () { ir(hoy); }));
    c.appendChild(flecha(1, nombre + ' siguiente', function () { ir(mover(1)); }));
    return c;
  }
  function tira(l, conDia) {
    var w = el('div', 'cal-tira' + (conDia ? '' : ' cal-tira-sem')), hoy = P().hoy();
    semanaDe(S.dia).forEach(function (f) {
      var on = conDia && f === S.dia, n = citasDe(f).length;
      var b = bot('cal-d' + (on ? ' on' : '') + (f === hoy ? ' hoy-d' : '') + (cerrado(f, l) ? ' cerr' : ''), null, function () { ir(f, 'dia'); }, mayus(DIAS[dow(f)]) + ' ' + num(f) + ' de ' + nomMes(f) + ', ' + cuantas(n));
      if (on) b.setAttribute('aria-current', 'date');
      b._dia = f; b.appendChild(el('span', null, DIAS[dow(f)].slice(0, 3))); b.appendChild(el('b', null, num(f)));
      var r = el('i', 'cal-riel'), k = el('i'); k.style.width = Math.round(lleno(f, l) * 100) + '%'; r.appendChild(k); b.appendChild(r);
      w.appendChild(b);
    });
    return w;
  }
  // Horas que se dibujan: del horario más temprano al más tarde, y más si hay una cita fuera de horario
  function rango(fechas, l) {
    var a = 1440, z = 0;
    fechas.forEach(function (f) {
      l.forEach(function (p) { var v = ventana(f, p); if (v) { a = Math.min(a, v[0]); z = Math.max(z, v[1]); } });
      citasDe(f).forEach(function (c) { a = Math.min(a, aMin(c.inicio)); z = Math.max(z, aMin(c.fin)); });
    });
    if (z <= a) { a = 600; z = 1140; }
    return [Math.floor(a / 60) * 60, Math.min(1440, Math.ceil(z / 60) * 60)];
  }
  function regla(r) {
    var g = el('div', 'cal-regla');
    for (var h = r[0]; h <= r[1]; h += 60) { var x = el('div', 'cal-h'); x.style.top = (h - r[0]) / 60 * PX + 'px'; x.appendChild(el('span', null, Math.floor(h / 60) + ':00')); g.appendChild(x); }
    return g;
  }
  function poner(e, r, ini, fin, min) {
    var a = Math.max(ini, r[0]), z = Math.min(fin, r[1]);
    e.style.top = (a - r[0]) / 60 * PX + 'px'; e.style.height = Math.max(min || 0, (z - a) / 60 * PX - 2) + 'px';
    return z > a;
  }
  // Citas que coinciden en la misma agenda (se guardaron "aunque se empalme"): una junto a otra
  function carriles(l) {
    var o = l.map(function (c) { var a = aMin(c.inicio); return { c: c, ini: a, fin: Math.max(aMin(c.fin), a + MIN_ALTO / PX * 60), k: 0, n: 1 }; }).sort(function (x, y) { return x.ini - y.ini; });
    var grupo = [], hasta = -1;
    function cerrar() { var n = grupo.reduce(function (a, x) { return Math.max(a, x.k + 1); }, 1); grupo.forEach(function (x) { x.n = n; }); grupo = []; }
    o.forEach(function (x) {
      if (x.ini >= hasta) { cerrar(); hasta = -1; }
      var k = 0; while (grupo.some(function (y) { return y.k === k && y.fin > x.ini; })) k++;
      x.k = k; grupo.push(x); hasta = Math.max(hasta, x.fin);
    });
    cerrar(); return o;
  }
  function claseEstado(c) { return c.estado === 'Anticipo pendiente' ? ' pend' : c.estado === 'Atendida' || c.estado === 'No asistió' ? ' hecha' : ''; }

  /* ── Día ── */
  function pintarDia(v) {
    var f = S.dia, l = personas([f]), cs = citasDe(f), hoy = P().hoy(), libre = 0;
    var hs = l.map(function (p) { var h = huecos(f, p, l); h.forEach(function (x) { libre += x.fin - x.ini; }); return h; });
    var cerr = cerrado(f, l), mot = motivoDia(f);
    var sub = cuantas(cs.length) + ' · ' + (mot || (cerr ? 'cerrado' : f < hoy ? P().dinero(total(cs)) : libre ? largo(libre) + ' libres' : 'sin huecos'));
    v.appendChild(cabeza(mayus(DIAS[dow(f)]) + ' ' + num(f) + ' de ' + nomMes(f), sub, function (n) { return mas(f, n); }, 'Día'));
    v.appendChild(tira(l, true));
    if (cerr && !cs.length) { v.appendChild(el('div', 'vacio', mot || 'Ese día no abres. Puedes cambiar tu horario en Ajustes.')); return; }
    var r = S.rango = rango([f], l), des = el('div', 'cal-des'), lienzo = el('div', 'cal-lienzo');
    lienzo.style.minWidth = 46 + l.length * (l.length > 1 ? 118 : 0) + 'px';
    if (l.length > 1) {
      var ps = el('div', 'cal-personas'); l.forEach(function (p) { var x = el('div', 'cal-per ' + p.color); x.appendChild(el('i')); x.appendChild(el('span', null, p.nombre)); ps.appendChild(x); }); lienzo.appendChild(ps);
    }
    var cu = el('div', 'cal-cuerpo'); cu.style.height = (r[1] - r[0]) / 60 * PX + 'px'; cu.appendChild(regla(r));
    var cols = el('div', 'cal-cols');
    l.forEach(function (p, i) {
      var col = el('div', 'cal-col'), ven = ventana(f, p); col._dia = f; col._per = p;
      if (p.id !== '*') {
        // Fuera de su horario
        [[r[0], ven ? ven[0] : r[1]], ven ? [ven[1], r[1]] : null].forEach(function (x) { if (x && x[1] > x[0]) { var e = el('div', 'cal-fuera', ven ? null : 'No trabaja'); if (poner(e, r, x[0], x[1])) col.appendChild(e); } });
        externosPer(f, p).forEach(function (x) { var e = el('div', 'cal-bloq', 'Ocupado en tu otro calendario'); if (poner(e, r, x.ini, x.fin)) col.appendChild(e); });
        bloqueosPer(f, p).forEach(function (b) { var t = b.motivo || 'Bloqueado', e = P().puede('bloqueos') ? bot('cal-bloq', t, function () { abrirBloqueo(b, this); }, 'Bloqueo: ' + t + ', de ' + hm(b.ini) + ' a ' + hm(b.fin)) : el('div', 'cal-bloq', t); if (poner(e, r, b.ini, b.fin)) col.appendChild(e); });
      }
      hs[i].forEach(function (h) {
        var agenda = P().puede('citas_agendar') || P().puede('bloqueos'), d = largo(h.fin - h.ini), chico = h.fin - h.ini < 30;
        var e = agenda ? bot('cal-hueco' + (chico ? ' chico' : ''), '+ Libre ' + d, function () { abrirHueco(f, p, h); }, (P().puede('citas_agendar') ? 'Agendar' : 'Bloquear') + ' en el hueco de ' + hm(h.ini) + ' a ' + hm(h.fin) + (p.nombre ? ' con ' + p.nombre : ''))
          : el('div', 'cal-hueco' + (chico ? ' chico' : ''), 'Libre ' + d);
        if (poner(e, r, h.ini, h.fin)) col.appendChild(e);
      });
      carriles(citasPer(f, p, l)).forEach(function (x) {
        var c = x.c, e = bot('cal-cita ' + p.color + claseEstado(c), null, function () { abrirCita(c.folio, this); }, c.nombre + ', ' + c.servicios + ', de ' + c.inicio + ' a ' + c.fin + ', ' + c.estado);
        poner(e, r, aMin(c.inicio), aMin(c.fin), MIN_ALTO); arrastrable(e, c);
        e.style.left = 'calc(' + (x.k / x.n * 100) + '% + 1px)'; e.style.width = 'calc(' + (100 / x.n) + '% - 3px)';
        var alto = parseFloat(e.style.height);
        e.appendChild(el('b', null, alto < 36 ? c.inicio + ' ' + c.nombre : c.nombre));
        if (alto >= 36) e.appendChild(el('span', null, claseEstado(c) === ' hecha' ? c.estado : alto < 52 ? c.inicio + ' ' + c.servicios : c.servicios));
        if (alto >= 52) e.appendChild(el('span', 'fuerte', c.estado === 'Anticipo pendiente' ? 'Falta anticipo' : c.inicio + ' a ' + c.fin));
        col.appendChild(e);
      });
      cols.appendChild(col);
    });
    cu.appendChild(cols);
    if (f === hoy) { var n = ahora(); if (n > r[0] && n < r[1]) { var li = el('div', 'cal-ahora'); li.style.top = (n - r[0]) / 60 * PX + 'px'; cu.appendChild(li); } }
    lienzo.appendChild(cu); des.appendChild(lienzo); v.appendChild(des);
  }

  /* ── Semana ── */
  function pintarSemana(v) {
    var fs = semanaDe(S.dia), l = personas(fs), todas = [], hoy = P().hoy();
    if (S.solo && !l.some(function (p) { return p.id === S.solo; })) S.solo = '';
    var ver = S.solo ? l.filter(function (p) { return p.id === S.solo; }) : l;
    fs.forEach(function (f) { ver.forEach(function (p) { todas = todas.concat(citasPer(f, p, l)); }); });
    var tit = num(fs[0]) + (mesDe(fs[0]) === mesDe(fs[6]) ? '' : ' ' + nomMes(fs[0]).slice(0, 3)) + ' al ' + num(fs[6]) + ' de ' + (mesDe(fs[0]) === mesDe(fs[6]) ? nomMes(fs[6]) : nomMes(fs[6]).slice(0, 3));
    v.appendChild(cabeza(tit, cuantas(todas.length) + ' · ' + P().dinero(total(todas)), function (n) { return mas(S.dia, n * 7); }, 'Semana'));
    if (l.length > 1) {
      var fi = el('div', 'cal-filtro');
      [{ id: '', nombre: 'Todas', color: '' }].concat(l).forEach(function (p) {
        var b = bot('cal-per ' + p.color + (S.solo === p.id ? ' on' : ''), null, function () { S.solo = p.id; repintar(); }); b.setAttribute('aria-pressed', S.solo === p.id ? 'true' : 'false');
        if (p.color) b.appendChild(el('i')); b.appendChild(el('span', null, p.nombre)); fi.appendChild(b);
      });
      v.appendChild(fi);
    }
    v.appendChild(tira(l, false));
    var r = S.rango = rango(fs, l), cu = el('div', 'cal-cuerpo'); cu.style.height = (r[1] - r[0]) / 60 * PX + 'px'; cu.appendChild(regla(r));
    var cols = el('div', 'cal-cols cal-sem');
    fs.forEach(function (f) {
      var cerr = cerrado(f, l), mot = motivoDia(f), n = 0;
      var col = bot('cal-col' + (f === hoy ? ' es-hoy' : '') + (cerr || mot ? ' cerr' : ''), null, function () { ir(f, 'dia'); });
      col._dia = f; col._per = null;
      ver.forEach(function (p, i) {
        carriles(citasPer(f, p, l)).forEach(function (x) {
          var e = el('span', 'cal-mini ' + p.color + claseEstado(x.c), ver.length === 1 && x.n === 1 ? x.c.nombre.split(' ')[0] : ''); n++;
          poner(e, r, aMin(x.c.inicio), aMin(x.c.fin), 10); arrastrable(e, x.c);
          var w = 100 / ver.length / x.n; e.style.left = 'calc(' + (i * 100 / ver.length + x.k * w) + '% + 1px)'; e.style.width = 'calc(' + w + '% - 2px)';
          col.appendChild(e);
        });
      });
      if ((cerr || mot) && !n) col.appendChild(el('span', 'cal-cerr', mot || 'Cerrado'));
      col.setAttribute('aria-label', 'Ver ' + DIAS[dow(f)] + ' ' + num(f) + ', ' + cuantas(n)); cols.appendChild(col);
    });
    cu.appendChild(cols); v.appendChild(cu);
  }

  /* ── Mes ── */
  function pintarMes(v) {
    var m = mesDe(S.dia), ini = lunes(m + '-01'), hoy = P().hoy(), todas = [], fs = [];
    for (var i = 0; i < 42; i++) { var f0 = mas(ini, i); if (i >= 35 && mesDe(f0) !== m && i % 7 === 0) break; fs.push(f0); }
    var l = personas(fs);
    fs.forEach(function (f) { if (mesDe(f) === m) todas = todas.concat(citasDe(f)); });
    v.appendChild(cabeza(mayus(nomMes(S.dia)) + ' ' + m.slice(0, 4), cuantas(todas.length) + ' · ' + P().dinero(total(todas)), function (n) { return masMes(S.dia, n); }, 'Mes'));
    var g = el('div', 'cal-mes');
    ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].forEach(function (x) { g.appendChild(el('span', 'cal-dn', x)); });
    fs.forEach(function (f) {
      if (mesDe(f) !== m) { g.appendChild(el('span')); return; }
      var n = citasDe(f).length, mot = motivoDia(f), cerr = cerrado(f, l) || mot, q = lleno(f, l), niv = !n ? 0 : q < .25 ? 1 : q < .5 ? 2 : q < .75 ? 3 : 4;
      var b = bot('cal-md n' + niv + (cerr && !n ? ' cerr' : '') + (f === S.dia ? ' on' : '') + (f === hoy ? ' hoy-d' : ''), null, function () { ir(f); }, num(f) + ' de ' + nomMes(f) + ', ' + cuantas(n) + (cerr ? ', ' + (mot || 'cerrado') : ''));
      b.setAttribute('aria-pressed', f === S.dia ? 'true' : 'false');
      b.appendChild(el('b', null, num(f))); b.appendChild(el('span', null, n ? cuantas(n) : mot ? mot : cerr ? '' : 'libre')); g.appendChild(b);
    });
    v.appendChild(g);
    var cab = el('div', 'cal-dsel'); cab.appendChild(el('b', null, mayus(DIAS[dow(S.dia)]) + ' ' + num(S.dia))); cab.appendChild(bot('b', 'Ver el día', function () { ir(S.dia, 'dia'); })); v.appendChild(cab);
    var cs = citasDe(S.dia);
    if (!cs.length) v.appendChild(el('div', 'muted', motivoDia(S.dia) || (cerrado(S.dia, l) ? 'Cerrado.' : 'No hay citas ese día.')));
    cs.forEach(function (c) {
      var b = bot('cal-fila ' + deQuien(l, c.agenda).color + claseEstado(c), null, function () { abrirCita(c.folio, this); });
      b.appendChild(el('b', null, c.inicio)); b.appendChild(el('i')); b.appendChild(el('span', null, c.nombre + ' · ' + c.servicios)); v.appendChild(b);
    });
  }

  /* ── pintar ── */
  function montar() {
    if (!S.dia) S.dia = P().hoy();
    caja = el('div', 'cal'); repintar(); return caja;
  }
  function repintar() {
    if (!caja) return;
    soltar();
    var des = caja.querySelector('.cal-des'), x = des ? des.scrollLeft : 0;
    caja.textContent = '';
    if (!datosDe(S.dia)) {
      if (S.error) {
        var k = el('div', 'vacio', S.error), b = bot('b', 'Reintentar', function () { S.error = ''; repintar(); }); b.style.marginTop = '12px';
        k.appendChild(el('br')); k.appendChild(b); caja.appendChild(k); return;
      }
      caja.appendChild(el('div', 'vacio', 'Cargando tu calendario…')); cargar(S.dia); return;
    }
    if (S.error) {
      var no = el('div', 'cal-aviso'); no.appendChild(el('span', null, 'No se pudo actualizar. Puede que falten cambios.'));
      no.appendChild(bot('b', 'Reintentar', function () { S.error = ''; repintar(); })); caja.appendChild(no);
    } else cargar(S.dia);
    ({ dia: pintarDia, semana: pintarSemana, mes: pintarMes }[vista()] || pintarDia)(caja);
    var pie = el('div', 'cal-pie'), tactil = window.matchMedia && matchMedia('(pointer:coarse)').matches;
    if (caja.querySelector('.mueve')) pie.appendChild(el('span', null, tactil ? 'Deja el dedo sobre una cita para moverla.' : 'Arrastra una cita para moverla.'));
    if (P().puede('ajustes')) pie.appendChild(bot('b gray', '🎨 Cambiar colores', abrirTemas));
    if (pie.firstChild) caja.appendChild(pie);
    des = caja.querySelector('.cal-des'); if (des) des.scrollLeft = x;
  }

  /* ── colores del calendario: los elige el negocio y se ven igual en todos sus aparatos ── */
  var TEMAS = [['neutro', 'Neutro'], ['arena', 'Arena'], ['azul', 'Azul'], ['verde', 'Verde'], ['lila', 'Lila'], ['marca', 'Los de mi marca']];
  function tema() { var t = (P().datos() || {}).calTema; return TEMAS.some(function (x) { return x[0] === t; }) ? t : 'marca'; }
  function aplicarTema() { document.body.setAttribute('data-cal', tema()); }
  function temas() {
    var w = el('div', 'cal-temas'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', 'Colores del calendario');
    function marcar() { Array.prototype.forEach.call(document.querySelectorAll('.cal-tema'), function (b) { var on = b.getAttribute('data-t') === tema(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
    TEMAS.forEach(function (x) {
      var b = bot('cal-tema' + (tema() === x[0] ? ' on' : ''), null, function () {
        var d = P().datos(), antes = tema(); if (antes === x[0]) return;
        // Se ve al instante; si no se pudo guardar, regresa al anterior
        d.calTema = x[0]; aplicarTema(); marcar();
        P().api('adminCalTema', x[0]).then(function () { P().aviso('Colores guardados'); }).catch(function (e) { if (P().datos().calTema === x[0]) { P().datos().calTema = antes; aplicarTema(); marcar(); } P().fallo(e); });
      });
      b.setAttribute('data-t', x[0]); b.setAttribute('aria-pressed', tema() === x[0] ? 'true' : 'false');
      b.appendChild(el('i')); b.appendChild(el('span', null, x[1])); w.appendChild(b);
    });
    return w;
  }
  function tarjetaTemas() {
    var k = el('div', 'card'); k.appendChild(el('div', 'est-t', 'Colores del calendario'));
    k.appendChild(el('div', 'muted', 'Solo cambia el calendario de tu panel. Tu página de reservas se queda con los colores de tu marca.'));
    k.appendChild(temas()); return k;
  }
  function abrirTemas() { S.foco = document.activeElement; S.hoja = { titulo: 'Colores del calendario', texto: 'Se guardan al tocarlos y los ve todo tu equipo.', temas: true }; pintarHoja(); }

  /* ── hoja que sube desde abajo: una cita o un hueco para agendar ── */
  function abrirCita(folio, desdeBoton) { S.foco = desdeBoton || null; S.hoja = { folio: folio }; P().dejarDeEditar(); pintarHoja(); }
  function abrirHueco(f, p, h) {
    var dur = h.fin - h.ini, ag = P().agendas().filter(function (a) { return a.id === p.id; })[0], suyos = (ag && ag.servicios) || [];
    var caben = P().datos().servicios.filter(function (s) { return s.activo && s.dur <= dur && (!suyos.length || suyos.indexOf(s.id) >= 0); }).map(function (s) { return s.id; });
    S.foco = document.activeElement;
    S.hoja = { titulo: 'Libre de ' + hm(h.ini) + ' a ' + hm(h.fin), texto: mayus(DIAS[dow(f)]) + ' ' + num(f) + ' de ' + nomMes(f) + (p.nombre ? ' con ' + p.nombre : ''), hueco: { fecha: f, hora: hm(h.ini), agenda: ag ? ag.id : '', servicios: caben }, libre: { f: f, p: p, ini: h.ini, fin: h.fin }, bloquear: !P().puede('citas_agendar') };
    pintarHoja();
  }
  function abrirBloqueo(b, desdeBoton) {
    var ag = P().agendas().filter(function (a) { return a.id === b.agenda; })[0];
    S.foco = desdeBoton || null;
    S.hoja = { titulo: b.motivo || 'Bloqueado', bloqueo: b, texto: (b.desde === b.hasta ? diaLargo(b.desde) : 'Del ' + num(b.desde) + ' de ' + nomMes(b.desde) + ' al ' + num(b.hasta) + ' de ' + nomMes(b.hasta)) + ' · ' +
      (b.ini === 0 && b.fin === 1440 ? 'todo el día' : hm(b.ini) + ' a ' + hm(b.fin)) + (P().agendas().length ? ' · ' + (ag ? 'solo ' + ag.nombre : 'todo el negocio') : '') };
    pintarHoja();
  }
  function diaLargo(f) { return mayus(DIAS[dow(f)]) + ' ' + num(f) + ' de ' + nomMes(f); }
  function cita(folio) { return P().citasTodas().filter(function (c) { return c.folio === folio; })[0]; }
  function pintarHoja() {
    var v = document.getElementById('hojaCal'); if (v) v.remove();
    var h = S.hoja; if (!h) return;
    var c = h.folio ? cita(h.folio) : null;
    if (h.folio && !c) { S.hoja = null; document.body.classList.remove('con-hoja'); return; }
    var fondo = el('div', 'cal-hoja'); fondo.id = 'hojaCal';
    fondo.addEventListener('click', function (e) { if (e.target === fondo) cerrar(); });
    var k = el('div', 'cal-hoja-c'); k.setAttribute('role', 'dialog'); k.setAttribute('aria-modal', 'true'); k.tabIndex = -1;
    var cab = el('div', 'cal-hoja-cab'), t = el('div'), solo = c && !h.mover;
    t.appendChild(el('b', null, solo ? c.etiqueta : h.titulo)); if (!solo) t.appendChild(el('div', 'muted', h.texto));
    k.setAttribute('aria-label', solo ? 'Cita de ' + c.nombre : h.titulo);
    cab.appendChild(t); cab.appendChild(bot('b gray', 'Cerrar', cerrar)); k.appendChild(cab);
    if (h.mover) hojaMover(k, c, h.mover);
    else if (c && P().editando() === c.folio) k.appendChild(P().formEditar(c));
    else if (c) {
      var tar = P().tarjetaCita(c), acts = tar.querySelector('.acts');
      if (acts && movible(c)) acts.insertBefore(bot('b', 'Mover', function () { abrirMover(c, null); }), acts.children[1] || null);
      k.appendChild(tar);
    }
    else if (h.movida) hojaMovida(k, h.movida);
    else if (h.temas) k.appendChild(temas());
    else if (h.bloqueo) hojaBloqueo(k, h.bloqueo);
    else hojaHueco(k, h);
    fondo.appendChild(k); document.body.appendChild(fondo); document.body.classList.add('con-hoja'); k.focus();
  }
  function entrada(tipo, valor, paso) { var i = el('input'); i.type = tipo; if (paso) i.step = paso; i.value = valor; return i; }

  /* ── hueco libre: agendar o bloquear ese tiempo ── */
  function hojaHueco(k, h) {
    if (P().puede('citas_agendar') && P().puede('bloqueos')) {
      var w = el('div', 'cal-vistas cal-dos'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', 'Qué hacer con este hueco');
      [['Agendar cita', false], ['Bloquear', true]].forEach(function (x) { var b = bot('cal-vista' + (h.bloquear === x[1] ? ' on' : ''), x[0], function () { if (h.bloquear !== x[1]) { h.bloquear = x[1]; pintarHoja(); } }); b.setAttribute('aria-pressed', h.bloquear === x[1] ? 'true' : 'false'); w.appendChild(b); });
      k.appendChild(w);
    }
    if (h.bloquear) formBloquear(k, h.libre);
    else if (!h.hueco.servicios.length) k.appendChild(el('div', 'vacio', 'Ninguno de tus servicios cabe en este hueco.'));
    else k.appendChild(P().formNueva(h.hueco));
  }
  function formBloquear(k, g) {
    var ags = P().agendas(), de = entrada('time', hm(g.ini), 300), a = entrada('time', hm(Math.min(g.fin, g.ini + 60)), 300);
    var todo = el('input'), sw = el('label', 'sw'), horas = el('div', 'g2'), mot = entrada('text', ''), quien = null;
    k.appendChild(el('div', 'muted', 'Ese tiempo deja de ofrecerse en tu página de reservas.'));
    todo.type = 'checkbox'; sw.appendChild(todo); sw.appendChild(document.createTextNode('Todo el día')); k.appendChild(sw);
    horas.appendChild(P().campo('De', de)); horas.appendChild(P().campo('A', a)); horas.style.marginTop = '8px'; k.appendChild(horas);
    mot.maxLength = 60; mot.placeholder = 'Ej. comida, curso, día personal (opcional)'; var wm = P().campo('Motivo', mot); wm.style.marginTop = '10px'; k.appendChild(wm);
    if (ags.length) { quien = P().selectAgenda(g.p.id, 'Todo el negocio'); var wq = P().campo('¿Para quién?', quien); wq.style.marginTop = '10px'; k.appendChild(wq); }
    var nota = el('div', 'cal-nota'); nota.setAttribute('role', 'status'); k.appendChild(nota);
    function revisar() {
      horas.classList.toggle('oculto', todo.checked);
      var i = todo.checked ? 0 : aMin(de.value || '0:0'), z = todo.checked ? 1440 : aMin(a.value || '0:0'), l = personas([g.f]);
      var n = citasDe(g.f).filter(function (c) { return (!quien || quien.value === 'principal' || deQuien(l, c.agenda).id === quien.value) && c.estado !== 'Atendida' && c.estado !== 'No asistió' && aMin(c.inicio) < z && aMin(c.fin) > i; }).length;
      nota.textContent = n ? 'Ahí ya tienes ' + cuantas(n) + '. No se ' + (n === 1 ? 'cancela' : 'cancelan') + ': muévela' + (n === 1 ? '' : 's') + ' o avísale' + (n === 1 ? '' : 's') + ' tú.' : '';
    }
    [todo, de, a, quien].forEach(function (x) { if (x) { x.addEventListener('change', revisar); x.addEventListener('input', revisar); } }); revisar();
    var acts = el('div', 'acts'), b = bot('b fill', 'Bloquear', function () {
      b.disabled = true; b.textContent = 'Guardando…';
      P().api('adminBloquear', { desde: g.f, hasta: g.f, todoElDia: todo.checked, de: de.value, a: a.value, motivo: mot.value, agenda: quien ? quien.value : 'principal' })
        .then(function (d) { P().pintar(d); P().aviso('Listo, ese tiempo quedó bloqueado'); })
        .catch(function (e) { b.disabled = false; b.textContent = 'Bloquear'; P().fallo(e); });
    });
    acts.appendChild(b); k.appendChild(acts);
  }
  function hojaBloqueo(k, b) {
    k.appendChild(el('div', 'muted', b.desde === b.hasta ? 'Si lo quitas, ese tiempo vuelve a quedar libre en tu página.' : 'Si lo quitas, se libera en todos esos días, no solo en este.'));
    var acts = el('div', 'acts'), q = bot('b fill', 'Quitar bloqueo', function () {
      q.disabled = true; q.textContent = 'Quitando…';
      P().api('adminQuitarBloqueo', b.id).then(function (d) { P().pintar(d); P().aviso('Bloqueo quitado'); })
        .catch(function (e) { q.disabled = false; q.textContent = 'Quitar bloqueo'; P().fallo(e); });
    });
    acts.appendChild(q); acts.appendChild(bot('b gray', 'Dejarlo', cerrar)); k.appendChild(acts);
  }

  /* ── mover una cita: siempre se pregunta antes de cambiar ── */
  function movible(c) { return P().puede('citas_modificar') && (c.estado === 'Confirmada' || c.estado === 'Anticipo pendiente') && c.fecha >= P().hoy(); }
  // Qué estorba en el lugar nuevo (lo mismo que revisa el servidor, más lo ocupado en su otro calendario)
  function estorbos(c, f, idPer, ini) {
    var r = datosDe(S.dia); if (!r || f < r.desde || f > r.hasta) return [];
    var l = personas([f]), p = l.filter(function (x) { return x.id === idPer; })[0], fin = ini + aMin(c.fin) - aMin(c.inicio), o = [];
    if (!p) return [];
    function choca(x) { return x.ini < fin && x.fin > ini; }
    citasPer(f, p, l).forEach(function (x) { if (x.folio !== c.folio && aMin(x.inicio) < fin && aMin(x.fin) > ini) o.push('Se empalma con ' + x.nombre + ' (' + x.inicio + ' a ' + x.fin + ')'); });
    bloqueosPer(f, p).filter(choca).slice(0, 1).forEach(function (b) { o.push('Ese rato está bloqueado' + (b.motivo ? ' (' + b.motivo + ')' : '')); });
    var v = ventana(f, p); if (!v || ini < v[0] || fin > v[1]) o.push((p.nombre || 'Tu negocio') + (p.nombre ? ' no trabaja' : ' no abre') + ' a esa hora');
    if (externosPer(f, p).some(choca)) o.push('Tienes algo a esa hora en tu otro calendario');
    return o;
  }
  function abrirMover(c, a) {
    var id = deQuien(personas([c.fecha]), c.agenda).id;
    if (!a) { S.foco = S.foco || document.activeElement; a = { f: c.fecha, ini: aMin(c.inicio), p: id }; }
    P().dejarDeEditar();
    S.hoja = { folio: c.folio, mover: a, titulo: 'Mover la cita de ' + c.nombre, texto: c.servicios };
    pintarHoja();
  }
  function hojaMover(k, c, a) {
    var ags = P().agendas(), dur = aMin(c.fin) - aMin(c.inicio);
    var antes = el('div', 'cal-antes'); antes.appendChild(el('span', 'muted', 'Está en')); antes.appendChild(el('b', null, diaLargo(c.fecha) + ', ' + c.inicio + (ags.length ? ' con ' + (P().nombreAgenda(c.agenda) || 'otra agenda') : ''))); k.appendChild(antes);
    var dia = entrada('date', a.f), hora = entrada('time', hm(a.ini), 300), con = null; dia.min = P().hoy();
    k.appendChild(el('div', 'lbl', 'Pasa a'));
    var g = el('div', 'g2'); g.appendChild(P().campo('Día', dia)); g.appendChild(P().campo('Hora', hora)); k.appendChild(g);
    if (ags.length) {
      con = el('select'); ags.forEach(function (x) { var o = el('option', null, x.nombre); o.value = x.id; con.appendChild(o); });
      con.value = ags.some(function (x) { return x.id === a.p; }) ? a.p : ags[0].id;
      var w = P().campo('Con', con); w.style.marginTop = '10px'; k.appendChild(w);
    }
    var nota = el('div', 'cal-nota'); nota.setAttribute('role', 'status'); k.appendChild(nota);
    if (c.grupo) k.appendChild(el('div', 'muted', 'Esta cita va junto con otra de la misma clienta. Solo se mueve esta parte.'));
    var forzar = false, acts = el('div', 'acts'), b = bot('b fill', 'Mover cita', mover);
    function revisar(ojo) {
      var igual = dia.value === c.fecha && hora.value === c.inicio && (!con || con.value === c.agenda), listo = dia.value && hora.value;
      var o = typeof ojo === 'string' ? [ojo] : listo && !igual ? estorbos(c, dia.value, con ? con.value : 'principal', aMin(hora.value)) : [];
      forzar = o.length > 0; nota.classList.toggle('mal', forzar);
      nota.textContent = forzar ? o.join('. ') + (typeof ojo === 'string' ? '' : '.') : igual ? 'Elige otro día' + (con ? ', otra hora u otra persona.' : ' u otra hora.') : listo ? 'Termina a las ' + hm(aMin(hora.value) + dur) + '.' : '';
      b.disabled = igual || !listo; b.textContent = forzar ? 'Mover de todos modos' : 'Mover cita';
    }
    [dia, hora, con].forEach(function (x) { if (x) { x.addEventListener('input', revisar); x.addEventListener('change', revisar); } });
    function mover() {
      var f = dia.value, h = hora.value, p = con ? con.value : ''; b.disabled = true; b.textContent = 'Moviendo…';
      P().api('adminMoverCita', c.folio, { fecha: f, hora: h, agenda: p, forzar: forzar, antes: { fecha: c.fecha, hora: c.inicio, agenda: c.agenda } }).then(function (d) {
        var n = (d.citas || []).filter(function (x) { return x.folio === c.folio; })[0], foco = S.foco;
        if (S.dia !== f) S.dia = f;
        P().pintar(d);
        if (!n || !n.tel || (n.fecha === c.fecha && n.inicio === c.inicio)) { P().aviso('Listo, la cita quedó movida'); return; }
        S.foco = foco; S.hoja = { titulo: 'Cita movida', texto: diaLargo(n.fecha) + ', ' + n.inicio + (ags.length ? ' con ' + P().nombreAgenda(n.agenda) : ''), movida: n }; pintarHoja();
      }).catch(function (e) { var m = (e && e.message) || ''; if (/Mover de todos modos/.test(m)) revisar(m); else { revisar(); P().fallo(e); } });
    }
    acts.appendChild(b); acts.appendChild(bot('b gray', 'Dejarla igual', cerrar)); k.appendChild(acts); revisar();
  }
  function hojaMovida(k, c) {
    var primer = String(c.nombre || '').split(' ')[0], url = (P().datos() || {}).url;
    var m = 'Hola ' + primer + ', te escribimos de ' + P().negocio() + '.\n\nTu cita de ' + c.servicios + ' cambió de horario:\n📅 ' + diaLargo(c.fecha) + '\n🕒 ' + c.inicio + '\n\nSi no te queda bien, respóndenos por aquí y buscamos otro horario.';
    k.appendChild(el('div', 'muted', '¿Le avisas? Se abre WhatsApp con el mensaje listo, solo le das enviar.'));
    k.appendChild(el('div', 'cal-msg', m));
    var acts = el('div', 'acts'), w = el('a', 'b fill', 'Avisar por WhatsApp'); w.href = 'https://wa.me/52' + c.tel + '?text=' + encodeURIComponent(m); w.target = '_blank'; w.rel = 'noopener';
    w.addEventListener('click', function () { setTimeout(cerrar, 300); }); acts.appendChild(w); acts.appendChild(bot('b gray', 'No avisar', cerrar)); k.appendChild(acts);
  }

  /* ── arrastrar: con el mouse de inmediato; con el dedo, dejándolo un momento sobre la cita (así no estorba al deslizar la página) ── */
  var A = null, PASO = 15, ESPERA = 350;
  function arrastrable(e, c) {
    if (!movible(c)) return;
    e.classList.add('mueve');
    e.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'touch' || ev.button !== 0 || A) return;
      var x0 = ev.clientX, y0 = ev.clientY, ya = false;
      function mv(q) { if (!A) { if (ya || Math.abs(q.clientX - x0) + Math.abs(q.clientY - y0) < 6) return; ya = true; levantar(e, c, y0); } q.preventDefault(); llevar(q.clientX, q.clientY); }
      function fin(q) { fuera(); if (ya) { sinClic(); dejar(q.type === 'pointerup'); } }
      function fuera() { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', fin); window.removeEventListener('pointercancel', fin); }
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', fin); window.addEventListener('pointercancel', fin);
    });
    var reloj = 0, t0 = null;
    function parar() { clearTimeout(reloj); reloj = 0; }
    e.addEventListener('touchstart', function (ev) {
      parar(); if (ev.touches.length !== 1) { soltar(); return; }
      t0 = ev.touches[0]; var y0 = t0.clientY, x0 = t0.clientX;
      reloj = setTimeout(function () { reloj = 0; if (A || S.hoja || !document.contains(e)) return; levantar(e, c, y0); llevar(x0, y0); try { navigator.vibrate(12); } catch (x) {} }, ESPERA);
    }, { passive: true });
    e.addEventListener('touchmove', function (ev) {
      var t = ev.touches[0];
      if (A && A.e === e) { if (ev.cancelable) ev.preventDefault(); llevar(t.clientX, t.clientY); }
      else if (reloj && Math.abs(t.clientX - t0.clientX) + Math.abs(t.clientY - t0.clientY) > 10) parar();
    }, { passive: false });
    e.addEventListener('touchend', function (ev) { parar(); if (A && A.e === e) { if (ev.cancelable) ev.preventDefault(); sinClic(); dejar(true); } });
    e.addEventListener('touchcancel', function () { parar(); if (A && A.e === e) soltar(); });
    e.addEventListener('contextmenu', function (ev) { if (reloj || A) ev.preventDefault(); });
    e.addEventListener('dragstart', function (ev) { ev.preventDefault(); });
  }
  // El toque que termina de arrastrar no debe abrir la cita ni el día
  function sinClic() { function no(ev) { ev.stopPropagation(); ev.preventDefault(); } window.addEventListener('click', no, true); setTimeout(function () { window.removeEventListener('click', no, true); }, 80); }
  function levantar(e, c, y) {
    var p = deQuien(personas([c.fecha]), c.agenda);
    A = { e: e, c: c, p: p, dy: y - e.getBoundingClientRect().top, dur: aMin(c.fin) - aMin(c.inicio), a: null, fan: el('div', 'cal-fantasma ' + p.color), guia: el('div', 'cal-guia'), x: 0, y: 0, d: null };
    A.guia.setAttribute('role', 'status'); document.body.appendChild(A.guia); document.body.classList.add('cal-arrastra'); e.classList.add('va');
    A.cuadro = requestAnimationFrame(rodar);
  }
  // Cerca de las orillas la página (o las columnas) se deslizan solas
  function rodar() {
    if (!A) return;
    if (!document.contains(A.e)) { soltar(); return; }
    var alto = window.innerHeight, ti = caja.querySelector('.cal-tira'), cu = caja.querySelector('.cal-cuerpo'), dy = A.y < 90 ? -9 : A.y > alto - 110 ? 9 : 0, des = caja.querySelector('.cal-des'), dx = 0;
    // Se detiene al llegar a los días (arriba) o al final de las horas (abajo), para no salirse del calendario
    if ((dy < 0 && ti && ti.getBoundingClientRect().top > 110) || (dy > 0 && cu && cu.getBoundingClientRect().bottom < A.y)) dy = 0;
    if (des) { var q = des.getBoundingClientRect(); dx = A.x > q.right - 34 ? 7 : A.x < q.left + 34 ? -7 : 0; }
    if (A.y && (dy || dx)) { window.scrollBy(0, dy); if (dx) des.scrollLeft += dx; llevar(A.x, A.y); }
    A.cuadro = requestAnimationFrame(rodar);
  }
  function llevar(x, y) {
    if (!A) return; A.x = x; A.y = y;
    var c = A.c, hoy = P().hoy(), a = null, dia = null, en = document.elementFromPoint(x, y); en = en && en.closest ? en.closest('.cal-d') : null;
    if (en && en._dia) { dia = en; if (en._dia >= hoy) a = { f: en._dia, ini: aMin(c.inicio), p: A.p.id }; }
    else {
      var cu = caja.querySelector('.cal-cuerpo'), q = cu && cu.getBoundingClientRect(), r = S.rango;
      if (q && y > q.top - 30 && y < q.bottom + 30) Array.prototype.some.call(cu.querySelectorAll('.cal-col'), function (col) {
        var k = col.getBoundingClientRect(); if (x < k.left - 2 || x > k.right + 2) return false;
        var p = col._per || A.p; if (col._dia < hoy || p.id === '*') return true;
        var ini = Math.round((r[0] + (y - A.dy - q.top) / PX * 60) / PASO) * PASO, min = r[0];
        if (col._dia === hoy) min = Math.max(min, Math.floor(ahora() / PASO) * PASO);
        ini = Math.max(min, Math.min(ini, r[1] - A.dur)); if (ini + A.dur > 1440) return true;
        a = { f: col._dia, ini: ini, p: p.id }; A.col = col; return true;
      });
    }
    if (A.d && A.d !== dia) A.d.classList.remove('aqui'); A.d = dia; if (dia && a) dia.classList.add('aqui');
    if (a && a.f === c.fecha && a.ini === aMin(c.inicio) && a.p === A.p.id) a = null, A.igual = true; else A.igual = false;
    var firma = a ? a.f + a.ini + a.p + !!dia : (A.igual ? '=' : '-'); if (firma === A.firma) return; A.firma = firma; A.a = a;
    var mal = a ? estorbos(c, a.f, a.p, a.ini) : [];
    if (a && !dia) {
      poner(A.fan, S.rango, a.ini, a.ini + A.dur, MIN_ALTO); A.fan.textContent = ''; A.fan.appendChild(el('b', null, hm(a.ini))); if (A.dur >= 40) A.fan.appendChild(el('span', null, c.nombre));
      A.fan.classList.toggle('mal', mal.length > 0); if (A.fan.parentNode !== A.col) A.col.appendChild(A.fan);
    } else if (A.fan.parentNode) A.fan.remove();
    var ags = P().agendas(), quien = a && ags.length > 1 ? ' con ' + P().nombreAgenda(a.p) : '';
    A.guia.classList.toggle('mal', mal.length > 0); A.guia.textContent = '';
    A.guia.appendChild(el('b', null, a ? mayus(DIAS[dow(a.f)]) + ' ' + num(a.f) + ', ' + hm(a.ini) + quien : A.igual ? 'Está aquí' : 'Aquí no se puede'));
    A.guia.appendChild(el('span', null, mal[0] || (a ? 'Suelta para moverla aquí' : 'Suelta para dejarla igual')));
  }
  function dejar(ok) { if (!A) return; var c = A.c, a = ok ? A.a : null, e = A.e; soltar(); if (a) { S.foco = e; abrirMover(c, a); } }
  function soltar() {
    if (!A) return; var x = A; A = null; cancelAnimationFrame(x.cuadro); x.fan.remove(); x.guia.remove(); x.e.classList.remove('va'); if (x.d) x.d.classList.remove('aqui'); document.body.classList.remove('cal-arrastra');
  }
  function cerrar() {
    var v = document.getElementById('hojaCal'); if (v) v.remove();
    document.body.classList.remove('con-hoja');
    if (!S.hoja) return;
    S.hoja = null; P().dejarDeEditar();
    if (S.foco && document.contains(S.foco)) S.foco.focus(); S.foco = null;
  }
  document.addEventListener('keydown', function (e) {
    if (A) { if (e.key === 'Escape') soltar(); return; }
    if (!S.hoja) return;
    if (e.key === 'Escape') { cerrar(); return; }
    if (e.key !== 'Tab') return;
    // El teclado se queda dentro de la hoja mientras está abierta
    var k = document.querySelector('.cal-hoja-c'), l = Array.prototype.filter.call(k.querySelectorAll('a[href],button,input,select,textarea'), function (x) { return !x.disabled && x.offsetParent; });
    if (!l.length) return;
    if (e.shiftKey && (document.activeElement === l[0] || document.activeElement === k)) { e.preventDefault(); l[l.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === l[l.length - 1]) { e.preventDefault(); l[0].focus(); }
  });
  // La línea de "ahora" y los huecos de hoy avanzan solos
  setInterval(function () { if (caja && document.contains(caja) && !S.hoja && !A && document.visibilityState === 'visible' && vista() === 'dia' && S.dia === P().hoy()) repintar(); }, 60000);

  window.VXCal = {
    vista: vista, selector: selector, montar: montar, cerrar: cerrar, repintarHoja: pintarHoja,
    hojaAbierta: function () { return !!(S.hoja || A); },
    // Algo cambió en el panel (cita nueva, bloqueo, horario…): se vuelve a pedir y se cierra la hoja
    datosNuevos: function () { S.turno++; ponerAlDia(); S.pidiendo = {}; S.error = ''; soltar(); cerrar(); aplicarTema(); },
    tarjetaTemas: tarjetaTemas,
    citas: function () { var o = [], ya = {}; Object.keys(S.datos).forEach(function (m) { S.datos[m].citas.forEach(function (c) { if (!ya[c.folio]) { ya[c.folio] = 1; o.push(c); } }); }); return o; }
  };
})();
