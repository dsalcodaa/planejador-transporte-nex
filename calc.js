// Núcleo de cálculo: geometria, custo de obra, demanda e operação.
// Funções puras, usadas pelo navegador (window.Calc) e pelo teste em Node.
(function (root) {
  'use strict';

  // Valores iniciais INDICATIVOS, sem fonte oficial: calibrar em "Parâmetros" antes de usar em estudo.
  const MODOS = {
    metro:      { nome: 'Metrô',        cor: '#0B3B47', vel: 40, cap: 1500, raio: 800, headway: 3,   captura: 0.12, ins: ['tunel', 'elevado', 'superficie'] },
    trem:       { nome: 'Trem',         cor: '#5B6770', vel: 55, cap: 1800, raio: 1000, headway: 5,  captura: 0.10, ins: ['superficie', 'elevado', 'tunel'] },
    monotrilho: { nome: 'Monotrilho',   cor: '#7A4FA0', vel: 38, cap: 1000, raio: 700, headway: 3,   captura: 0.10, ins: ['elevado'] },
    vlt:        { nome: 'VLT',          cor: '#2E8B57', vel: 25, cap: 400,  raio: 500, headway: 5,   captura: 0.08, ins: ['superficie', 'elevado', 'tunel'] },
    brt:        { nome: 'BRT',          cor: '#F2A541', vel: 30, cap: 160,  raio: 600, headway: 2,   captura: 0.08, ins: ['superficie', 'elevado'] },
    onibus:     { nome: 'Ônibus',       cor: '#0097B2', vel: 20, cap: 80,   raio: 300, headway: 10,  captura: 0.05, ins: ['superficie'] },
    aquaviario: { nome: 'Aquaviário',   cor: '#1F5FA8', vel: 35, cap: 400,  raio: 600, headway: 20,  captura: 0.05, ins: ['agua'] },
    teleferico: { nome: 'Teleférico',   cor: '#C0392B', vel: 18, cap: 10,   raio: 500, headway: 0.2, captura: 0.06, ins: ['aereo'] },
  };

  const INSERCOES = { superficie: 'Superfície', elevado: 'Elevado', tunel: 'Túnel', agua: 'Hidrovia', aereo: 'Cabo aéreo' };
  const METODOS = { tbm: 'Tuneladora (TBM)', natm: 'NATM', vca: 'Vala a céu aberto' };

  // R$ milhões por km de via dupla. Túnel varia pelo método.
  const CUSTO_KM = {
    metro:      { superficie: 180, elevado: 380, tunel: { tbm: 950, natm: 800, vca: 620 } },
    trem:       { superficie: 120, elevado: 320, tunel: { tbm: 900, natm: 760, vca: 600 } },
    monotrilho: { elevado: 280 },
    vlt:        { superficie: 90, elevado: 260, tunel: { tbm: 700, natm: 600, vca: 480 } },
    brt:        { superficie: 40, elevado: 160 },
    onibus:     { superficie: 0 },
    aquaviario: { agua: 0.5 },
    teleferico: { aereo: 90 },
  };
  // R$ milhões por estação, pela inserção.
  const CUSTO_ESTACAO = {
    metro:      { superficie: 60, elevado: 140, tunel: 280 },
    trem:       { superficie: 40, elevado: 110, tunel: 250 },
    monotrilho: { elevado: 90 },
    vlt:        { superficie: 6, elevado: 60, tunel: 180 },
    brt:        { superficie: 8, elevado: 40 },
    onibus:     { superficie: 0.08 },
    aquaviario: { agua: 18 },
    teleferico: { aereo: 45 },
  };

  function parametrosPadrao() {
    return {
      modos: JSON.parse(JSON.stringify(MODOS)),
      custoKm: JSON.parse(JSON.stringify(CUSTO_KM)),
      custoEstacao: JSON.parse(JSON.stringify(CUSTO_ESTACAO)),
      fatorSingela: 0.65,      // via singela custa esta fração da dupla
      densidade: 5000,         // hab/km² usada quando a estação não tem dado do OSM
      pessoasPorEdificio: 3.2, // converte edifícios residenciais do OSM em população
      viagensPorPessoa: 1.8,   // viagens/dia por habitante
      fatorPico: 0.10,         // fração das viagens diárias na hora pico
      fatorSentido: 0.60,      // fração do pico no sentido mais carregado
      retorno: 5,              // min de manobra em cada terminal
      reserva: 0.10,           // frota reserva
      diasAno: 300,            // dias úteis equivalentes por ano
    };
  }

  const R = 6371.0088;
  function distKm(a, b) {
    const rad = Math.PI / 180, dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function comprimentoKm(pts) {
    let s = 0;
    for (let i = 1; i < pts.length; i++) s += distKm(pts[i - 1], pts[i]);
    return s;
  }

  // Projeta p na polilinha; devolve ponto, índice do trecho e km desde o início.
  function projetar(pts, p) {
    const kx = Math.cos(p[0] * Math.PI / 180); // plano local, bom para distâncias urbanas
    let best = null, acum = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const ax = a[1] * kx, ay = a[0], bx = b[1] * kx, by = b[0], px = p[1] * kx, py = p[0];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
      const q = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      const d = distKm(p, q), seg = distKm(a, b);
      if (!best || d < best.dist) best = { ponto: q, trecho: i - 1, km: acum + t * seg, dist: d };
      acum += seg;
    }
    return best;
  }

  function custoTrecho(par, linha, i, km) {
    const seg = linha.segs[i] || {}, tab = par.custoKm[linha.modo] || {};
    let v = tab[seg.ins];
    if (v && typeof v === 'object') v = v[seg.met || 'tbm'];
    return km * (v || 0) * (linha.singela ? par.fatorSingela : 1);
  }

  function custoEstacao(par, linha, est) {
    return ((par.custoEstacao[linha.modo] || {})[est.ins]) || 0;
  }

  function populacaoCaptacao(par, linha, est) {
    const raio = par.modos[linha.modo].raio / 1000;
    if (est.osm && est.osm.residenciais != null) return est.osm.residenciais * par.pessoasPorEdificio;
    return (est.densidade || par.densidade) * Math.PI * raio * raio;
  }

  // shortcut: áreas de captação sobrepostas contam em dobro; trocar por união de buffers se a rede ficar densa.
  function embarquesDia(par, linha, est) {
    return populacaoCaptacao(par, linha, est) * par.viagensPorPessoa * par.modos[linha.modo].captura;
  }

  function operacao(par, linha, km) {
    const m = par.modos[linha.modo], hw = linha.headway || m.headway;
    const ciclo = 2 * (km / m.vel) * 60 + 2 * par.retorno;
    const emOperacao = km > 0 ? Math.ceil(ciclo / hw) : 0;
    return {
      headway: hw,
      ciclo,
      frota: Math.ceil(emOperacao * (1 + par.reserva)),
      pphpd: (60 / hw) * m.cap,
      tempoViagem: (km / m.vel) * 60,
    };
  }

  function relatorio(estado) {
    const par = estado.params;
    const linhas = estado.linhas.map(l => {
      const ests = estado.estacoes.filter(e => e.linha === l.id).sort((a, b) => a.km - b.km);
      let km = 0, obraVia = 0;
      const porIns = {};
      for (let i = 1; i < l.pts.length; i++) {
        const d = distKm(l.pts[i - 1], l.pts[i]);
        km += d;
        obraVia += custoTrecho(par, l, i - 1, d);
        const s = l.segs[i - 1] || {}, k = s.ins === 'tunel' ? 'tunel_' + (s.met || 'tbm') : s.ins;
        porIns[k] = (porIns[k] || 0) + d;
      }
      const estacoes = ests.map(e => ({
        id: e.id, nome: e.nome, ins: e.ins, km: e.km,
        custo: custoEstacao(par, l, e),
        populacao: populacaoCaptacao(par, l, e),
        embarques: embarquesDia(par, l, e),
        fonte: e.osm && e.osm.residenciais != null ? 'OSM' : 'densidade',
      }));
      const obraEst = estacoes.reduce((s, e) => s + e.custo, 0);
      const paxDia = estacoes.reduce((s, e) => s + e.embarques, 0);
      const op = operacao(par, l, km);
      const picoSentido = paxDia * par.fatorPico * par.fatorSentido;
      return {
        id: l.id, nome: l.nome, modo: l.modo, cor: l.cor, singela: !!l.singela,
        km, porIns, nEstacoes: estacoes.length, estacoes,
        obraVia, obraEst, obra: obraVia + obraEst,
        custoPorKm: km ? (obraVia + obraEst) / km : 0,
        paxDia, paxAno: paxDia * par.diasAno, picoSentido,
        ocupacao: op.pphpd ? picoSentido / op.pphpd : 0,
        custoPorPaxDia: paxDia ? (obraVia + obraEst) * 1e6 / paxDia : 0,
        ...op,
      };
    });
    const tot = k => linhas.reduce((s, l) => s + l[k], 0);
    const porModo = {};
    for (const l of linhas) {
      const m = porModo[l.modo] || (porModo[l.modo] = { modo: l.modo, linhas: 0, km: 0, estacoes: 0, obra: 0, paxDia: 0, frota: 0 });
      m.linhas++; m.km += l.km; m.estacoes += l.nEstacoes; m.obra += l.obra; m.paxDia += l.paxDia; m.frota += l.frota;
    }
    return {
      linhas,
      porModo: Object.values(porModo),
      conexoes: estado.conexoes.length,
      total: { km: tot('km'), estacoes: tot('nEstacoes'), obra: tot('obra'), paxDia: tot('paxDia'), frota: tot('frota'), linhas: linhas.length },
    };
  }

  const api = { MODOS, INSERCOES, METODOS, parametrosPadrao, distKm, comprimentoKm, projetar, custoTrecho, custoEstacao, populacaoCaptacao, embarquesDia, operacao, relatorio };
  if (typeof module !== 'undefined') module.exports = api; else root.Calc = api;
})(this);
