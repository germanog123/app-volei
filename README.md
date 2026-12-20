# App Vôlei — versão 0.2

Web app/PWA em português, React + TypeScript + Tailwind + Supabase. Organização dos encontros, listas, times, partidas, ranking, quadras, pagamentos e regras. **Sem login, cadastro de contas, convite ou perfil administrador.**

## Testar localmente
Instale Node.js 22.12+ (recomendado 24 LTS) e npm.
```sh
npm ci
npm run dev
```
Abra o endereço indicado pelo Vite. Sem configurar Supabase, o app inicia em branco em modo local: nenhuma pessoa, encontro, time ou resultado de exemplo. Importe a lista real ou crie um encontro e adicione os nomes. As alterações desse modo ficam na memória da sessão e não são compartilhadas. O arquivo HTML demonstrativo separado permite testar o mesmo fluxo sem instalar Node.

## Configurar o banco compartilhado (sem autenticação)
1. Crie um **projeto Supabase novo** em https://supabase.com/dashboard. A versão anterior tinha esquema de autenticação diferente; não execute este script sobre um banco existente. Se já houver dados da versão anterior, faça backup e planeje uma migração antes de continuar.
2. Em SQL Editor, execute o arquivo `supabase/schema.sql` inteiro, uma única vez. Ele cria o banco, operações RPC, políticas de RLS de **leitura aberta** e publicação Realtime. A quadra inicial São Domingos (R$ 100/h) e as regras combinadas vêm configuradas. Não há usuários, convites ou exemplos de jogadores pré-cadastrados.
3. Obtenha a URL do projeto e a chave **publishable/anon** (chave pública). Copie `.env.example` para `.env.local`, preenchendo `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Jamais coloque service_role, secret key ou senha do banco no frontend.
4. Reinicie o Vite. A aplicação deve abrir diretamente no Início, com o estado de conexão em vez de "Modo local".
5. Não habilite login, e-mail, magic link, convite ou autenticação anônima: o app usa diretamente a role pública `anon` para consultar dados e chamar as operações validadas no servidor.

**Atenção — acesso aberto deliberado:** qualquer visitante do aplicativo e qualquer pessoa com acesso à API pública do projeto pode consultar e executar as operações de edição expostas. Não há identidade individual, separação de permissões nem garantia de que somente o grupo realizará alterações; não é uma URL secreta nem um mecanismo de segurança. Não grave CPF, telefone, e-mail, chaves Pix pessoais ou outros dados sensíveis. Se usar Pix, prefira chave aleatória destinada ao grupo e confirme a autorização do titular. Não exponha a chave administrativa do Supabase. O banco é a fonte de verdade, com validação, transações e RLS; não há permissão de alteração direta das tabelas por anon, somente as RPCs definidas. O histórico de ações não identifica quem realizou alterações. Faça backups e estabeleça combinados de uso.

## GitHub e Vercel
Crie um repositório privado vazio em https://github.com/new (os testes reproduzem a formatação das listas, com nomes anonimizados; não publique o repositório). Não inclua `.env.local` ou segredos.
```sh
git init
git add .
git commit -m "App Vôlei 0.2 - acesso sem login"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
git push -u origin main
```
Na Vercel (https://vercel.com/new), importe o repositório: framework Vite, build `npm run build`, saída `dist`, instalação `npm ci`. Adicione as duas variáveis públicas do Supabase (Production e, se desejado, Preview). Faça deploy, abra a URL HTTPS e verifique a conexão. O acesso será aberto, sem qualquer cadastro, conta ou convite. A cada alteração aprovada na branch main, a integração recompila e publica. A hospedagem não depende de computador ligado, VPN ou Tailscale.

Instalação PWA: em iOS, Safari → Compartilhar → Adicionar à Tela de Início. Android, Windows/macOS: usar a opção de instalação do navegador compatível. Manifesto, ícones, service worker e cache dos recursos da interface incluídos. Planos gratuitos e políticas dos serviços podem mudar; confira seus limites.

## Fluxo de uso
- **Início → Importar lista:** cole a mensagem completa (com data, horário, preço, local e listas) ou simplificada (nomes numerados, sem cabeçalho de presença, com "Próximos"). O importador lê posições preenchidas, ignora vagas vazias, distingue espera, detecta observações de desistência, reconhece nomes iguais independentemente de acento, capitalização e espaçamento, e conserva nomes semelhantes distintos. Ano ausente deve ser confirmado. Campos de horário, quadra e preço ausentes podem ficar a definir; a data é necessária para criar o encontro. Não é aplicado valor ou horário presumido. O mínimo inicial de 12 e a capacidade inicial de 18 seguem a regra do grupo, salvo mínimo ou capacidade explícitos e edição manual.
- **Lista:** escolha o encontro, digite o nome de um jogador e selecione automático, presença ou espera. Nomes já existentes serão reutilizados sem cadastro. Clique em Desistência para aplicar a regra das quatro horas (somente quando existir horário definido) e promover o próximo da fila. Clique no X para excluir uma entrada indevida, sem cobrança de desistência. É possível reincluir quem saiu, alterar a ordem de espera e copiar a lista.
- **Times:** escolha a quantidade ou tamanho desejado, sorteie e toque no nome de um jogador; toque em outro de um time diferente para trocar os dois mantendo o tamanho dos times. Um botão separado permite mover apenas um jogador, sem troca. Salve a formação. Nova formação arquiva a anterior, preservando resultados. Alterações na lista posterior a um sorteio não modificam automaticamente uma escalação já confirmada; revise-a antes de iniciar partida.
- **Placar:** todos podem iniciar, lançar, corrigir, desfazer, finalizar ou cancelar partidas. Defina equipes, jogadores efetivos, alvo (inicialmente 21) e diferença (2). Toque em uma metade para registrar um ponto. Há rodízio opcional; o alvo/diferença mostram alerta, mas a finalização é manual.
- **Ranking:** calculado a partir de partidas concluídas e escalações congeladas. Correção de resultado recalcula indicadores.
- **Pagamentos:** divisão em centavos, status manual, Pix opcional, fechamento e reabertura dos valores. Horário ou preço ausente não produz cobrança estimada. O valor/hora é gravado no encontro, de forma que alterações futuras de preço da quadra não mudam eventos anteriores.
- **Histórico:** consulta encontros finalizados, resultados e escalações, exportando CSV. É possível reabrir o encontro para ajustes necessários.
- **Regras:** todos os visitantes podem editar. Tema claro/escuro, detalhes em amarelo e laranja.

## Validação
```sh
npm test
node tests/db.test.mjs
npm run build
```
O parser é testado com a formatação das duas listas enviadas, usando identificadores anonimizados exclusivamente nos testes. O teste de PostgreSQL usa PGlite e configura somente as roles anon/authenticated, sem usuários de Auth. Valida leitura e RPCs anônimas, bloqueio de escrita direta, reutilização de nomes, inclusão e exclusão, substituição, alterações de times com histórico preservado, placar idempotente, correção e custos indefinidos. O teste de interface requer o dev server ativo e Chromium: `npx playwright install chromium` e `node tests/ui.test.mjs` (ou informar CHROMIUM_PATH/TEST_URL).

## Antes de publicar
- [ ] Criar banco novo, configurar as duas variáveis públicas e publicar em ambiente de homologação.
- [ ] Abrir a mesma URL em dois celulares sem login e verificar sincronização de lista, times, placar e pagamento.
- [ ] Testar reconexão e fila temporária de pontos; comandos são registrados com identificadores únicos, evitando duplicação. Após recarregar offline, o app não dispõe de toda a base de dados.
- [ ] Instalar no iOS e Android e verificar desempenho e interface.
- [ ] Confirmar que todos concordam com a exposição dos nomes e demais informações pelo modelo de acesso aberto.
- [ ] Verificar backups, limites, disponibilidade e privacidade.

**Escopo:** compilação/testes locais não significam que o app já esteja hospedado. A configuração do Supabase real, publicação e testes em dispositivos reais ainda dependem da implantação. O aplicativo não processa pagamentos; alterações ao vivo simultâneas exigem coordenação. Se houver comandos de placar offline para uma partida encerrada remotamente, a fila ficará explícita, exigindo conciliação do responsável pelo jogo. Não há disponibilidade offline completa.
