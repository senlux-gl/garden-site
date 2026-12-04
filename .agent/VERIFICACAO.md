# Garden: final do funil (04/12/2026)

Escopo autorizado: WhatsApp na mesma aba no celular, CTA final para solicitar visita, visitas até 17h30. Preservadas coleta de nome e telefone, medição e layout. Implementação pelo Claude Code; revisão de diff e testes repetidos pelo Ícaro.

Provas locais: 19 testes Playwright passaram, zero falhas; 153 links locais sem quebra; todos os JS passaram em node --check. Capturas de 390 e 1440 revisadas com vision e aprovadas. Testes bloqueiam cadastro/WhatsApp/medição externos. Chromium com emulação de user agent; não equivale a teste num iPhone físico.

Site estático: não há etapa de compilação. GitHub Pages publica main na raiz.

Rollback: reverter o commit desta alteração numa branch nova, abrir PR, mergear após testes e aguardar Pages; conferir js/garden-funil.js e os horários no domínio. Base anterior: aee3889ca40a3401bc0f9b790a6246e72159062c. Não sobrescrever main ou forçar push.
