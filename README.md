# AppJogos

Use Node.js 22.12+ e npm. No Windows, se o PowerShell bloquear npm.ps1, use npm.cmd.

- Em um clone novo, rode `npm ci`.
- Para desenvolver, rode `npm run dev`. O Vite atualiza o React e o tsx reinicia o servidor ao editar local.ts.
- Para servir a versão compilada, rode `npm run build` e depois `npm start`.
- Execute um modo por vez. Use Ctrl+C para encerrar.
- Com o app rodando, execute `npm test` em outro terminal. O teste verifica HTML, consulta SQL e duas conexões WebSocket. A contagem inclui abas, sem identificar usuários.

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
