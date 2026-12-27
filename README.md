# AppJogos

Use Node.js 22.12+ e npm. No Windows, se o PowerShell bloquear npm.ps1, use npm.cmd.

- Em um clone novo, rode `npm ci`.
- Para desenvolver, rode `npm run dev`. O Vite atualiza o React e o tsx reinicia o servidor ao editar local.ts.
- Para servir a versão compilada, rode `npm run build` e depois `npm start`.
- Execute um modo por vez. Use Ctrl+C para encerrar.
- Com o app rodando, execute `npm test` em outro terminal. O teste verifica HTML, consulta SQL e duas conexões WebSocket. A contagem inclui abas, sem identificar usuários.

## Confeitaria

Entre por **Jogar sozinho → Confeitaria** ou abra diretamente `/confeitaria/`. A página é uma entrada independente do Vite. Não precisa de conta, lobby ou banco remoto para jogar. O progresso fica no IndexedDB daquele navegador e origem. Limpar os dados do site apaga a partida.

Para testar offline, execute `npm run build` e sirva `dist/public` em HTTPS ou localhost. Abra a confeitaria online uma vez, confira a indicação de disponibilidade na pausa e guarde o endereço direto. Recarregue essa página sem rede. O cache cobre apenas o jogo. Uma nova versão aguarda o fechamento das abas da confeitaria para substituir a anterior.

Após o build, `node --test confeitaria.test.mjs` testa a simulação sem servidor. Veja [os créditos e licenças](THIRD_PARTY_ASSETS.md).

## Banco

Sem DATABASE_URL, o projeto usa PostgreSQL embarcado de desenvolvimento em 127.0.0.1:55432. A primeira execução inicializa o banco postgres. Os dados e a senha ficam em .local, ignorada pelo Git. Preserve essa pasta. A dependência embarcada é uma versão beta para desenvolvimento.

Para usar outro banco, copie .env.example para .env e preencha DATABASE_URL com a conexão do provedor. Em produção use NODE_ENV=production e DATABASE_URL.

## Rede

Acesse http://localhost:3000 ou use o IPv4 do computador na mesma rede privada. Consulte ipconfig caso o endereço mude. Se necessário, permita Node.js no Firewall do Windows somente para redes privadas. Use a versão compilada para compartilhar. Evite expor o servidor de desenvolvimento na internet.

## Vercel e Supabase

Importe a raiz do repositório na Vercel. Use as configurações do vercel.json e Fluid compute. Em Environment Variables, defina DATABASE_URL para Production usando a URI do Transaction pooler do Supabase (porta 6543). Codifique caracteres especiais da senha na URI. Nunca use o prefixo VITE_ para segredos. Use um banco separado para previews.

O primeiro acesso ao lobby cria app_jogos.presence em um esquema privado. O usuário do banco precisa poder criar esse esquema e a tabela. Cada instância atualiza sua contagem a cada 3 segundos enquanto houver conexões. Após interrupção abrupta, a contagem expira em 20 segundos. O Socket.IO reconecta automaticamente. Sem autenticação por enquanto.

Após publicar, abra /api/status e espere {"database":true}. No PowerShell defina $env:TEST_URL com a origem HTTPS sem barra final e rode npm test em um lobby sem outras entradas ou saídas.

## Perfis e salas

O nome e a cor ficam na sessão da aba. No modo local os demais jogadores ficam no mesmo dispositivo. No modo online, o servidor gera um código de seis dígitos, inclusive com zeros iniciais. Qualquer pessoa com esse código pode entrar enquanto a sala estiver ativa.

A primeira operação de sala cria app_jogos.players. A lista é sincronizada a cada dois segundos entre instâncias. Sair remove o perfil da sala. Se a conexão cair, o perfil continua ativo por 45 segundos desde a última atualização no banco. Sem jogadores ativos, o código deixa de dar acesso à sala. Registros inativos há mais de uma hora são limpos na inicialização do serviço de salas de uma nova instância.

O teste rooms.test.mjs cria duas salas temporárias. Para testar a comunicação entre instâncias, aponte TEST_URL e SECOND_URL para dois servidores conectados ao mesmo banco de desenvolvimento.
## Corrente

Para duas ou mais pessoas, cada uma no próprio celular. O líder configura de 1 a 9 vidas (padrão 1). O servidor sorteia a ordem e a primeira letra. Cada jogador tem 10 segundos para enviar uma palavra inédita. A última letra passa a ser a inicial exigida, sem distinção de acentos. O tempo das animações de passagem e explosão fica fora dos 10 segundos. Ao perder uma vida a letra é mantida. Quem fica sem vidas sai da fila. A última pessoa com vidas vence.

