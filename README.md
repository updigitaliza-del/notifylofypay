# LofyPay Notify

App de notificações de vendas simuladas com painel privado e inscrição por aparelho.

## Publicar na Vercel

1. Importe este repositório em **New Project** com o preset Express e a raiz do repositório.
2. Em **Storage**, crie um **Vercel Blob privado** e conecte-o ao ambiente Production do projeto. A conexão fornece BLOB_READ_WRITE_TOKEN. O app guarda inscrições, chaves de push e agendamentos em um arquivo JSON privado.
3. Em **Environment Variables**, defina ADMIN_SECRET e CRON_SECRET com valores aleatórios diferentes. Para gerar cada valor, execute `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Defina VAPID_SUBJECT como mailto: seguido do seu e-mail de contato.
4. Faça o deploy com as variáveis configuradas. Abra o domínio seguido de `/#admin=SEU_ADMIN_SECRET` para administrar. Compartilhe o domínio sem o fragmento para inscrever celulares.
5. Para envios futuros e recorrentes, configure um agendador HTTPS para chamar `GET /api/cron` no domínio de produção a cada minuto, com o cabeçalho `Authorization: Bearer SEU_CRON_SECRET`. O envio imediato funciona durante a própria solicitação. Em planos com Vercel Cron por minuto, também é possível acrescentar `"crons":[{"path":"/api/cron","schedule":"* * * * *"}]` ao vercel.json e fazer novo deploy.

## Rodar localmente

Execute `npm ci` e `npm start`. O terminal mostra o painel e o endereço de inscrição. O servidor local usa o arquivo data/notify.json e processa os agendamentos enquanto estiver em execução.
