# Continuação: Planejador de Redes NEX

Estado em 15/12/2026.

## O que é

Ferramenta web estática (Leaflet + OpenStreetMap) para traçar redes de transporte coletivo e estimar custo de obra, demanda potencial e operação, com relatórios. Identidade NEX (teal #0097B2, petróleo #0B3B47, laranja #F2A541, Arial, logo em `assets/nex_logo.png`).

- Repositório público: https://github.com/dsalcodaa/planejador-transporte-nex
- Site (GitHub Pages, branch `main`, raiz): https://dsalcodaa.github.io/planejador-transporte-nex/
- Para atualizar o site: commit e push em `main`; o Pages republica em ~1 min.

## Decisões

- Inspirado no MetroSystem (metrosystemgame.com), mas com código e visual próprios, escritos do zero. Não copiar código, nome nem visual dele. Os relatórios do MetroSystem são pagos e não foram vistos: os nossos foram desenhados a partir da descrição pública.
- Uso pessoal e de estudo, sem venda.
- O repositório começou privado; ficou público em 15/12/2026 porque o plano gratuito do GitHub não oferece Pages em repositório privado.
- Os dados das 238 linhas da Sinetram não entram no repositório sem confirmar que a autorização cobre republicação. O app importa GeoJSON local (Arquivo > Importar linhas).
- Mapas "Claro" e "Escuro" usam os tiles do OSM com filtro CSS: os tiles da CARTO passaram a exigir chave.

## Como funciona o cálculo (`calc.js`)

- **Custo de obra:** km de cada trecho × R$ mi/km pelo modal e pela inserção (túnel: TBM, NATM ou vala). Via singela = 65% da dupla. Mais um custo fixo por estação, pela inserção.
- **Demanda potencial:** população no raio de captação × 1,8 viagens/pessoa/dia × taxa de captura do modal. A população vem da densidade padrão (5.000 hab/km²), da densidade digitada na estação, ou da contagem de edifícios do OSM × 3,2 pessoas.
- **Operação:** ciclo = ida e volta na velocidade comercial + 5 min de manobra por terminal; frota = ciclo ÷ intervalo + 10% de reserva; PPHPD = (60 ÷ intervalo) × lugares por veículo. Pico = 10% do dia, 60% no sentido mais carregado; ocupação = pico ÷ PPHPD.
- Todos esses valores são editáveis em Parâmetros.

## Testes feitos

- `node test_calc.js`: distância, projeção na linha, custos de túnel, estação e via singela, população, PPHPD e frota. Passa.
- No navegador (local): desenhar linha de metrô e BRT, estações, trecho em túnel NATM e elevado, conexão a pé, as 5 abas de relatório, edição de parâmetro, desfazer, busca de local (Nominatim) e contagem do OSM (Overpass).
- No site publicado: carrega o mapa sem erro de script (só falta `favicon.ico`).

## Problemas resolvidos

- Trecho tracejado (túnel) não recebia clique nos vãos: há uma faixa invisível de 16 px para o clique.
- Enter durante o desenho acionava o botão com foco e reiniciava a linha: o Enter agora é bloqueado no desenho.
- Em Manaus quase nenhum prédio tem tipo residencial no OSM: a contagem usa todos os edifícios, menos os de uso claramente não residencial; `building=yes` conta como moradia.
- O Overpass público responde 502 quando lota: o app tenta 4 vezes, com espera de 0, 3, 6 e 12 s.

## Pendências

- Calibrar os custos padrão com fonte (SINAPI, SICRO, contratos de obras comparáveis). Hoje são indicativos, sem fonte.
- Testar "Concluir seguindo as ruas" (OSRM) e a impressão em PDF.
- Áreas de captação sobrepostas contam a população em dobro (`shortcut` em `calc.js`).
- Falta `favicon.ico`.
- Decidir se os dados da Sinetram podem ir para o site.

## Próximas etapas possíveis

- Animação dos veículos em tempo real.
- Edição de vértices de uma linha já desenhada (hoje dá para estender, inverter e excluir).
- Demanda com população do Censo 2022 por setor censitário, em vez de densidade ou contagem do OSM.
- Matriz origem-destino e carregamento por trecho.
