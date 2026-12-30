/* FINANCE OS · cloud.js — cuenta, guardado en la nube, importador y arranque. */
(function (root) {
  'use strict';
  var doc = root.document, N = root.FOSNotion, FOS = root.FOS, U = FOS.ui, esc = U.esc;
  var URL_ = 'https://nnmzlcmjuqwyuxvqtxxs.supabase.co', KEY = 'sb_publishable_r2GH2wdYbXTR62N123eAEw_Ji_4fCuw';
  var sb = root.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  var user = null, view = 'login', aviso = '', recuperando = false, started = false;

  // ---------- cliente con la misma forma que espera la app
  function uuid(id) { id = String(id).replace(/-/g, ''); return [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join('-'); }
  function hex(id) { return String(id).replace(/-/g, ''); }
  function fail(e) {
    var st = e && (e.status || +e.code), msg = (e && e.message) || '';
    var net = !root.navigator.onLine || /fetch|network|load failed/i.test(msg);
    throw { code: net ? 'server_unavailable' : (st === 401 || /jwt/i.test(msg)) ? 'needs_reauth' : st === 429 ? 'rate_limited' : 'tool_error', message: msg, retryable: net };
  }
  function row(r) {
    return Object.assign({ 'userDefined:ID': r.num }, r.props, { url: N.urlOf(hex(r.id)), createdTime: r.creado, Creado: r.creado, Editado: r.editado });
  }
  var client = {
    callTool: function (server, tool, input) {
      if (!user) return Promise.reject({ code: 'needs_reauth', message: '' });
      if (tool === N.CFG.tools.query) {
        var d = input.data, from = +(d.start_cursor || 0), size = 500;
        return sb.from('registros').select('id,num,props,creado,editado').eq('tipo', d.view_url).order('editado', { ascending: false }).order('id').range(from, from + size - 1)
          .then(function (r) { if (r.error) fail(r.error); var full = r.data.length === size; return { results: r.data.map(row), has_more: full, next_cursor: full ? String(from + size) : null }; }, fail);
      }
      if (tool === N.CFG.tools.create) {
        var rows = input.pages.map(function (p) { return { tipo: input.parent.data_source_id, props: p.content ? Object.assign({ contenido: p.content }, p.properties) : p.properties }; });
        return sb.from('registros').insert(rows).select('id').then(function (r) { if (r.error) fail(r.error); return { pages: r.data.map(function (x) { return { url: N.urlOf(hex(x.id)) }; }) }; }, fail);
      }
      if (tool === N.CFG.tools.update) {
        return sb.rpc('actualizar_registro', { p_id: uuid(input.page_id), p_props: input.properties })
          .then(function (r) { if (r.error) fail(r.error); if (!r.data) throw { code: 'tool_error', message: 'Ese registro ya no existe.' }; return { ok: true }; }, fail);
      }
      return Promise.reject({ code: 'tool_error', message: 'Operación desconocida' });
    }
  };

  // ---------- importar el respaldo JSON de la versión anterior
  function yn(b) { return b ? '__YES__' : '__NO__'; }
  function link(id) { return id ? [N.urlOf(id)] : []; }
  function date(o, name, v) { if (v) { o['date:' + name + ':start'] = v; o['date:' + name + ':is_datetime'] = String(v).length > 10 ? 1 : 0; } return o; }
  var INV = {
    cat: function (c) { return { 'Nombre': c.nombre, 'Ícono': c.icono, 'Tipo': c.tipo, 'Esencial': yn(c.esencial), 'Presupuesto': c.presupuesto, 'Periodo': c.periodo, 'Orden': c.orden, 'Archivada': yn(c.archivada), 'Notas': c.notas }; },
    acc: function (a) { return date({ 'Nombre': a.nombre, 'Tipo': a.tipo, 'Saldo inicial': a.saldoInicial, 'Estado del saldo': a.estadoSaldo, 'No disponible': yn(a.noDisponible), 'Archivada': yn(a.archivada), 'Orden': a.orden, 'Notas': a.notas }, 'Fecha del saldo', a.fechaSaldo); },
    debt: function (d) { return date(date({ 'Institución': d.nombre, 'Tipo': d.tipo, 'Saldo inicial': d.saldoInicial, 'Estado del saldo': d.estadoSaldo, 'Pago mínimo': d.pagoMinimo, 'Pago registrado': d.pagoRegistrado, 'Frecuencia de pago': d.frecuencia, 'Interés anual %': d.interes, 'Permite compras': yn(d.permiteCompras), 'Orden': d.orden, 'Notas': d.notas, 'Pagos programados': (d.pagos || []).map(N.urlOf) }, 'Fecha del saldo', d.fechaSaldo), 'Fecha límite', d.fechaLimite); },
    asset: function (a) { return date({ 'Activo': a.nombre, 'Ícono': a.icono, 'Clase': a.clase, 'Símbolo': a.simbolo, 'Precio actual (MXN)': a.precio, 'Valor actual manual': a.valorManual, 'Meta': a.meta, 'Orden': a.orden, 'Notas': a.notas }, 'Fecha del precio', a.fechaPrecio); },
    pago: function (p) { return date({ 'Concepto': p.concepto, 'Tipo': p.tipo, 'Monto': p.monto, 'Moneda': p.moneda, 'Tipo de cambio': p.tc, 'Frecuencia': p.frecuencia, 'Movimiento al pagar': p.movimientoAlPagar, 'Categoría': link(p.categoria), 'Deuda': link(p.deuda), 'Activo relacionado': link(p.activo), 'Cuenta de cargo': link(p.cuenta), 'Pausado': yn(p.pausado), 'Notas': p.notas }, 'Próxima fecha', p.proxima); },
    param: function (p) { return { 'Clave': p.clave, 'Parámetro': p.nombre, 'Valor': p.valor, 'Texto': p.texto, 'Origen': p.origen, 'Descripción': p.descripcion }; },
    mov: function (m) { return date({ 'userDefined:ID': m.num, 'Descripción': m.desc, 'Tipo': m.tipo, 'Monto': m.monto, 'Categoría': link(m.cat), 'Subcategoría': m.sub, 'Cuenta': link(m.cuenta), 'Cuenta destino': link(m.destino), 'Deuda': link(m.deuda), 'Activo': link(m.activo), 'Pago programado': link(m.pago), 'Unidades': m.unidades, 'Naturaleza': m.naturaleza, 'Estado': m.estado, 'Origen': m.origen, 'Notas': m.notas, 'Historial': m.historial, 'Clave': m.clave }, 'Fecha', m.fecha); }
  };
  var SRC = { cat: 'categorias', acc: 'cuentas', debt: 'deudas', asset: 'activos', pago: 'pagosProgramados', param: 'parametros', mov: 'movimientos' };
  function backupRows(text) {
    var b; try { b = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('Ese archivo no es un respaldo JSON válido.'); }
    if (!b || b.app !== 'FINANCE OS' || !b.datos) throw new Error('Ese archivo no es un respaldo de FINANCE OS.');
    if (b.modo === 'demo') throw new Error('Ese respaldo es de la demostración, no de tus datos reales.');
    var out = [];
    Object.keys(SRC).forEach(function (k) {
      (b.datos[SRC[k]] || []).forEach(function (x) {
        if (!/^[0-9a-f]{32}$/i.test(x.id || '')) return;
        out.push({ user_id: user && user.id, id: uuid(x.id), tipo: k, creado: x.creado || new Date().toISOString(), props: INV[k](x) });
      });
    });
    if (!out.length) throw new Error('El respaldo está vacío.');
    return out;
  }
  function insertRows(rows) {
    var i = 0;
    function next() {
      if (i >= rows.length) return Promise.resolve();
      var part = rows.slice(i, i + 200); i += 200;
      return sb.from('registros').upsert(part, { onConflict: 'user_id,id' }).then(function (r) { if (r.error) throw r.error; return next(); });
    }
    return next();
  }
  function reload() { N.clearCache(); return FOS.app.syncNow({ full: true, quiet: true }); }
  function importFile(file) {
    if (!file) return;
    file.text().then(function (t) {
      var rows = backupRows(t), movs = rows.filter(function (r) { return r.tipo === 'mov'; }).length;
      FOS.app.toast('Importando ' + rows.length + ' registros…');
      return insertRows(rows).then(reload).then(function () { FOS.app.toast('Listo: ' + movs + ' movimientos importados'); start_(); });
    }).catch(function (e) { FOS.app.toast(e && e.message ? e.message : 'No pude importar el archivo', 'err'); });
  }
  function pick() {
    var f = doc.createElement('input'); f.type = 'file'; f.accept = '.json,application/json'; f.id = 'fos-file'; f.style.display = 'none';
    f.onchange = function () { importFile(f.files[0]); f.remove(); }; doc.body.appendChild(f); f.click();
  }

  // ---------- empezar de cero
  function seed() {
    var rows = [], n = {};
    function add(t, props) { n[t] = (n[t] || 0) + 1; if (t !== 'param') props['Orden'] = n[t]; rows.push({ tipo: t, props: props }); }
    [['Comida', '🍔', 'Gasto', 1], ['Casa', '🏠', 'Gasto', 1], ['Transporte', '⛽', 'Gasto', 1], ['Salud', '🩺', 'Gasto', 1], ['Deudas', '💳', 'Deuda'], ['Compras personales', '🛍️', 'Gasto'], ['Entretenimiento', '🎮', 'Gasto'],
      ['Ahorro', '💰', 'Ahorro/Inversión'], ['Inversiones', '📈', 'Ahorro/Inversión'], ['Otros', '📌', 'Gasto'], ['Sueldo', '💼', 'Ingreso'], ['Otros ingresos', '💵', 'Ingreso']]
      .forEach(function (c) { add('cat', { 'Nombre': c[0], 'Ícono': c[1], 'Tipo': c[2], 'Esencial': yn(c[3]), 'Archivada': '__NO__' }); });
    [['Efectivo', 'Efectivo'], ['Cuenta principal', 'Débito']].forEach(function (a) { add('acc', { 'Nombre': a[0], 'Tipo': a[1], 'Estado del saldo': 'Pendiente de verificar', 'No disponible': '__NO__', 'Archivada': '__NO__' }); });
    add('asset', { 'Activo': 'Fondo de emergencia', 'Ícono': '🛟', 'Clase': 'Ahorro', 'Símbolo': 'MXN' });
    [['ui_temas', 'Apariencia de la app'], ['cuenta_predeterminada', 'Cuenta predeterminada'], ['ingreso_semanal_min', 'Ingreso semanal mínimo'], ['ingreso_semanal_max', 'Ingreso semanal máximo'], ['esenciales_mensual', 'Gastos esenciales mensuales'],
      ['gasto_libre_pct', 'Gasto libre (% del margen semanal)', 30], ['horizonte_dias', 'Días para tener un pago 100% apartado', 7], ['umbral_impulso', 'Alerta de gasto no esencial mayor a', 300], ['dia_cobro', 'Día de cobro'], ['tc_usd', 'Tipo de cambio USD/MXN']]
      .forEach(function (p) { add('param', { 'Clave': p[0], 'Parámetro': p[1], 'Valor': p[2] == null ? null : p[2], 'Origen': 'Por definir' }); });
    return sb.from('registros').insert(rows).then(function (r) { if (r.error) throw r.error; return reload(); }).then(start_).catch(function (e) { FOS.app.toast('No pude crear tu espacio: ' + e.message, 'err'); });
  }

  // ---------- pantallas
  var el = doc.createElement('div'); el.id = 'cuenta'; doc.body.appendChild(el);
  function box(inner) { el.innerHTML = '<div class="cta-wrap"><section class="card cta"><div class="cta-logo">' + U.icon('logo') + '</div>' + inner + '</section></div>'; el.hidden = false; }
  function hide() { el.hidden = true; el.innerHTML = ''; }
  function f(id, label, type, ac) { return '<label class="field"><span>' + label + '</span><input class="input" id="' + id + '" type="' + type + '" autocomplete="' + ac + '" required' + (type === 'password' ? ' minlength="8"' : '') + '></label>'; }
  function draw() {
    var a = aviso ? '<div class="callout" role="status">' + esc(aviso) + '</div>' : '';
    if (view === 'clave') return box('<h1 class="title">Nueva contraseña</h1>' + a + '<form data-f="clave">' + f('c-pass', 'Contraseña (mínimo 8 caracteres)', 'password', 'new-password') + '<button class="btn primary block lg">Guardar</button></form>');
    if (view === 'olvide') return box('<h1 class="title">Recuperar acceso</h1><p class="note">Te mandamos un enlace a tu correo.</p>' + a + '<form data-f="olvide">' + f('c-mail', 'Correo', 'email', 'username') + '<button class="btn primary block lg">Enviar enlace</button></form><button class="link-btn" data-v="login">Volver</button>');
    var alta = view === 'alta';
    box('<h1 class="title">' + (alta ? 'Crea tu cuenta' : 'FINANCE OS') + '</h1><p class="note">' + (alta ? 'Solo tú puedes ver tus datos.' : 'Entra para ver tu dinero.') + '</p>' + a +
      '<form data-f="' + (alta ? 'alta' : 'login') + '">' + f('c-mail', 'Correo', 'email', 'username') + f('c-pass', 'Contraseña' + (alta ? ' (mínimo 8 caracteres)' : ''), 'password', alta ? 'new-password' : 'current-password') +
      '<button class="btn primary block lg">' + (alta ? 'Crear cuenta' : 'Entrar') + '</button></form>' +
      '<button class="btn block" data-v="' + (alta ? 'login' : 'alta') + '">' + (alta ? 'Ya tengo cuenta' : 'Crear cuenta') + '</button>' +
      '<div class="cta-links">' + (alta ? '' : '<button class="link-btn" data-v="olvide">Olvidé mi contraseña</button>') + '<button class="link-btn" data-v="demo">Ver demostración</button></div>');
  }
  function start_() {
    if (!user || recuperando || FOS.app.S.mode === 'demo') return;
    if (FOS.app.S.mode === 'live' && !FOS.app.S.data.cats.length) {
      box('<h1 class="title">¿Cómo quieres empezar?</h1><p class="note">Si ya usabas FINANCE OS, importa tu respaldo JSON y conservas todo.</p><button class="btn primary block lg" data-v="importar">Importar mi respaldo</button><button class="btn block" data-v="cero">Empezar de cero</button><button class="link-btn" data-v="salir">Cerrar sesión</button>');
    } else hide();
  }
  var COPY = [[/invalid login/i, 'Correo o contraseña incorrectos.'], [/not confirmed/i, 'Falta confirmar tu correo. Abre el enlace que te mandamos.'], [/already registered/i, 'Ese correo ya tiene cuenta. Entra con tu contraseña.'],
    [/rate limit|too many|security purposes/i, 'Demasiados intentos. Espera unos minutos.'], [/password/i, 'Usa una contraseña más segura, de 8 caracteres o más.'], [/fetch|network|load failed/i, 'Sin internet. Revisa tu conexión.']];
  function human(e) { var m = (e && e.message) || ''; var c = COPY.find(function (x) { return x[0].test(m); }); return c ? c[1] : 'No se pudo. ' + m; }
  function here() { return root.location.origin + root.location.pathname; }
  el.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-v]'); if (!b) return; var v = b.getAttribute('data-v');
    if (v === 'demo') { hide(); FOS.app.enterDemo(); } else if (v === 'importar') pick(); else if (v === 'cero') { b.disabled = true; seed(); } else if (v === 'salir') logout();
    else { view = v; aviso = ''; draw(); }
  });
  el.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var k = ev.target.getAttribute('data-f'), btn = ev.target.querySelector('button'), mail = doc.getElementById('c-mail'), pass = doc.getElementById('c-pass');
    mail = mail && mail.value.trim(); pass = pass && pass.value; btn.disabled = true;
    var p = k === 'login' ? sb.auth.signInWithPassword({ email: mail, password: pass })
      : k === 'alta' ? sb.auth.signUp({ email: mail, password: pass, options: { emailRedirectTo: here() } })
      : k === 'olvide' ? sb.auth.resetPasswordForEmail(mail, { redirectTo: here() }) : sb.auth.updateUser({ password: pass });
    p.then(function (r) {
      if (r.error) throw r.error;
      if (k === 'alta' && !r.data.session) { view = 'login'; aviso = 'Te mandamos un correo. Ábrelo para confirmar tu cuenta y luego entra aquí.'; draw(); }
      if (k === 'olvide') { view = 'login'; aviso = 'Si ese correo tiene cuenta, te llegará un enlace.'; draw(); }
      if (k === 'clave') { recuperando = false; hide(); enter(r.data.user); }
    }).catch(function (e) { aviso = human(e); draw(); var m = doc.getElementById('c-mail'); if (m && mail) m.value = mail; });
  });

  function enter(u) {
    var S = FOS.app.S, last = null; user = u;
    try { last = localStorage.getItem('fos.uid'); localStorage.setItem('fos.uid', u.id); } catch (e) { /* nada */ }
    if (last !== u.id) { N.clearCache(); FOS.app.reset(); }
    N.setClient(client);
    if (S.mode === 'demo') return;
    hide(); FOS.app.render();
    FOS.app.syncNow({ quiet: true }).then(start_, start_);
  }
  function leave() {
    user = null; N.setClient(null); N.clearCache(); FOS.app.reset();
    try { localStorage.removeItem('fos.uid'); } catch (e) { /* nada */ }
    view = 'login'; draw();
  }
  function logout() { sb.auth.signOut({ scope: 'local' }).then(function () { if (user) leave(); }); }
  function begin() {
    if (started) return; started = true;
    FOS.app.S.caps = { mcp: true, sample: null, downloads: { save: save } };
    sb.auth.onAuthStateChange(function (ev, ses) {
      setTimeout(function () {
        if (ev === 'PASSWORD_RECOVERY') { recuperando = true; view = 'clave'; aviso = ''; draw(); return; }
        if (recuperando) return;
        if (ses && ses.user) { if (!user || user.id !== ses.user.id) enter(ses.user); }
        else if (ev === 'SIGNED_OUT' || ev === 'INITIAL_SESSION') leave();
      }, 0);
    });
  }
  function save(o) {
    var file = new File([o.data], o.filename, { type: /\.csv$/.test(o.filename) ? 'text/csv' : 'application/json' });
    if (/iPhone|iPad/.test(root.navigator.userAgent) && root.navigator.canShare && root.navigator.canShare({ files: [file] }))
      return root.navigator.share({ files: [file] }).catch(function () { throw { code: 'declined' }; });
    var a = doc.createElement('a'); a.href = URL.createObjectURL(file); a.download = o.filename; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    return Promise.resolve();
  }
  FOS.cloud = { begin: begin, pick: pick, logout: logout, showLogin: function () { if (!user) { view = 'login'; draw(); } else { hide(); start_(); } }, backupRows: backupRows, email: function () { return user ? user.email : ''; } };
  if ('serviceWorker' in root.navigator && root.location.protocol === 'https:') root.navigator.serviceWorker.register('sw.js').catch(function () { /* sin modo sin conexión */ });
})(window);
