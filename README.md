# CRM Clínica Delicata

App web (React + TypeScript + Supabase) com login por perfil:

| Perfil | Vê |
|---|---|
| CRC | Início, funil de leads, pacientes, agenda, tarefas |
| Recepcionista | Início, pacientes, agenda, tarefas |
| Gerente Operacional | Tudo, com **Dashboard** e tela de Equipe |
| Dra. Raquel (Proprietária) | Tudo, com **Dashboard** e tela de Equipe |

As regras de acesso valem no banco (RLS). A tela só esconde o que o banco já bloqueia.

## 1. Banco de dados

1. Crie um projeto no Supabase.
2. Em **SQL Editor**, cole e execute `delicata_crm_supabase.sql` (arquivo separado, entregue junto).
3. Em **Authentication > Users**, crie 4 usuários (e-mail e senha, com "Auto Confirm User").
4. No fim do SQL, descomente o bloco "10. Criar os perfis de acesso", troque os UUIDs e execute.

Para carregar a tabela de procedimentos PARTICULAR, execute também `delicata_procedimentos.sql` (depois de `delicata_clinico.sql`). Em seguida execute `delicata_comissoes.sql` (agendamento completo e comissões) e, se quiser limitar o login à clínica, `delicata_acesso_ip.sql`.

## 2. Rodar no computador

```bash
npm install
cp .env.example .env     # preencha URL e chave anon do projeto
npm run dev
```

A URL e a chave anon ficam em **Project Settings > API**. Use apenas a chave `anon`/`publishable`. Nunca coloque a `service_role` no app.

## 3. Publicar

```bash
npm run build            # gera a pasta dist/
```

Funciona em Vercel, Netlify ou Cloudflare Pages. Defina `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nas variáveis de ambiente do serviço. Os arquivos `vercel.json` e `public/_redirects` já tratam as rotas.

Depois de publicar, em **Authentication > URL Configuration** do Supabase, informe o endereço do site.

## Estrutura

```
src/
  auth/        login e perfil do usuário
  lib/         cliente Supabase, tipos, consultas, permissões
  components/  layout, gráficos, componentes básicos
  pages/       Dashboard, Home, Leads, Patients, Agenda, Tasks, Team
```

A Dashboard lê as views `vw_dash_*` do banco. Para novos indicadores, crie uma view nova no SQL (com `security_invoker = true` e `where public.is_manager()`) e use `useDash('nome_da_view')`.

## LGPD

O sistema guarda dados pessoais e de saúde. Use senhas fortes, ative a verificação em duas etapas nas contas do Supabase e mantenha backups. Não foram incluídos CPF nem prontuário clínico.
