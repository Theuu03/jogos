# AppJogos

Use Node.js 22.12+ e npm. No Windows, se o PowerShell bloquear npm.ps1, use npm.cmd.

- Em um clone novo, rode `npm ci`.
- Para desenvolver, rode `npm run dev`. O Vite atualiza o React e o tsx reinicia o servidor ao editar server.ts.
- Para servir a versão compilada, rode `npm run build` e depois `npm start`.
- Execute um modo por vez. Use Ctrl+C para encerrar.
- Com o app rodando, execute `npm test` em outro terminal. O teste verifica HTML, consulta SQL e duas conexões WebSocket. A contagem inclui abas, sem identificar usuários.

## Banco

Sem DATABASE_URL, o projeto usa PostgreSQL embarcado de desenvolvimento em 127.0.0.1:55432. A primeira execução inicializa o banco postgres. Os dados e a senha ficam em .local, ignorada pelo Git. Preserve essa pasta. A dependência embarcada é uma versão beta para desenvolvimento.

Para usar outro banco, copie .env.example para .env e preencha DATABASE_URL com a conexão do provedor. Em produção use NODE_ENV=production e DATABASE_URL. A aplicação só executa SELECT 1 por enquanto.

## Rede

Acesse http://localhost:3000 ou use o IPv4 do computador na mesma rede privada. Consulte ipconfig caso o endereço mude. Se necessário, permita Node.js no Firewall do Windows somente para redes privadas. Use a versão compilada para compartilhar. Evite expor o servidor de desenvolvimento na internet.

## Internet

1. Envie os arquivos ao GitHub, incluindo render.yaml e package-lock.json. Mantenha .env e .local fora do repositório.
2. No painel do Render, selecione New → Blueprint, conecte Theuu03/jogos e escolha main.
3. Revise os planos gratuitos e a validade do banco antes de confirmar. O Blueprint configura o serviço e o PostgreSQL com DATABASE_URL interna.
4. Abra a URL HTTPS do serviço e verifique /health. Para testar pelo PowerShell, defina $env:TEST_URL com a URL pública e rode npm test.

O serviço usa uma instância. A presença fica em memória. Antes de escalar, configure um adaptador compartilhado do Socket.IO e afinidade de sessão se usar polling. Não há autenticação nesta base.
