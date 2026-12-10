# Prátyca

CRM para clínicas de psicologia, fonoaudiologia, terapia ocupacional e psiquiatria.
Uma única instalação atende várias clínicas: cada clínica só enxerga os próprios dados.

**Stack:** Next.js 16 (App Router) · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage).

## O que já funciona (etapas 1 a 4)

- Login, criação de conta e cadastro da clínica (quem cria vira administrador).
- Menu lateral recolhível (a preferência fica salva).
- Pacientes: cadastro completo com responsável, busca, consentimento LGPD.
- Prontuário: anamnese, evolução e plano terapêutico com modelos por especialidade,
  histórico em uma única tela, assinatura que torna o registro imutável.
- Agenda do dia por profissional ou por sala, agendamento com bloqueio de conflito
  de horário e status (confirmada, realizada, falta, cancelada).
- Configurações: profissionais (com % de repasse) e salas.

- Documentos clínicos: modelos prontos (laudo, atestado, pedido de exame, relatório,
  receituário, termo LGPD) e modelos próprios da clínica, preenchimento automático com
  dados do paciente, versão para imprimir/salvar em PDF e histórico no perfil do paciente.
- Financeiro: entradas, saídas fixas e pontuais, repasses; filtros semanal, mensal e por
  período; gráfico de fluxo de caixa; saídas por categoria; cálculo de repasse por
  profissional sobre as sessões realizadas; cópia das despesas fixas do mês anterior.
  Sessão marcada como realizada com valor gera a entrada a receber automaticamente.

O agente de WhatsApp é a etapa 5 e depende de conta Meta Business e WhatsApp Business API.

## Segurança e LGPD

- Isolamento por clínica com Row Level Security em todas as tabelas.
- Perfis: `admin`, `profissional`, `recepcao`, `financeiro`.
  Recepção não lê prontuário nem documentos; só admin e financeiro veem o financeiro.
- Registro clínico assinado não pode ser alterado nem excluído (só complementado por adendo).
- Trilha de auditoria (`audit_log`) para pacientes, prontuário, documentos e financeiro.
- Crie o projeto Supabase na região **South America (São Paulo)**.

## Como rodar

1. Crie um projeto em [supabase.com](https://supabase.com) (região São Paulo).
2. No Supabase, abra **SQL Editor** e rode, na ordem, os arquivos de
   `supabase/migrations/`.
   (Ou, com a Supabase CLI: `supabase link` e `supabase db push`.)
3. Em **Authentication > URL Configuration**, adicione `http://localhost:3000/auth/confirm`
   (e depois a URL de produção) às URLs de redirecionamento.
4. Copie `.env.example` para `.env.local` e preencha com a URL e a chave `anon`
   (Project Settings > API).
5. `npm install` e `npm run dev`. Abra http://localhost:3000, crie a conta e a clínica.

Para publicar: importe o repositório na Vercel e configure as mesmas duas variáveis.

## Testes do banco

`./scripts/test-db.sh` sobe um Postgres temporário, aplica a migração e verifica:
isolamento entre clínicas, permissões da recepção, conflito de agenda, imutabilidade
do prontuário assinado e auditoria. Precisa do Postgres 16 instalado (não roda como root).
