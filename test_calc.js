// Teste do núcleo de cálculo: node test_calc.js
const assert = require('assert');
const C = require('./calc.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// 1 grau de latitude ~ 111,2 km
near(C.distKm([0, 0], [1, 0]), 111.2, 0.1, 'distKm');

// Projeção no meio de um trecho
const pts = [[-3.10, -60.02], [-3.10, -60.00]];
const pr = C.projetar(pts, [-3.101, -60.01]);
near(pr.ponto[1], -60.01, 1e-9, 'projetar lng');
near(pr.km, C.distKm(pts[0], pts[1]) / 2, 1e-3, 'projetar km');

const par = C.parametrosPadrao();
const km = C.comprimentoKm(pts);
const estado = {
  params: par,
  linhas: [{ id: 'L1', nome: 'Teste', modo: 'metro', cor: '#000', pts, segs: [{ ins: 'tunel', met: 'natm' }], singela: false }],
  estacoes: [
    { id: 'E1', linha: 'L1', nome: 'A', ins: 'tunel', km: 0 },
    { id: 'E2', linha: 'L1', nome: 'B', ins: 'tunel', km, osm: { residenciais: 1000 } },
  ],
  conexoes: [],
};
const r = C.relatorio(estado);
const l = r.linhas[0];

near(l.obraVia, km * 800, 1e-6, 'custo túnel NATM');
near(l.obraEst, 2 * 280, 1e-9, 'custo estações');
near(l.estacoes[1].populacao, 1000 * 3.2, 1e-9, 'população OSM');
near(l.estacoes[0].populacao, 5000 * Math.PI * 0.8 ** 2, 1e-6, 'população densidade');
near(l.pphpd, 20 * 1500, 1e-9, 'PPHPD');
assert.strictEqual(l.frota, Math.ceil(Math.ceil((2 * km / 40 * 60 + 10) / 3) * 1.1), 'frota');

// Via singela reduz o custo da via
estado.linhas[0].singela = true;
near(C.relatorio(estado).linhas[0].obraVia, km * 800 * 0.65, 1e-6, 'singela');

console.log('ok: todos os testes passaram');
