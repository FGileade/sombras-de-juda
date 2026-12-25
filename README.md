# Sombras de Judá — A Saga de Davi e os Valentes

Jogo original de **estratégia tática e furtividade em tempo real com câmera isométrica 2D**, inspirado em *Desperados: Wanted Dead or Alive* e fiel às narrativas bíblicas de **1 e 2 Samuel**.

## Jogar Agora

- **Link funcional (GitHub Pages):** https://fgileade.github.io/sombras-de-juda/
- **Código-fonte completo:** https://github.com/FGileade/sombras-de-juda

## As 5 Fases Bíblicas Completas

1. **Fase 1 — A Fuga de Gibeá** (*1 Samuel 19:11–18*): Noite nas vielas de Gibeá; Davi e Abisai escapam dos vigias de Saul com o disfarce preparado por Mical rumo a Ramá.
2. **Fase 2 — O Santuário de Nobe** (*1 Samuel 21:1–9*): Alvorada em Nobe; Davi, Abisai e Eleazar recuperam os Pães Consagrados e a Espada de Golias sob a vigilância de Doegue, o edomita.
3. **Fase 3 — A Cisterna de Belém** (*2 Samuel 23:13–17*): Entardecer sob ocupação filisteia; os valentes Abisai, Eleazar e Sama sabotam o shofar inimigo, tiram água da Cisterna de Belém e regressam a Adulão.
4. **Fase 4 — A Caverna de En-Gedi** (*1 Samuel 24:1–15*): Desfiladeiro e oásis de En-Gedi com os 4 heróis reunidos; cortar a ponta do manto do rei Saul dentro da caverna sem feri-lo e subir ao rochedo superior.
5. **Fase 5 — A Colina de Haquilá** (*1 Samuel 26:1–16*): Madrugada no arraial circular fortificado (*ma'gal*); apagar braseiros, coordenar ações sincronizadas, tomar a Lança e a Bilha de Água à cabeceira de Saul sem feri-lo e recuar ao cume oposto.

## Os 4 Personagens e Habilidades Únicas

- **Davi (O Ungido):** `Q` Funda de Pedra (distrai no chão, atordoa guardas ou derruba ânforas) • `W` Harpa de Judá (melodia em área que atrai guardas) • `E` Golpe Silencioso.
- **Abisai (O Sombrio):** `Q` Salto das Sombras (avanço furtivo rápido) • `W` Lança de Gancho (apaga braseiros ou aciona armadilhas à distância) • `E` Imobilização Rápida (carrega corpos mais rápido).
- **Eleazar (O Guardião):** `Q` Assobio de Emboscada (atrai 1 guarda isolado) • `W` Muralha de Bronze (escudo por 5s + derruba até 2 inimigos) • `E` Subjugar Capitão (único capaz de imobilizar Capitães blindados de uma vez).
- **Sama (O Batedor):** `Q` Laço de Corda (armadilha oculta no chão) • `W` Olho de Águia (revela todos os cones de visão por 8s) • `E` Sabotagem de Shofar / Golpe Silencioso.

## Controles

| Ação | Comando |
| --- | --- |
| Selecionar herói individual / múltiplo | `1`–`4`, clique no retrato, `TAB`, `A` (todos) ou arrastar caixa |
| Mover / Interagir / Golpe silencioso | `Clique Esquerdo` |
| Correr (gera ruído detectável) | `Duplo Clique Esquerdo` |
| Fixar cone de visão de um guarda / Mover câmera | `Clique Direito` (clique no inimigo ou arrastar) |
| Agachar (invisível na zona listrada e atrás de muretas) | `C` |
| Habilidades do herói selecionado | `Q`, `W`, `E` |
| Modo Tático (Plano Coordenado — congela tempo) | `ESPAÇO` |
| Executar todas as ordens planejadas em sincronia | `ENTER` |
| Limpar plano tático | `BACKSPACE` |
| Mostrar/ocultar todos os cones de visão | `V` |
| Soltar corpo carregado | `G` (ou clique em arbusto/poço para ocultar) |
| Câmera (mover / zoom / centralizar no herói) | `Setas` / `Scroll` / `F` / clique no Minimapa |
| Salvamento rápido / Carregar | `F5` / `F9` |
| Reiniciar fase / Mutar áudio / Ajuda | `R` / `M` / `H` |

## Tecnologias Utilizadas

- **TypeScript 5.7** + **Vite 6.4** (build estático otimizado em nuvem com inline das ilustrações)
- **HTML5 Canvas 2D + Atlas de Texturas HD Procedural** (ladrilhos pré-processados com alvenaria, musgo, paralelepípedos, areia ondulada, tapete brocado, sombras projetadas, raycasting de cones de visão em duas zonas, prévia de rotas de patrulha, rastreamento de pegadas na areia/terra, iluminação noturna dinâmica e minimapa interativo)
- **Web Audio API** (síntese procedural de trilha modal judaica em escala D Hijaz dinâmica por nível de alarme + percussão/shaker + efeitos sonoros foley + controle separado de música/áudio)
- **Vitest 2.1** (14 testes automatizados cobrindo projeção isométrica, LOS, furtividade, pegadas, diálogos, medalhas e integridade/navegabilidade das 5 fases)
- **GitHub Pages** (hospedagem estática gratuita)

## Recursos Open Source e Licenças

- **Vite** — MIT License
- **TypeScript** — Apache-2.0 License
- **Vitest** — MIT License
- **Google Fonts (`Cinzel`, `Crimson Pro`, `Inter`)** — SIL Open Font License (OFL 1.1)
- **Artes pintadas originais (geradas por IA durante o desafio e recortadas em WebP com canal alfa):** capa principal (`title_banner.jpg`), 4 retratos dos heróis (`portrait_*.jpg`) e 6 sprites isométricos arquitetônicos/vegetação (`prop_house.webp`, `prop_tent_red.webp`, `prop_tent_blue.webp`, `prop_watchtower.webp`, `prop_tree_olive.webp`, `prop_bush.webp`), sem uso de ativos de jogos comerciais.
- **Motor isométrico, atlas de texturas HD, mapas, IA e áudio procedural** — 100% código original sob MIT License.

## Como Executar Localmente

```bash
npm install
npm run dev      # Servidor de desenvolvimento
npm test         # Suite automatizada Vitest (13 testes)
npm run build    # Build de produção em dist/
```