O servidor usa o [VERO em português brasileiro](https://github.com/LibreOffice/dictionaries/tree/master/pt_BR) via [dictionary-pt](https://www.npmjs.com/package/dictionary-pt) (LGPL-3.0 ou MPL-2.0) com [hunspell-wasm](https://www.npmjs.com/package/hunspell-wasm) (LGPL-2.0, GPL-2.0 ou MPL-1.1). Os pacotes são usados sem alterações, com suas licenças originais. O dicionário é carregado no servidor e os palpites não são enviados para serviços externos. O corretor não é exaustivo. Aceita-se uma palavra de 2 a 64 caracteres, incluindo hífens internos. A verificação de repetição ignora caixa e normaliza Unicode, preservando diferenças de acentuação.

## Impostor

Selecione Impostor com pelo menos três jogadores. Os dois modos precisam de conexão com o servidor. A primeira operação inicializa app_jogos.words, app_jogos.matches e app_jogos.shared_phone. Se a tabela de palavras estiver vazia, ela recebe a lista de words.ts. Para adicionar novas palavras, insira linhas na coluna word.

### Duplas

Disponível nos dois modos para grupos ímpares a partir de três pessoas. Cada dupla recebe uma palavra exclusiva, sem conhecer o parceiro. O impostor não recebe palavra. Depois das pistas, todos votam no suspeito. Se houver empate, só os empatados disputam uma segunda votação. Se o mais votado for inocente ou o empate persistir, o impostor vence. Não há palpite de palavra.

Todos escolhem uma dupla em segredo antes da revelação. O impostor simula essa escolha para não se identificar. Cada jogador ganha um ponto se identificar o impostor em pelo menos uma votação e outro se reconhecer sua dupla. A vitória do impostor aparece separada dos pontos.

No celular compartilhado, passem o aparelho a cada voto, sem limite de tempo. Online, as cartas ficam disponíveis por 45 segundos, as pistas por 15 segundos por jogador (mínimo de 60 segundos) e cada votação por 30 segundos. Votos ausentes são abstenções. O líder pode antecipar a votação depois das cartas.

### Padrão

- Em um celular, cada pessoa confirma seu nome para ver a carta e a oculta antes de passar o aparelho. A discussão acontece fora da tela. O grupo confirma a revelação e entrega o celular ao impostor. A chave da partida fica na sessão da aba e expira após 24 horas de inatividade.
- Em vários celulares, o criador lidera a sala. No lobby, o líder pode usar os três pontos ao lado de um participante para removê-lo ou transferir a liderança. Ambas as ações pedem confirmação. Quem foi removido pode voltar usando o código da sala. Quando o líder sai, o jogador ativo mais antigo assume. Ninguém entra no meio da partida. Os votos são individuais e não é possível votar em si. Após todos votarem, o líder divulga as contagens. Empates não eliminam ninguém. Se um inocente for escolhido, continuar o elimina das próximas votações. Um líder eliminado ainda pode conduzir as etapas.
- O impostor envia o palpite e libera o resultado para todos. A comparação ignora maiúsculas e acentos. A revanche sorteia o papel novamente e evita repetir a palavra anterior quando há alternativas.
- Se alguém necessário à partida perder a sessão, o líder pode recomeçar com os presentes ou voltar ao lobby.

A reserva de cada código usa um bloqueio transacional no PostgreSQL. Para forçar uma colisão em duas instâncias, execute npm run build e defina TEST_DATABASE_URL para um banco de teste antes de rodar node --test collision.test.mjs.

## Última! · Especial

Disponível com um celular por pessoa. O líder escolhe quantas cartas comuns e pretas cada participante recebe. O padrão é 4 comuns e 1 preta. O servidor embaralha 80 cartas comuns e 54 pretas. São 10 de cada tipo, exceto Conexão, com 4. A distribuição usa todas as pretas disponíveis antes de completar vagas de pretas com cartas comuns. A abertura sempre usa uma carta comum. Cada celular recebe sua própria mão e a contagem das outras.

O turno dura 25 segundos. Compras livres mantêm o prazo. Sem jogar, quem já comprou recebe mais uma carta e quem não comprou recebe duas. Toda carta preta dá ao autor 20 segundos para escolher a próxima cor após resolver o efeito. Se o tempo acabar, a escolha é aleatória. As cenas de 2 segundos e o aviso de vez de 1,2 segundo têm tempo próprio.

O líder pode ativar o corte antes da partida. Fora da vez, quem tem uma carta comum idêntica à última jogada pode cortar. A ordem segue a partir de quem cortou, no sentido atual. A carta inicial do monte não permite corte.

- **+4** passa a vez de quem compra. Outro +4 acumula a dívida e transfere a escolha de cor para quem o jogou. Se o prazo expirar, o devedor compra o total mais uma carta.
- **Bloqueio** pula o próximo jogador. **Inversão** muda o sentido a partir de quem jogou.
- **+2** permite escolher outra pessoa para comprar duas cartas sem perder a vez. **Chuva de Cartas** dá uma carta a cada adversário.
- **Conexão** une dois participantes distintos, podendo incluir o autor. O vínculo substitui os anteriores dos dois e se desfaz quando um deles compra por +2 ou +4. O parceiro recebe a mesma compra, sem multas de tempo. Chuva e compra livre não afetam a conexão.

O alvo do +2 e a dupla da Conexão são sorteados se não forem escolhidos em 10 segundos.

Quando o monte acaba, o servidor embaralha a metade mais antiga da pilha de descarte para repor o monte. Se a pilha tiver um número ímpar de cartas, a carta extra fica na mesa. A compra continua enquanto houver cartas disponíveis, preservando sempre o topo. Quem sai da sala ou perde a sessão devolve suas cartas ao monte. Ao terminar uma mão, o líder pode encerrar ou seguir com os demais. A partida termina automaticamente quando resta uma pessoa.

Use `npm run test:ultima` para validar as regras e `node --test ultima.test.mjs` com os servidores em execução para testar três clientes. O teste aceita TEST_URL e SECOND_URL.

## Alfabeto

Disponível apenas com cada jogador no próprio celular. O líder escolhe entre duas versões para pelo menos dois jogadores.

- **Só tema** usa um quadro de A a Z. A primeira resposta registrada em cada inicial ganha o espaço.
- **Tema e letra** aceita palavras distintas com a inicial sorteada. O sorteio usa A, B, C, F, M, P, R, S e T para favorecer várias respostas por tema.

A rodada começa após três segundos e dura um minuto. Acentos e maiúsculas não diferenciam respostas. “Vale?” registra o primeiro voto contrário. Cada jogador vê sua fila de contestações. Quem escreveu não vota. Durante a rodada, a palavra sai se todos os demais votarem contra. Ela fica bloqueada para toda a sala até a próxima rodada, inclusive com variações de caixa e acentuação. Em “Só tema”, cada pessoa pode filtrar o quadro para ver apenas as letras livres.

Na revisão final, cada palavra aparece com o autor. Os votos anteriores contam. Os demais têm até dez segundos para votar, seguidos de dois segundos de resultado. A maioria contra tira o ponto. Empate ou ausência de votos mantém o ponto.

O servidor reserva a resposta com uma operação condicional no PostgreSQL. Os clientes da mesma instância recebem o quadro por Socket.IO após a gravação. As demais instâncias consultam as salas ativas a cada 180 ms durante a rodada. O teste alphabet.test.mjs inclui uma rodada completa de 60 segundos.

## Stop

Cada pessoa usa o próprio celular. Com pelo menos duas pessoas, o líder configura as categorias e letras no lobby. As opções ficam salvas na sala para as próximas partidas. Cada letra ativa sai uma vez por ciclo na sala. Ao reiniciar o ciclo, a última letra não se repete de imediato se houver outra opção.

Q, W, Y, K, Z e X começam desativadas. Depois da apresentação da letra, cada jogador tem 90 segundos para preencher a ficha. O servidor guarda os rascunhos separadamente e mantém as respostas privadas. Após 10 segundos, quem preencheu todos os campos com a inicial sorteada e pelo menos duas letras por resposta pode pedir Stop. Também é possível votar para encerrar sem preencher tudo. O líder pode ajustar os dois tempos no lobby. A rodada termina com Stop, unanimidade ou tempo esgotado.

Cada categoria tem até dez segundos de avaliação. Assim que todos confirmam ou o prazo acaba, os pontos aparecem por quatro segundos. Espaços repetidos, acentos e caixa não diferenciam respostas. Cada jogador confirma seus votos em conjunto, escolhendo ✓ ou ✕ por cartão. Respostas em branco ficam ocultas e não pontuam. Quando há um único autor, só os demais votam. Quando a resposta é compartilhada, todos podem votar no cartão. A maioria estrita a favor dá 10 pontos para uma resposta única ou 5 por autor de uma resposta repetida. Empate ou ausência de votos dá zero.

Use npm run test:stop-rules para simular os prazos e verificar o cálculo de pontos. O teste stop.test.mjs usa o servidor em execução e aguarda os tempos reais de uma partida com uma categoria.
