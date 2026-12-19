# Casa Milano — Agenda Comercial

CRM de clientes e retornos para a equipe da Casa Milano. Frontend estático, responsivo, sem dependências; integra Supabase Auth e PostgREST. Abre conversas do WhatsApp pelo link wa.me, sem ler ou enviar mensagens automaticamente.

## Publicar no Cloudflare Pages

1. No Cloudflare, abra Workers & Pages > Create > Pages > Connect to Git.
2. Selecione o repositório `lucasdecmedina-ui/agendacasamilano`, branch `main`.
3. Framework preset: None. Comando de build: em branco. Diretório de saída: `dist`.
4. Publique. Vincule o domínio da loja, se desejar.

O projeto usa a URL do Supabase dedicado **Casa Milano CRM** e uma chave publishable pública em `dist/supabase-config.js`. As tabelas `crm_organizations`, `crm_members` e `crm_clients` já foram criadas no projeto dedicado. Não execute novamente o SQL inicial em um banco onde elas existam. Nenhuma chave administrativa ou credencial privada deve ser incluída no código.

## Habilitar o acesso inicial

1. No projeto Supabase Casa Milano CRM, em Authentication > Users, crie as contas dos funcionários com e-mail e senha, ou convide-os. Não compartilhe senhas pelo chat.
2. Desabilite o cadastro público nas configurações de Auth, se estiver habilitado.
3. No SQL Editor, obtenha o UUID da organização: `select id, name from public.crm_organizations;`. Use o UUID do usuário autenticado criado no painel, e atribua `crm_members`:
   ```sql
   insert into public.crm_members (organization_id,user_id,display_name,role)
   values ('UUID-DA-LOJA','UUID-DO-USUARIO','Nome do funcionário','admin');
   ```
   Use o papel `seller` para vendedores. A criação da conta sem vínculo não autoriza acesso a clientes.
4. Entre com a conta administradora e valide cadastro, edição, retornos e acesso da equipe antes de registrar dados reais.

## Segurança e funcionamento

- RLS restringe os registros a membros ativos da organização. Vendedores consultam a agenda, editam os próprios atendimentos e assumem clientes sem responsável. Apenas administradores podem transferir, excluir e exportar/importar.
- A lista consulta alterações do banco a cada 30 segundos com o CRM aberto. A sessão fica no sessionStorage; não há sincronização via WebSocket.
- Notificações dependem da página aberta e autorização do navegador. Push com o site fechado requer serviço adicional.
- O backend está criado e o frontend configurado. Contas reais e teste integrado de login ainda precisam ser concluídos.
- `supabase/schema.sql` contém a definição inicial de tabelas, índices, permissões e políticas.
- `npm test` valida o adaptador com uma API simulada. Para desenvolvimento local, sirva `dist` com um servidor estático.


## Atualização de dezembro de 2026

- Os antigos status Cliente novo e Em negociação são exibidos como Aguardando cliente. Pedido fechado usa a caixa Pagamento recebido para alternar entre pendente e pago. Não convertido / Follow-up organiza clientes para recontato.
- A aba Importantes é uma visão dos clientes com `important=true` e motivo opcional; não duplica registros. A preferência de tema claro/escuro é local ao navegador.
- Para migrar uma instalação anterior, aplique somente `supabase/migrations/20261219_client_priority_and_followup.sql`; a versão nova do esquema inicial é destinada a projetos vazios.

Os responsáveis comerciais não precisam ter login: Priscila pode ser selecionada e filtrada como responsável utilizando a conta administradora da loja. O campo `responsible_name` representa esse vendedor sem conta, enquanto `seller_id` continua representando membros autenticados. Para atualizar um banco anterior, aplique também `supabase/migrations/20261219_responsible_name.sql`.
