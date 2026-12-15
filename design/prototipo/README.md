# Protótipo navegável do Prátyca (sistema)

Versão mais recente das telas desenhadas no protótipo (canvas do Claude):
https://claude.ai/artifact/4jM9RJGdTjwzuYYYNZiZou

| Arquivo | Tela |
|---|---|
| `Sidebar.dc.html` | Menu lateral (recolhível, alertas da semana, menus por permissão) |
| `Main.dc.html` | Visão geral (adaptada ao perfil) |
| `Login.dc.html` | Login com usuários de exemplo |
| `Agenda.dc.html` | Agenda por profissional, horário de funcionamento, recorrência, pagamento |
| `Pacientes.dc.html` | Cadastro de pacientes (responsável, CEP) |
| `Prontuario.dc.html` | Prontuário (sessões confirmadas, escolha de formulário) |
| `Documentos.dc.html` | Documentos clínicos |
| `Financeiro.dc.html` | Financeiro (gráficos e animações) |
| `Equipe.dc.html` | Equipe e carteira de pacientes |
| `Configuracoes.dc.html` | Dados da clínica, horário, senha, formulários, equipe e acessos |
| `Agente.dc.html`, `AgenteConfig.dc.html` | Assistente IA do WhatsApp |

Estes arquivos são o **design de referência**. Eles rodam dentro do canvas do Claude e não abrem
sozinhos no navegador. O app Next.js em `src/` ainda está numa versão anterior e vai ser atualizado
para seguir estas telas.

O logo da clínica piloto (`vitta-logo.png`, `vitta-simbolo.png`) não está no repositório público.
