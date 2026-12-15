# NEX · Planejador de Redes de Transporte

Ferramenta de estudo para desenhar redes de transporte coletivo sobre o mapa e estimar custo de obra, demanda e operação. Código próprio da NEX, para uso pessoal e de estudo.

## Como abrir

Página estática, sem instalação. Rode um servidor local na pasta:

```
python -m http.server 8765
```

e abra `http://localhost:8765`. Abrir o `index.html` direto também funciona, mas alguns navegadores bloqueiam as consultas externas fora de um servidor.

## Funções

- **Traçado:** linhas de metrô, trem, monotrilho, VLT, BRT, ônibus, aquaviário e teleférico. Clique para pôr pontos; Enter conclui; Backspace apaga o último; Esc cancela. Ônibus e BRT podem seguir as ruas (roteamento OSRM).
- **Trechos:** clique num trecho para definir a inserção (superfície, elevado, túnel) e, no túnel, o método (TBM, NATM, vala a céu aberto). Via singela por linha.
- **Estações:** clique sobre a linha. Cada estação tem inserção, raio de captação e população estimada (densidade padrão ou contagem de edifícios do OpenStreetMap).
- **Conexões a pé** entre estações, com distância e tempo de caminhada.
- **Relatórios:** resumo da rede, custos de obra por linha e por inserção, demanda (passageiros/dia, pico no sentido, ocupação), operação (tempo de viagem, ciclo, frota, PPHPD) e ranking de estações. Cada aba exporta CSV e imprime em PDF.
- **Parâmetros editáveis:** velocidade, lugares por veículo, raio, intervalo, captura, custo por km e por estação, fatores de pico.
- **Arquivos:** salva sozinho no navegador; baixa/abre a rede em `.json`; exporta GeoJSON para SIG; importa linhas de um GeoJSON.
- Desfazer/refazer (Ctrl+Z / Ctrl+Y).

## Limites

- Os custos e taxas padrão são **indicativos e não têm fonte oficial**. Calibre em Parâmetros com SINAPI, SICRO ou contratos de obras comparáveis antes de usar números em estudo.
- A demanda é **potencial**, não observada: população no raio × viagens por pessoa × taxa de captura. Áreas de captação sobrepostas contam em dobro.
- A contagem do OSM depende de quão completo está o mapeamento no local.
- Usa serviços públicos gratuitos (tiles do OpenStreetMap, Nominatim, Overpass, OSRM, imagens Esri), sujeitos às regras de uso de cada um. Uso leve e manual.

## Arquivos

- `index.html`, `style.css`: interface.
- `calc.js`: cálculos (geometria, custo, demanda, operação).
- `app.js`: mapa, ferramentas, painéis e relatórios.
- `test_calc.js`: teste dos cálculos (`node test_calc.js`).
