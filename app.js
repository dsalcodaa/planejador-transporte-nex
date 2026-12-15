// Interface do planejador: mapa, ferramentas de desenho, painéis e relatórios.
(function () {
  'use strict';
  const C = window.Calc;
  const CHAVE = 'nex-planejador-rede';
  const $ = s => document.querySelector(s);
  const fmt = (v, d = 0) => (v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const mi = v => v >= 1000 ? 'R$ ' + fmt(v / 1000, 2) + ' bi' : 'R$ ' + fmt(v, 1) + ' mi';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = p => p + Math.random().toString(36).slice(2, 8);

  // ---------- estado ----------
  function novoEstado() {
    return { nome: 'Rede Manaus', linhas: [], estacoes: [], conexoes: [], params: C.parametrosPadrao(), visao: { centro: [-3.10, -60.02], zoom: 12 } };
  }
  let estado;
  try { estado = JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { estado = null; }
  if (!estado || !estado.linhas) estado = novoEstado();
  // parâmetros salvos antes de um modal novo existir ganham os valores padrão
  estado.params = Object.assign(C.parametrosPadrao(), estado.params);

  const passado = [], futuro = [];
  function commit() {
    passado.push(JSON.stringify(estado));
    if (passado.length > 100) passado.shift();
    futuro.length = 0;
  }
  function voltar(de, para) {
    if (!de.length) return;
    para.push(JSON.stringify(estado));
    estado = JSON.parse(de.pop());
    sel = null; fecharPainel(); render();
  }
  function salvar() { localStorage.setItem(CHAVE, JSON.stringify(estado)); }

  // ---------- mapa ----------
  const mapa = L.map('mapa', { zoomControl: false, doubleClickZoom: false }).setView(estado.visao.centro, estado.visao.zoom);
  L.control.zoom({ position: 'bottomright' }).addTo(mapa);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(mapa);
  const atribOSM = '&copy; contribuidores do OpenStreetMap';
  const bases = {
    osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: atribOSM }),
    // claro e escuro: mesmos tiles do OSM com filtro CSS (sem serviço que exija chave)
    claro: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: atribOSM, className: 'tiles-claro' }),
    escuro: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: atribOSM, className: 'tiles-escuro' }),
    satelite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagens &copy; Esri' }),
  };
  let baseAtual = bases.claro.addTo(mapa);
  $('#base').value = 'claro';
  $('#base').onchange = e => { mapa.removeLayer(baseAtual); baseAtual = bases[e.target.value].addTo(mapa); };
  mapa.on('moveend', () => { estado.visao = { centro: [mapa.getCenter().lat, mapa.getCenter().lng], zoom: mapa.getZoom() }; salvar(); });

  const camRede = L.layerGroup().addTo(mapa);
  const camRascunho = L.layerGroup().addTo(mapa);
  const camCaptacao = L.layerGroup().addTo(mapa);

  // ---------- ferramentas ----------
  let ferr = 'selecionar', sel = null, rascunho = null, conexaoA = null;
  const modoSel = $('#modoLinha');
  for (const [k, m] of Object.entries(C.MODOS)) modoSel.add(new Option(m.nome, k));

  function setFerr(f) {
    if (rascunho && f !== 'linha') cancelarRascunho();
    ferr = f; conexaoA = null;
    document.querySelectorAll('[data-ferr]').forEach(b => b.classList.toggle('ativo', b.dataset.ferr === f));
    mapa.getContainer().style.cursor = f === 'selecionar' ? '' : 'crosshair';
    if (f === 'linha') iniciarRascunho(null);
    else if (f === 'estacao') dica('Clique perto de uma linha para pôr uma estação.');
    else if (f === 'conexao') dica('Clique na primeira estação da conexão a pé.');
    else dica(null);
  }
  document.querySelectorAll('[data-ferr]').forEach(b => b.onclick = () => setFerr(b.dataset.ferr));

  function dica(txt, botoes) {
    const d = $('#dica');
    if (!txt) { d.hidden = true; return; }
    d.hidden = false; d.innerHTML = esc(txt);
    for (const [rot, fn] of botoes || []) { const b = document.createElement('button'); b.textContent = rot; b.onclick = fn; d.append(b); }
  }

  // ----- desenho de linha (nova ou extensão) -----
  function iniciarRascunho(linhaExistente) {
    rascunho = { linha: linhaExistente, modo: linhaExistente ? linhaExistente.modo : modoSel.value, pts: [] };
    const viario = ['onibus', 'brt'].includes(rascunho.modo);
    dica((linhaExistente ? 'Estendendo ' + linhaExistente.nome : 'Nova linha de ' + C.MODOS[rascunho.modo].nome) +
      ': clique para pôr pontos. Enter conclui, Backspace apaga o último, Esc cancela.',
      [['Concluir', concluirRascunho], ...(viario ? [['Concluir seguindo as ruas', () => concluirRascunho(true)]] : []), ['Cancelar', () => setFerr('selecionar')]]);
    desenharRascunho();
  }
  function cancelarRascunho() { rascunho = null; camRascunho.clearLayers(); dica(null); }
  function desenharRascunho(cursor) {
    camRascunho.clearLayers();
    if (!rascunho) return;
    const base = rascunho.linha ? [rascunho.linha.pts[rascunho.linha.pts.length - 1]] : [];
    const pts = [...base, ...rascunho.pts, ...(cursor ? [cursor] : [])];
    if (pts.length > 1) L.polyline(pts, { color: C.MODOS[rascunho.modo].cor, weight: 5, dashArray: '6 6', interactive: false }).addTo(camRascunho);
    rascunho.pts.forEach(p => L.circleMarker(p, { radius: 4, color: '#0B3B47', fillColor: '#fff', fillOpacity: 1, weight: 2, interactive: false }).addTo(camRascunho));
  }
  async function concluirRascunho(seguirRuas) {
    if (!rascunho) return;
    const r = rascunho;
    let novos = r.pts;
    const ancora = r.linha ? [r.linha.pts[r.linha.pts.length - 1]] : [];
    if ((ancora.length + novos.length) < 2) { dica('A linha precisa de pelo menos 2 pontos.', [['Cancelar', () => setFerr('selecionar')]]); return; }
    if (seguirRuas === true) {
      try { novos = (await rotaRuas([...ancora, ...novos])).slice(ancora.length ? 1 : 0); }
      catch (e) { alertaDica('Roteamento indisponível (' + e.message + '). Linha mantida em traço livre.'); }
    }
    commit();
    const insPadrao = C.MODOS[r.modo].ins[0];
    let linha = r.linha && estado.linhas.find(l => l.id === r.linha.id);
    if (linha) {
      novos.forEach(p => { linha.pts.push(p); linha.segs.push({ ins: linha.segs.at(-1)?.ins || insPadrao, met: linha.segs.at(-1)?.met }); });
    } else {
      const n = estado.linhas.filter(l => l.modo === r.modo).length + 1;
      linha = { id: uid('L'), nome: C.MODOS[r.modo].nome + ' ' + n, modo: r.modo, cor: corNova(r.modo, n), pts: novos, segs: novos.slice(1).map(() => ({ ins: insPadrao, met: insPadrao === 'tunel' ? 'tbm' : undefined })), singela: false };
      estado.linhas.push(linha);
    }
    recalcularKmEstacoes(linha);
    cancelarRascunho(); setFerr('selecionar');
    sel = { tipo: 'linha', id: linha.id };
    render(); abrirPainel();
  }
  function alertaDica(t) { dica(t, [['OK', () => dica(null)]]); }
  function corNova(modo, n) {
    const paleta = ['#0097B2', '#F2A541', '#0B3B47', '#C0392B', '#2E8B57', '#7A4FA0', '#1F5FA8', '#D35400', '#16A085', '#8E44AD'];
    return n === 1 ? C.MODOS[modo].cor : paleta[(estado.linhas.length) % paleta.length];
  }

  // Roteamento pelas ruas no servidor público do OSRM (só envia coordenadas).
  async function rotaRuas(pts) {
    const coords = pts.map(p => p[1].toFixed(6) + ',' + p[0].toFixed(6)).join(';');
    const resp = await fetch('https://router.project-osrm.org/route/v1/driving/' + coords + '?overview=full&geometries=geojson');
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const j = await resp.json();
    if (!j.routes || !j.routes[0]) throw new Error('sem rota');
    return j.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
  }

  function recalcularKmEstacoes(linha) {
    for (const e of estado.estacoes.filter(e => e.linha === linha.id)) {
      const p = C.projetar(linha.pts, [e.lat, e.lng]);
      Object.assign(e, { lat: p.ponto[0], lng: p.ponto[1], km: p.km });
    }
  }

  // ----- cliques no mapa -----
  mapa.on('click', ev => {
    const p = [ev.latlng.lat, ev.latlng.lng];
    if (ferr === 'linha' && rascunho) { rascunho.pts.push(p); desenharRascunho(); return; }
    if (ferr === 'estacao') { porEstacao(p); return; }
    if (ferr === 'selecionar') { sel = null; fecharPainel(); render(); }
  });
  mapa.on('mousemove', ev => { if (rascunho) desenharRascunho([ev.latlng.lat, ev.latlng.lng]); });
  mapa.on('dblclick', () => { if (rascunho) concluirRascunho(); });

  function porEstacao(p) {
    let melhor = null;
    for (const l of estado.linhas) {
      const pr = C.projetar(l.pts, p);
      if (pr && (!melhor || pr.dist < melhor.pr.dist)) melhor = { l, pr };
    }
    const tolKm = 40 * 40075 * Math.cos(p[0] * Math.PI / 180) / Math.pow(2, mapa.getZoom() + 8); // ~40 px
    if (!melhor || melhor.pr.dist > tolKm) { alertaDica('Nenhuma linha perto do clique. Clique sobre uma linha.'); return; }
    const { l, pr } = melhor;
    const seg = l.segs[pr.trecho] || {};
    const insOk = C.MODOS[l.modo].ins.includes(seg.ins) ? seg.ins : C.MODOS[l.modo].ins[0];
    commit();
    const n = estado.estacoes.filter(e => e.linha === l.id).length + 1;
    const est = { id: uid('E'), linha: l.id, nome: 'Estação ' + n, lat: pr.ponto[0], lng: pr.ponto[1], km: pr.km, ins: insOk };
    estado.estacoes.push(est);
    sel = { tipo: 'estacao', id: est.id };
    render(); abrirPainel();
  }

  function cliqueEstacao(e, ev) {
    if (ferr === 'linha' || ferr === 'estacao') return; // clique segue para o mapa
    L.DomEvent.stop(ev);
    if (ferr === 'conexao') {
      if (!conexaoA) { conexaoA = e.id; dica('Agora clique na segunda estação.'); return; }
      if (conexaoA !== e.id && !estado.conexoes.some(c => (c.a === conexaoA && c.b === e.id) || (c.b === conexaoA && c.a === e.id))) {
        commit(); estado.conexoes.push({ id: uid('C'), a: conexaoA, b: e.id });
      }
      conexaoA = null; dica('Conexão criada. Clique em outra estação para nova conexão.'); render(); return;
    }
    if (ferr !== 'selecionar') return;
    sel = { tipo: 'estacao', id: e.id }; render(); abrirPainel();
  }

  // ---------- desenho da rede ----------
  function render() {
    camRede.clearLayers(); camCaptacao.clearLayers();
    const est = id => estado.estacoes.find(e => e.id === id);
    for (const c of estado.conexoes) {
      const a = est(c.a), b = est(c.b);
      if (!a || !b) continue;
      L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: '#5b7178', weight: 3, dashArray: '2 6' })
        .on('click', ev => { L.DomEvent.stop(ev); if (ferr === 'selecionar') { sel = { tipo: 'conexao', id: c.id }; abrirPainel(); } })
        .addTo(camRede);
    }
    for (const l of estado.linhas) {
      const selL = sel && ((sel.tipo === 'linha' || sel.tipo === 'trecho') && sel.id === l.id);
      for (let i = 1; i < l.pts.length; i++) {
        const s = l.segs[i - 1] || {}, seg = [l.pts[i - 1], l.pts[i]];
        const destaque = sel && sel.tipo === 'trecho' && sel.id === l.id && sel.i === i - 1;
        if (s.ins === 'elevado') L.polyline(seg, { color: '#0B3B47', weight: 11, opacity: .5, interactive: false }).addTo(camRede);
        if (selL || destaque) L.polyline(seg, { color: destaque ? '#F2A541' : '#fff', weight: 13, opacity: .9, interactive: false }).addTo(camRede);
        L.polyline(seg, { color: l.cor, weight: s.ins === 'aereo' ? 3 : 6, dashArray: s.ins === 'tunel' ? '10 7' : s.ins === 'agua' ? '2 8' : null, lineCap: 'butt', interactive: false }).addTo(camRede);
        // faixa invisível larga: o traço tracejado não recebe clique nos vãos
        L.polyline(seg, { color: '#000', opacity: 0, weight: 16 })
          .on('click', ev => {
            if (ferr !== 'selecionar') return; // deixa o clique chegar ao mapa (desenho ou estação)
            L.DomEvent.stop(ev);
            sel = { tipo: 'trecho', id: l.id, i: i - 1 }; render(); abrirPainel();
          })
          .addTo(camRede);
      }
    }
    for (const e of estado.estacoes) {
      const l = estado.linhas.find(x => x.id === e.linha);
      if (!l) continue;
      const ativa = sel && sel.tipo === 'estacao' && sel.id === e.id;
      if (ativa) L.circle([e.lat, e.lng], { radius: estado.params.modos[l.modo].raio, color: l.cor, weight: 1, fillOpacity: .08, interactive: false }).addTo(camCaptacao);
      const conexo = estado.conexoes.some(c => c.a === e.id || c.b === e.id);
      L.circleMarker([e.lat, e.lng], { radius: ativa ? 9 : conexo ? 8 : 6, color: ativa ? '#F2A541' : conexo ? '#0B3B47' : l.cor, weight: ativa || conexo ? 4 : 3, fillColor: '#fff', fillOpacity: 1 })
        .bindTooltip(esc(e.nome), { permanent: mapa.getZoom() >= 14, direction: 'right', className: 'rotulo-est', offset: [8, 0] })
        .on('click', ev => cliqueEstacao(e, ev))
        .addTo(camRede);
    }
    atualizarKpis();
    $('#bDesfazer').disabled = !passado.length;
    $('#bRefazer').disabled = !futuro.length;
    $('#nomeRede').value = estado.nome;
    salvar();
  }
  mapa.on('zoomend', render);

  function atualizarKpis() {
    const t = C.relatorio(estado).total;
    $('#kObra').textContent = mi(t.obra);
    $('#kLinhas').textContent = fmt(t.linhas);
    $('#kKm').textContent = fmt(t.km, 1);
    $('#kEst').textContent = fmt(t.estacoes);
    $('#kPax').textContent = t.paxDia >= 1e6 ? fmt(t.paxDia / 1e6, 2) + ' mi' : fmt(t.paxDia);
  }

  // ---------- painel lateral ----------
  const painel = $('#painel');
  function fecharPainel() { painel.hidden = true; }
  function abrirPainel() {
    if (!sel) return fecharPainel();
    painel.hidden = false;
    const rel = C.relatorio(estado);
    if (sel.tipo === 'linha' || sel.tipo === 'trecho') return painelLinha(rel);
    if (sel.tipo === 'estacao') return painelEstacao(rel);
    if (sel.tipo === 'conexao') return painelConexao();
  }
  function campo(rotulo, html) { return `<label>${rotulo}</label>${html}`; }
  function opcoes(obj, atual, chaves) { return (chaves || Object.keys(obj)).map(k => `<option value="${k}" ${k === atual ? 'selected' : ''}>${esc(obj[k])}</option>`).join(''); }
  function ligar(id, fn, evento = 'change') { const el = painel.querySelector(id); if (el) el.addEventListener(evento, fn); }

  function painelLinha(rel) {
    const l = estado.linhas.find(x => x.id === sel.id);
    if (!l) return fecharPainel();
    const r = rel.linhas.find(x => x.id === l.id);
    const m = C.MODOS[l.modo];
    let htmlTrecho = '';
    if (sel.tipo === 'trecho') {
      const s = l.segs[sel.i] || {};
      const km = C.distKm(l.pts[sel.i], l.pts[sel.i + 1]);
      htmlTrecho = `<h3>Trecho ${sel.i + 1} de ${l.segs.length}</h3>
        <dl><dt>Extensão</dt><dd>${fmt(km, 2)} km</dd><dt>Custo do trecho</dt><dd>${mi(C.custoTrecho(estado.params, l, sel.i, km))}</dd></dl>
        ${campo('Inserção', `<select id="pIns">${opcoes(C.INSERCOES, s.ins, m.ins)}</select>`)}
        ${s.ins === 'tunel' ? campo('Método do túnel', `<select id="pMet">${opcoes(C.METODOS, s.met || 'tbm')}</select>`) : ''}
        <div class="acoes"><button id="pInsTodos">Aplicar a toda a linha</button></div><hr>`;
    }
    painel.innerHTML = htmlTrecho + `
      <h3><span class="bolinha" style="background:${esc(l.cor)}"></span>${esc(l.nome)}</h3>
      ${campo('Nome', `<input id="pNome" value="${esc(l.nome)}">`)}
      ${campo('Cor', `<input id="pCor" type="color" value="${esc(l.cor)}">`)}
      ${campo('Modal', `<select id="pModo">${opcoes(Object.fromEntries(Object.entries(C.MODOS).map(([k, v]) => [k, v.nome])), l.modo)}</select>`)}
      ${campo('Intervalo no pico (min)', `<input id="pHw" type="number" min="0.1" step="0.1" value="${l.headway || estado.params.modos[l.modo].headway}">`)}
      <label><input id="pSing" type="checkbox" ${l.singela ? 'checked' : ''}> Via singela</label>
      <dl>
        <dt>Extensão</dt><dd>${fmt(r.km, 2)} km</dd>
        <dt>Estações</dt><dd>${r.nEstacoes}</dd>
        <dt>Obra (via + estações)</dt><dd>${mi(r.obra)}</dd>
        <dt>Custo por km</dt><dd>${mi(r.custoPorKm)}</dd>
        <dt>Tempo de viagem</dt><dd>${fmt(r.tempoViagem, 0)} min</dd>
        <dt>Frota (com reserva)</dt><dd>${r.frota}</dd>
        <dt>Capacidade (PPHPD)</dt><dd>${fmt(r.pphpd)}</dd>
        <dt>Passageiros/dia</dt><dd>${fmt(r.paxDia)}</dd>
        <dt>Pico no sentido</dt><dd>${fmt(r.picoSentido)}</dd>
        <dt>Ocupação no pico</dt><dd class="${r.ocupacao > 1 ? 'alerta' : ''}">${fmt(r.ocupacao * 100)}%</dd>
      </dl>
      <div class="acoes">
        <button id="pEstender">Estender traçado</button>
        <button id="pInverter">Inverter sentido</button>
        <button id="pZoom">Enquadrar</button>
        <button id="pExcluir" class="perigo">Excluir linha</button>
      </div>`;
    const muda = fn => e => { commit(); fn(e.target); render(); abrirPainel(); };
    ligar('#pNome', muda(t => l.nome = t.value));
    ligar('#pCor', muda(t => l.cor = t.value));
    ligar('#pModo', muda(t => {
      l.modo = t.value;
      const ok = C.MODOS[l.modo].ins;
      l.segs.forEach(s => { if (!ok.includes(s.ins)) { s.ins = ok[0]; s.met = ok[0] === 'tunel' ? 'tbm' : undefined; } });
      estado.estacoes.filter(e => e.linha === l.id).forEach(e => { if (!ok.includes(e.ins)) e.ins = ok[0]; });
      l.headway = undefined;
    }));
    ligar('#pHw', muda(t => l.headway = Math.max(0.1, +t.value) || undefined));
    ligar('#pSing', muda(t => l.singela = t.checked));
    ligar('#pIns', muda(t => { l.segs[sel.i].ins = t.value; l.segs[sel.i].met = t.value === 'tunel' ? (l.segs[sel.i].met || 'tbm') : undefined; }));
    ligar('#pMet', muda(t => l.segs[sel.i].met = t.value));
    ligar('#pInsTodos', () => { commit(); const s = l.segs[sel.i]; l.segs.forEach(x => { x.ins = s.ins; x.met = s.met; }); render(); abrirPainel(); }, 'click');
    ligar('#pEstender', () => { setFerr('linha'); iniciarRascunho(l); }, 'click');
    ligar('#pInverter', () => { commit(); l.pts.reverse(); l.segs.reverse(); recalcularKmEstacoes(l); render(); abrirPainel(); }, 'click');
    ligar('#pZoom', () => mapa.fitBounds(L.polyline(l.pts).getBounds(), { padding: [60, 60] }), 'click');
    ligar('#pExcluir', () => {
      commit();
      const ids = new Set(estado.estacoes.filter(e => e.linha === l.id).map(e => e.id));
      estado.linhas = estado.linhas.filter(x => x.id !== l.id);
      estado.estacoes = estado.estacoes.filter(e => !ids.has(e.id));
      estado.conexoes = estado.conexoes.filter(c => !ids.has(c.a) && !ids.has(c.b));
      sel = null; fecharPainel(); render();
    }, 'click');
  }

  function painelEstacao(rel) {
    const e = estado.estacoes.find(x => x.id === sel.id);
    if (!e) return fecharPainel();
    const l = estado.linhas.find(x => x.id === e.linha);
    const r = rel.linhas.find(x => x.id === l.id).estacoes.find(x => x.id === e.id);
    const osm = e.osm && e.osm.residenciais != null;
    painel.innerHTML = `
      <h3><span class="bolinha" style="background:${esc(l.cor)}"></span>${esc(e.nome)}</h3>
      ${campo('Nome', `<input id="pNome" value="${esc(e.nome)}">`)}
      ${campo('Inserção', `<select id="pIns">${opcoes(C.INSERCOES, e.ins, C.MODOS[l.modo].ins)}</select>`)}
      ${campo('Densidade local (hab/km²)', `<input id="pDens" type="number" min="0" step="100" value="${e.densidade || ''}" placeholder="${estado.params.densidade} (padrão)">`)}
      <dl>
        <dt>Linha</dt><dd>${esc(l.nome)}</dd>
        <dt>Posição</dt><dd>km ${fmt(e.km, 2)}</dd>
        <dt>Custo da estação</dt><dd>${mi(r.custo)}</dd>
        <dt>Raio de captação</dt><dd>${fmt(estado.params.modos[l.modo].raio)} m</dd>
        <dt>População captada</dt><dd>${fmt(r.populacao)}</dd>
        <dt>Fonte</dt><dd>${osm ? 'OSM (' + fmt(e.osm.residenciais) + ' edif.)' : 'densidade'}</dd>
        ${e.osm ? `<dt>Comércio/serviços</dt><dd>${fmt(e.osm.comercio)}</dd><dt>Escolas</dt><dd>${fmt(e.osm.escolas)}</dd>` : ''}
        <dt>Embarques/dia</dt><dd>${fmt(r.embarques)}</dd>
      </dl>
      <div class="acoes">
        <button id="pOsm">Medir uso do solo (OSM)</button>
        ${osm ? '<button id="pSemOsm">Usar densidade</button>' : ''}
        <button id="pExcluir" class="perigo">Excluir estação</button>
      </div>
      <p class="nota">A medição conta edifícios no OpenStreetMap dentro do raio, menos os de uso claramente não residencial (comércio, indústria, escola, igreja etc.); edifícios sem tipo (building=yes) contam como moradia. Onde o OSM está incompleto, o número fica baixo: confira no mapa satélite.</p>`;
    const muda = fn => ev => { commit(); fn(ev.target); render(); abrirPainel(); };
    ligar('#pNome', muda(t => e.nome = t.value));
    ligar('#pIns', muda(t => e.ins = t.value));
    ligar('#pDens', muda(t => e.densidade = +t.value || undefined));
    ligar('#pSemOsm', () => { commit(); delete e.osm; render(); abrirPainel(); }, 'click');
    ligar('#pExcluir', () => {
      commit();
      estado.estacoes = estado.estacoes.filter(x => x.id !== e.id);
      estado.conexoes = estado.conexoes.filter(c => c.a !== e.id && c.b !== e.id);
      sel = null; fecharPainel(); render();
    }, 'click');
    ligar('#pOsm', async ev => {
      ev.target.disabled = true; ev.target.textContent = 'Consultando OSM (pode levar até 1 min)…';
      try {
        const osmRes = await medirOsm(e.lat, e.lng, estado.params.modos[l.modo].raio);
        commit(); e.osm = osmRes; render(); abrirPainel();
      } catch (err) { ev.target.disabled = false; ev.target.textContent = 'Falhou: ' + err.message + ' (tentar de novo)'; }
    }, 'click');
  }

  // Conta edifícios e pontos de atividade no raio via Overpass (dados abertos do OSM).
  async function medirOsm(lat, lng, raio) {
    const a = `(around:${Math.round(raio)},${lat},${lng})`;
    const q = `[out:json][timeout:60];
      (way["building"]["building"!~"^(commercial|industrial|retail|warehouse|office|church|cathedral|chapel|school|university|hospital|public|civic|government|garage|garages|shed|roof|hangar|stadium|parking|service|construction|ruins)$"]${a};)->.r; .r out count;
      (nwr["shop"]${a};nwr["office"]${a};nwr["amenity"~"^(restaurant|bank|hospital|clinic|marketplace|fast_food|cafe|pharmacy)$"]${a};)->.c; .c out count;
      (nwr["amenity"~"^(school|university|college|kindergarten)$"]${a};)->.e; .e out count;`;
    let els = null, erro;
    // servidor público lota com frequência: tenta de novo com espera crescente, como ele pede
    const espera = ms => new Promise(r => setTimeout(r, ms));
    for (const [url, ms] of [['https://overpass-api.de/api/interpreter', 0], ['https://overpass-api.de/api/interpreter', 3000], ['https://overpass-api.de/api/interpreter', 6000], ['https://overpass-api.de/api/interpreter', 12000]]) {
      await espera(ms);
      try {
        const resp = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q) });
        if (!resp.ok) { erro = [429, 502, 503, 504].includes(resp.status) ? 'servidor do OSM ocupado' : 'HTTP ' + resp.status; continue; }
        els = (await resp.json()).elements;
        if (Array.isArray(els)) break;
      } catch (e) { erro = 'resposta inválida do servidor'; }
      els = null;
    }
    if (!els) throw new Error(erro);
    const n = i => +((els[i] && els[i].tags && els[i].tags.total) || 0);
    return { residenciais: n(0), comercio: n(1), escolas: n(2), data: new Date().toISOString().slice(0, 10) };
  }

  function painelConexao() {
    const c = estado.conexoes.find(x => x.id === sel.id);
    if (!c) return fecharPainel();
    const a = estado.estacoes.find(e => e.id === c.a), b = estado.estacoes.find(e => e.id === c.b);
    const km = C.distKm([a.lat, a.lng], [b.lat, b.lng]);
    painel.innerHTML = `<h3>Conexão a pé</h3>
      <dl><dt>De</dt><dd>${esc(a.nome)}</dd><dt>Para</dt><dd>${esc(b.nome)}</dd>
      <dt>Distância</dt><dd>${fmt(km * 1000)} m</dd><dt>Caminhada (4,5 km/h)</dt><dd>${fmt(km / 4.5 * 60, 1)} min</dd></dl>
      <div class="acoes"><button id="pExcluir" class="perigo">Excluir conexão</button></div>`;
    ligar('#pExcluir', () => { commit(); estado.conexoes = estado.conexoes.filter(x => x.id !== c.id); sel = null; fecharPainel(); render(); }, 'click');
  }

  // ---------- modal ----------
  const modal = $('#modal');
  function abrirModal(titulo, html) { $('#modalTitulo').textContent = titulo; $('#modalCorpo').innerHTML = html; if (!modal.open) modal.showModal(); }
  $('#fecharModal').onclick = () => modal.close();

  // ----- relatórios -----
  let abaRel = 'resumo';
  function tabela(cab, linhas, rodape) {
    return `<table><thead><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map(l => `<tr>${l.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>${rodape ? `<tfoot><tr>${rodape.map(c => `<td>${c}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
  }
  function barras(itens, valor, rotulo) {
    const max = Math.max(...itens.map(valor), 1);
    return `<div class="barras">${itens.map(i => `<span>${esc(i.nome)}</span><div class="b" style="width:${(valor(i) / max * 100).toFixed(1)}%;background:${esc(i.cor)}"></div><span>${rotulo(i)}</span>`).join('')}</div>`;
  }
  const nomeLinha = l => `<span class="bolinha" style="background:${esc(l.cor)}"></span> ${esc(l.nome)}`;
  let csvAtual = [];

  function relatorios(aba) {
    abaRel = aba || abaRel;
    const r = C.relatorio(estado), p = estado.params, t = r.total;
    const abas = { resumo: 'Resumo da rede', custos: 'Custos de obra', demanda: 'Demanda', operacao: 'Operação', estacoes: 'Estações' };
    let corpo = '';
    if (!r.linhas.length) corpo = '<p>Desenhe ao menos uma linha para gerar relatórios.</p>';
    else if (abaRel === 'resumo') {
      corpo = `<div class="cards">
          <div><b>${mi(t.obra)}</b><span>custo de obra</span></div>
          <div><b>${fmt(t.km, 1)} km</b><span>extensão</span></div>
          <div><b>${fmt(t.estacoes)}</b><span>estações</span></div>
          <div><b>${fmt(t.paxDia)}</b><span>passageiros/dia</span></div>
          <div><b>${fmt(t.frota)}</b><span>veículos (frota)</span></div>
          <div><b>${fmt(r.conexoes)}</b><span>conexões a pé</span></div>
        </div>`;
      const cab = ['Modal', 'Linhas', 'km', 'Estações', 'Obra', 'Pax/dia', 'Frota'];
      const rows = r.porModo.map(m => [C.MODOS[m.modo].nome, m.linhas, fmt(m.km, 1), m.estacoes, mi(m.obra), fmt(m.paxDia), m.frota]);
      corpo += tabela(cab, rows, ['Total', t.linhas, fmt(t.km, 1), t.estacoes, mi(t.obra), fmt(t.paxDia), t.frota]);
      csvAtual = [cab, ...r.porModo.map(m => [C.MODOS[m.modo].nome, m.linhas, m.km.toFixed(3), m.estacoes, m.obra.toFixed(2), Math.round(m.paxDia), m.frota])];
    } else if (abaRel === 'custos') {
      corpo = '<h3>Obra por linha</h3>' + barras(r.linhas, l => l.obra, l => mi(l.obra));
      const cab = ['Linha', 'Modal', 'km', 'Superfície', 'Elevado', 'Túnel TBM', 'Túnel NATM', 'Vala', 'Via', 'Estações', 'Total', 'R$/km'];
      const k = (l, c) => fmt(l.porIns[c] || 0, 2);
      corpo += tabela(cab, r.linhas.map(l => [nomeLinha(l), C.MODOS[l.modo].nome, fmt(l.km, 2), k(l, 'superficie'), k(l, 'elevado'), k(l, 'tunel_tbm'), k(l, 'tunel_natm'), k(l, 'tunel_vca'), mi(l.obraVia), mi(l.obraEst), mi(l.obra), mi(l.custoPorKm)]),
        ['Total', '', fmt(t.km, 2), '', '', '', '', '', mi(r.linhas.reduce((s, l) => s + l.obraVia, 0)), mi(r.linhas.reduce((s, l) => s + l.obraEst, 0)), mi(t.obra), mi(t.km ? t.obra / t.km : 0)]);
      corpo += `<p class="nota">Colunas de inserção em km. Valores em R$ de parâmetros editáveis; via singela = ${fmt(p.fatorSingela * 100)}% da dupla. Os custos padrão são indicativos e não têm fonte oficial: calibre em Parâmetros.</p>`;
      csvAtual = [['Linha', 'Modal', 'km', 'superficie_km', 'elevado_km', 'tunel_tbm_km', 'tunel_natm_km', 'vala_km', 'via_mi', 'estacoes_mi', 'total_mi'],
        ...r.linhas.map(l => [l.nome, C.MODOS[l.modo].nome, l.km.toFixed(3), ...['superficie', 'elevado', 'tunel_tbm', 'tunel_natm', 'tunel_vca'].map(c => (l.porIns[c] || 0).toFixed(3)), l.obraVia.toFixed(2), l.obraEst.toFixed(2), l.obra.toFixed(2)])];
    } else if (abaRel === 'demanda') {
      corpo = '<h3>Passageiros por dia</h3>' + barras(r.linhas, l => l.paxDia, l => fmt(l.paxDia));
      const cab = ['Linha', 'Estações', 'Pax/dia', 'Pax/ano', 'Pico no sentido', 'PPHPD', 'Ocupação', 'Obra por pax/dia'];
      corpo += tabela(cab, r.linhas.map(l => [nomeLinha(l), l.nEstacoes, fmt(l.paxDia), fmt(l.paxAno), fmt(l.picoSentido), fmt(l.pphpd), `<span class="${l.ocupacao > 1 ? 'alerta' : ''}">${fmt(l.ocupacao * 100)}%</span>`, 'R$ ' + fmt(l.custoPorPaxDia)]),
        ['Total', t.estacoes, fmt(t.paxDia), fmt(t.paxDia * p.diasAno), '', '', '', 'R$ ' + fmt(t.paxDia ? t.obra * 1e6 / t.paxDia : 0)]);
      corpo += `<p class="nota">Demanda potencial, não observada: população no raio de captação × ${fmt(p.viagensPorPessoa, 1)} viagens/pessoa/dia × taxa de captura do modal. Pico = ${fmt(p.fatorPico * 100)}% do dia, ${fmt(p.fatorSentido * 100)}% no sentido mais carregado. Ocupação acima de 100% indica capacidade insuficiente.</p>`;
      csvAtual = [['Linha', 'estacoes', 'pax_dia', 'pax_ano', 'pico_sentido', 'pphpd', 'ocupacao'], ...r.linhas.map(l => [l.nome, l.nEstacoes, Math.round(l.paxDia), Math.round(l.paxAno), Math.round(l.picoSentido), Math.round(l.pphpd), l.ocupacao.toFixed(3)])];
    } else if (abaRel === 'operacao') {
      const cab = ['Linha', 'Modal', 'km', 'Vel. comercial', 'Tempo de viagem', 'Intervalo pico', 'Ciclo', 'Frota', 'PPHPD'];
      corpo = tabela(cab, r.linhas.map(l => [nomeLinha(l), C.MODOS[l.modo].nome, fmt(l.km, 2), fmt(p.modos[l.modo].vel) + ' km/h', fmt(l.tempoViagem) + ' min', fmt(l.headway, 1) + ' min', fmt(l.ciclo) + ' min', l.frota, fmt(l.pphpd)]),
        ['Total', '', fmt(t.km, 2), '', '', '', '', t.frota, '']);
      corpo += `<p class="nota">Ciclo = ida e volta na velocidade comercial + ${fmt(p.retorno)} min de manobra em cada terminal. Frota inclui ${fmt(p.reserva * 100)}% de reserva.</p>`;
      csvAtual = [['Linha', 'modal', 'km', 'vel_kmh', 'tempo_min', 'intervalo_min', 'ciclo_min', 'frota', 'pphpd'], ...r.linhas.map(l => [l.nome, C.MODOS[l.modo].nome, l.km.toFixed(3), p.modos[l.modo].vel, l.tempoViagem.toFixed(1), l.headway, l.ciclo.toFixed(1), l.frota, Math.round(l.pphpd)])];
    } else if (abaRel === 'estacoes') {
      const todas = r.linhas.flatMap(l => l.estacoes.map(e => ({ ...e, linha: l })));
      todas.sort((a, b) => b.embarques - a.embarques);
      const cab = ['Estação', 'Linha', 'Inserção', 'km', 'População', 'Fonte', 'Embarques/dia', 'Custo'];
      corpo = tabela(cab, todas.map(e => [esc(e.nome), nomeLinha(e.linha), C.INSERCOES[e.ins] || e.ins, fmt(e.km, 2), fmt(e.populacao), e.fonte, fmt(e.embarques), mi(e.custo)]));
      csvAtual = [['estacao', 'linha', 'insercao', 'km', 'populacao', 'fonte', 'embarques_dia', 'custo_mi'], ...todas.map(e => [e.nome, e.linha.nome, e.ins, e.km.toFixed(3), Math.round(e.populacao), e.fonte, Math.round(e.embarques), e.custo.toFixed(2)])];
    }
    abrirModal('Relatórios · ' + estado.nome,
      `<div class="abas">${Object.entries(abas).map(([k, v]) => `<button data-aba="${k}" class="${k === abaRel ? 'ativo' : ''}">${v}</button>`).join('')}</div>${corpo}
       <div class="rodape-modal"><button id="rCsv">Baixar CSV desta aba</button><button id="rPdf">Imprimir / salvar PDF</button></div>`);
    document.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => relatorios(b.dataset.aba));
    $('#rCsv').onclick = () => baixar(`${estado.nome}-${abaRel}.csv`, '﻿' + csvAtual.map(l => l.map(c => /[;"\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(';')).join('\n'), 'text/csv');
    $('#rPdf').onclick = () => window.print();
  }
  $('#bRelatorios').onclick = () => relatorios();
  $('#kObra').onclick = () => relatorios('custos');

  // ----- lista de linhas -----
  $('#bLinhas').onclick = function listar() {
    const r = C.relatorio(estado);
    abrirModal('Linhas', r.linhas.length ? tabela(['Linha', 'Modal', 'km', 'Estações', 'Obra', 'Pax/dia', ''],
      r.linhas.map(l => [nomeLinha(l), C.MODOS[l.modo].nome, fmt(l.km, 2), l.nEstacoes, mi(l.obra), fmt(l.paxDia), `<button data-ir="${l.id}">Ver</button>`])) : '<p>Nenhuma linha ainda.</p>');
    document.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => {
      const l = estado.linhas.find(x => x.id === b.dataset.ir);
      modal.close(); sel = { tipo: 'linha', id: l.id }; render(); abrirPainel();
      mapa.fitBounds(L.polyline(l.pts).getBounds(), { padding: [60, 60] });
    });
  };

  // ----- parâmetros -----
  $('#bParametros').onclick = function parametros() {
    const p = estado.params;
    const num = (path, v, step = 'any') => `<input type="number" step="${step}" data-p="${path}" value="${v ?? ''}">`;
    const modos = Object.keys(C.MODOS);
    let html = '<h3>Modais</h3>' + tabela(['Modal', 'Vel. (km/h)', 'Lugares/veículo', 'Raio (m)', 'Intervalo pico (min)', 'Captura'],
      modos.map(k => [C.MODOS[k].nome, num(`modos.${k}.vel`, p.modos[k].vel), num(`modos.${k}.cap`, p.modos[k].cap), num(`modos.${k}.raio`, p.modos[k].raio), num(`modos.${k}.headway`, p.modos[k].headway), num(`modos.${k}.captura`, p.modos[k].captura)]));
    html += '<h3>Custo da via (R$ milhões/km, via dupla)</h3>' + tabela(['Modal', 'Superfície', 'Elevado', 'Túnel TBM', 'Túnel NATM', 'Vala', 'Hidrovia', 'Aéreo'],
      modos.map(k => { const c = p.custoKm[k] || {}; const f = (ins, met) => C.MODOS[k].ins.includes(ins) ? num(`custoKm.${k}.${ins}${met ? '.' + met : ''}`, met ? (c[ins] || {})[met] : c[ins]) : '—';
        return [C.MODOS[k].nome, f('superficie'), f('elevado'), f('tunel', 'tbm'), f('tunel', 'natm'), f('tunel', 'vca'), f('agua'), f('aereo')]; }));
    html += '<h3>Custo por estação (R$ milhões)</h3>' + tabela(['Modal', 'Superfície', 'Elevado', 'Túnel', 'Píer', 'Aéreo'],
      modos.map(k => { const c = p.custoEstacao[k] || {}; const f = ins => C.MODOS[k].ins.includes(ins) ? num(`custoEstacao.${k}.${ins}`, c[ins]) : '—';
        return [C.MODOS[k].nome, f('superficie'), f('elevado'), f('tunel'), f('agua'), f('aereo')]; }));
    const gerais = [['fatorSingela', 'Via singela (fração do custo da dupla)'], ['densidade', 'Densidade padrão (hab/km²)'], ['pessoasPorEdificio', 'Pessoas por edifício residencial (OSM)'], ['viagensPorPessoa', 'Viagens por pessoa por dia'], ['fatorPico', 'Fração do dia na hora pico'], ['fatorSentido', 'Fração do pico no sentido mais carregado'], ['retorno', 'Manobra em cada terminal (min)'], ['reserva', 'Frota reserva (fração)'], ['diasAno', 'Dias equivalentes por ano']];
    html += '<h3>Gerais</h3>' + tabela(['Parâmetro', 'Valor'], gerais.map(([k, n]) => [n, num(k, p[k])]));
    html += `<p class="nota">Os valores padrão são pontos de partida indicativos, sem fonte oficial. Para estudo, troque por referências (SINAPI, SICRO, contratos de obras comparáveis) e anote a fonte.</p>
      <div class="rodape-modal"><button id="parRestaurar">Restaurar padrão</button></div>`;
    abrirModal('Parâmetros', html);
    document.querySelectorAll('[data-p]').forEach(inp => inp.onchange = () => {
      const v = parseFloat(inp.value);
      if (!isFinite(v) || v < 0) { inp.value = ''; return; }
      commit();
      const chaves = inp.dataset.p.split('.');
      let o = p;
      chaves.slice(0, -1).forEach(k => o = o[k] = (o[k] && typeof o[k] === 'object') ? o[k] : {});
      o[chaves.at(-1)] = v;
      render();
    });
    $('#parRestaurar').onclick = () => { commit(); estado.params = C.parametrosPadrao(); render(); parametros(); };
  };

  // ----- busca de local (Nominatim) -----
  $('#bBusca').onclick = () => {
    abrirModal('Buscar local', '<form id="fBusca" style="display:flex;gap:8px"><input id="qBusca" placeholder="Cidade, bairro ou endereço" style="flex:1;padding:8px" required><button>Buscar</button></form><div id="resBusca"></div>');
    $('#qBusca').focus();
    $('#fBusca').onsubmit = async ev => {
      ev.preventDefault();
      const out = $('#resBusca');
      out.textContent = 'Buscando…';
      try {
        const resp = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=8&q=' + encodeURIComponent($('#qBusca').value));
        const lista = await resp.json();
        out.innerHTML = lista.length ? lista.map((r, i) => `<p><button data-i="${i}">Ir</button> ${esc(r.display_name)}</p>`).join('') : '<p>Nada encontrado.</p>';
        out.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
          const r = lista[b.dataset.i]; modal.close();
          if (r.boundingbox) mapa.fitBounds([[+r.boundingbox[0], +r.boundingbox[2]], [+r.boundingbox[1], +r.boundingbox[3]]]);
          else mapa.setView([+r.lat, +r.lon], 14);
        });
      } catch (e) { out.textContent = 'Falha na busca: ' + e.message; }
    };
  };

  // ---------- arquivos ----------
  function baixar(nome, texto, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
    a.download = nome.replace(/[\\/:*?"<>|]/g, '_'); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function geojson() {
    const r = C.relatorio(estado);
    const feats = r.linhas.map(l => {
      const src = estado.linhas.find(x => x.id === l.id);
      return { type: 'Feature', geometry: { type: 'LineString', coordinates: src.pts.map(p => [p[1], p[0]]) },
        properties: { tipo: 'linha', id: l.id, nome: l.nome, modo: l.modo, cor: l.cor, km: +l.km.toFixed(3), obra_mi: +l.obra.toFixed(2), pax_dia: Math.round(l.paxDia), frota: l.frota, pphpd: Math.round(l.pphpd), insercoes: src.segs.map(s => s.ins) } };
    });
    for (const l of r.linhas) for (const e of l.estacoes) {
      const src = estado.estacoes.find(x => x.id === e.id);
      feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [src.lng, src.lat] },
        properties: { tipo: 'estacao', id: e.id, nome: e.nome, linha: l.nome, insercao: e.ins, populacao: Math.round(e.populacao), embarques_dia: Math.round(e.embarques), custo_mi: e.custo } });
    }
    return JSON.stringify({ type: 'FeatureCollection', features: feats }, null, 1);
  }
  function importarGeojson(gj) {
    let n = 0;
    commit();
    for (const f of gj.features || []) {
      const g = f.geometry || {}, pr = f.properties || {};
      const partes = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const coords of partes) {
        if (!coords || coords.length < 2) continue;
        const modo = C.MODOS[pr.modo] ? pr.modo : 'onibus';
        const pts = coords.map(c => [+c[1], +c[0]]).filter(p => isFinite(p[0]) && isFinite(p[1]));
        if (pts.length < 2) continue;
        const ins = C.MODOS[modo].ins[0];
        estado.linhas.push({ id: uid('L'), nome: String(pr.nome || pr.name || pr.linha || pr.ref || 'Importada ' + (n + 1)), modo, cor: /^#[0-9a-f]{6}$/i.test(pr.cor || pr.color || '') ? (pr.cor || pr.color) : C.MODOS[modo].cor, pts, segs: pts.slice(1).map(() => ({ ins })), singela: false });
        n++;
      }
    }
    return n;
  }

  let acaoArquivo = null;
  $('#bArquivo').onclick = () => { $('#menuArquivo').hidden = !$('#menuArquivo').hidden; };
  document.querySelectorAll('[data-acao]').forEach(b => b.onclick = () => {
    $('#menuArquivo').hidden = true;
    const a = b.dataset.acao;
    if (a === 'salvarJson') baixar(estado.nome + '.json', JSON.stringify(estado), 'application/json');
    else if (a === 'geojson') baixar(estado.nome + '.geojson', geojson(), 'application/geo+json');
    else if (a === 'abrirJson' || a === 'importarGeojson') { acaoArquivo = a; $('#arquivo').value = ''; $('#arquivo').click(); }
    else if (a === 'enquadrar') { const pts = estado.linhas.flatMap(l => l.pts); if (pts.length) mapa.fitBounds(L.latLngBounds(pts), { padding: [60, 60] }); }
    else if (a === 'nova') { commit(); const v = estado.visao; estado = novoEstado(); estado.visao = v; sel = null; fecharPainel(); render(); }
  });
  $('#arquivo').onchange = async ev => {
    const f = ev.target.files[0];
    if (!f) return;
    let dados;
    try { dados = JSON.parse(await f.text()); } catch (e) { alertaDica('Arquivo não é JSON válido.'); return; }
    if (acaoArquivo === 'abrirJson') {
      if (!Array.isArray(dados.linhas) || !Array.isArray(dados.estacoes)) { alertaDica('Este arquivo não é uma rede do planejador.'); return; }
      commit();
      estado = Object.assign(novoEstado(), dados);
      estado.conexoes = estado.conexoes || [];
      estado.params = Object.assign(C.parametrosPadrao(), dados.params);
    } else {
      const n = importarGeojson(dados);
      alertaDica(n + ' linha(s) importada(s). Ajuste modal e inserção de cada uma no painel.');
    }
    sel = null; fecharPainel(); render();
    const pts = estado.linhas.flatMap(l => l.pts);
    if (pts.length) mapa.fitBounds(L.latLngBounds(pts), { padding: [60, 60] });
  };

  // ---------- atalhos ----------
  $('#nomeRede').onchange = e => { commit(); estado.nome = e.target.value.trim() || 'Rede'; render(); };
  $('#bDesfazer').onclick = () => voltar(passado, futuro);
  $('#bRefazer').onclick = () => voltar(futuro, passado);
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, select, textarea') || modal.open) return;
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); voltar(passado, futuro); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'y') { e.preventDefault(); voltar(futuro, passado); return; }
    if (rascunho) {
      if (['Enter', 'Backspace', ' '].includes(e.key)) e.preventDefault(); // não aciona o botão com foco
      if (e.key === 'Enter') concluirRascunho();
      else if (e.key === 'Escape') setFerr('selecionar');
      else if (e.key === 'Backspace') { rascunho.pts.pop(); desenharRascunho(); }
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'v' || e.key === 'Escape') setFerr('selecionar');
    else if (k === 'l') setFerr('linha');
    else if (k === 's') setFerr('estacao');
    else if (k === 'c') setFerr('conexao');
  });

  render();
})();
