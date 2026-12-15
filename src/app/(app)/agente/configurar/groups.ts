// Grupos e campos de "Assistente IA › Configure seu agente" (mesmos do protótipo).
// Os valores ficam em vi_config.config, com as mesmas chaves que a assistente lê.

export type FieldDef = {
  k: string;
  t: "text" | "area" | "num" | "select" | "bool" | "chips";
  label: string;
  help?: string;
  def: string | number | boolean | string[];
  ex?: string;
  unit?: string;
  options?: string[];
  choices?: string[];
  lock?: boolean; // só a implantação (administrador) altera
};
export type Group = { title: string; desc: string; note?: string; fields: FieldDef[] };

export const GROUPS: Group[] = [
 { title: 'Identidade e tom', desc: 'Como a assistente se apresenta e o jeito de escrever com pacientes e responsáveis.', fields: [
 { k: 'nome', t: 'text', label: 'Nome da assistente', def: 'Vi', ex: 'Vi' },
 { k: 'apresentacao', t: 'area', label: 'Mensagem de apresentação', help: 'Primeira mensagem para quem fala com a clínica pela primeira vez.', def: '', ex: 'Oi! Eu sou a Vi, assistente virtual da Clínica {clinica}. Posso ajudar com agendamentos, remarcações e informações sobre a clínica. Como posso te ajudar?' },
 { k: 'tom', t: 'select', label: 'Tom de voz', options: ['Acolhedor', 'Formal', 'Descontraído'], def: 'Acolhedor' },
 { k: 'tratamento', t: 'select', label: 'Forma de tratamento', options: ['Você', 'Senhor / senhora'], def: 'Você' },
 { k: 'emojis', t: 'bool', label: 'Usar emojis', help: 'No máximo um por mensagem, só quando combinar.', def: true },
 { k: 'despedida', t: 'area', label: 'Mensagem de despedida', def: '', ex: 'Foi um prazer ajudar! Se precisar de algo, é só chamar por aqui. Até breve!' },
 { k: 'extras', t: 'area', label: 'Instruções extras de comportamento', help: 'Regras do jeito da clínica. Os limites fixos sempre valem mais que este campo.', def: '', ex: 'Chame as crianças pelo apelido que está no cadastro.\nUse sempre a palavra "sessão", nunca "consulta".\nResponda em no máximo 3 frases.' }
 ]},
 { title: 'Canal e horários', desc: 'Número conectado, quando a Vi responde e quando a secretária está disponível.', fields: [
 { k: 'numero', t: 'text', label: 'Número de WhatsApp conectado', lock: true, help: 'O número atual da clínica, conectado direto na Meta. A secretária continua usando o WhatsApp no celular.', def: '', ex: '+55 11 99999-0000' },
 { k: 'ligada', t: 'bool', label: 'Vi ligada', help: 'Desligada, todas as mensagens ficam para a secretária.', def: true },
 { k: 'horarioVi', t: 'text', label: 'Horário em que a Vi responde', def: '24 horas, todos os dias', ex: '24 horas, todos os dias' },
 { k: 'horarioSec', t: 'text', label: 'Horário de atendimento da secretária', def: 'Segunda a sexta, das 8h às 18h', ex: 'Segunda a sexta, das 8h às 18h' },
 { k: 'foraHorario', t: 'area', label: 'Mensagem quando a secretária não está disponível', def: '', ex: 'A secretária responde a partir das 8h do próximo dia útil. Enquanto isso, posso te ajudar com agendamentos e informações.' },
 { k: 'janela', t: 'text', label: 'Janela para mensagens enviadas pela Vi', help: 'Lembretes e avisos só saem dentro deste horário.', def: '8h às 20h', ex: '8h às 20h' },
 { k: 'pausar', t: 'bool', label: 'Pausar a Vi quando a secretária responder pelo celular', def: true },
 { k: 'devolver', t: 'select', label: 'Devolver a conversa à Vi automaticamente', options: ['Nunca (só manual)', 'Após 30 minutos sem mensagem da secretária', 'Após 1 hora sem mensagem da secretária', 'Após 2 horas sem mensagem da secretária'], def: 'Nunca (só manual)' }
 ]},
 { title: 'O que a Vi pode fazer', desc: 'Ligue ou desligue cada ação. Desligada, a Vi transfere o pedido para a secretária.', fields: [
 { k: 'agendarCad', t: 'bool', label: 'Agendar paciente já cadastrado', def: true },
 { k: 'agendarNovo', t: 'bool', label: 'Agendar paciente novo', def: true },
 { k: 'exigirProf', t: 'bool', label: 'Exigir que o paciente novo saiba profissional e especialidade', help: 'Se não souber, a Vi transfere para a secretária.', def: true },
 { k: 'preCadastro', t: 'bool', label: 'Fazer pré-cadastro de paciente novo', def: true },
 { k: 'pacote', t: 'bool', label: 'Agendar pacote recorrente (mínimo 4 sessões)', def: true },
 { k: 'remarcar', t: 'bool', label: 'Remarcar sessões', def: true },
 { k: 'cancelar', t: 'bool', label: 'Cancelar sessões', def: true },
 { k: 'espera', t: 'bool', label: 'Lista de espera', def: true },
 { k: 'docs', t: 'bool', label: 'Enviar documentos liberados pelo profissional', def: true },
 { k: 'atraso', t: 'bool', label: 'Avisar pagamento em atraso', def: true },
 { k: 'pros', t: 'chips', label: 'Profissionais que a Vi pode agendar', help: 'Toque para incluir ou tirar.', def: [] as string[] },
 { k: 'prosNovos', t: 'chips', label: 'Profissionais que aceitam paciente novo', def: [] as string[] }
 ]},
 { title: 'Regras de agenda', desc: 'Prazos e limites para agendar, remarcar e cancelar. Valem junto com o horário de funcionamento da clínica.', fields: [
 { k: 'qtdHorarios', t: 'num', label: 'Quantos horários oferecer por vez', unit: 'horários', def: 3, ex: '3' },
 { k: 'antecRemarcar', t: 'num', label: 'Antecedência mínima para remarcar', unit: 'horas antes', def: 24, ex: '24' },
 { k: 'antecCancelar', t: 'num', label: 'Antecedência mínima para cancelar', unit: 'horas antes', def: 24, ex: '24' },
 { k: 'limiteRemarc', t: 'num', label: 'Limite de remarcações', unit: 'por mês, por paciente', def: 2, ex: '2' },
 { k: 'politica', t: 'area', label: 'Política de cancelamento tardio e faltas', help: 'Texto que a Vi envia quando o pedido vem fora do prazo.', def: '', ex: 'Cancelamentos com menos de 24h de antecedência e faltas sem aviso são cobrados normalmente. Se tiver um imprevisto, a secretária pode avaliar o seu caso.' },
 { k: 'reposicao', t: 'bool', label: 'Oferecer reposição depois de uma falta', def: false },
 { k: 'prazoEspera', t: 'num', label: 'Prazo para aceitar vaga da lista de espera', unit: 'minutos', def: 30, ex: '30' }
 ]},
 { title: 'Confirmação de presença', desc: 'Quando pedir confirmação e o que fazer se o paciente não responder.', note: 'Sem confirmação até o prazo-limite, a sessão é desmarcada, o horário volta para a agenda e a vaga é oferecida à lista de espera.', fields: [
 { k: 'envio', t: 'num', label: 'Enviar pedido de confirmação', unit: 'horas antes da sessão', def: 24, ex: '24' },
 { k: 'segundo', t: 'num', label: 'Segundo lembrete, se não respondeu', unit: 'horas antes (0 = desligado)', def: 3, ex: '3' },
 { k: 'prazo', t: 'num', label: 'Prazo-limite para confirmar', unit: 'minutos antes da sessão', def: 60, ex: '60' },
 { k: 'acao', t: 'select', label: 'Sem confirmação no prazo', options: ['Desmarcar e liberar o horário', 'Só avisar a secretária'], def: 'Desmarcar e liberar o horário' },
 { k: 'textoConf', t: 'area', label: 'Texto do pedido de confirmação', help: 'Use {paciente}, {data}, {hora}, {profissional} e {prazo}.', def: 'Oi, {paciente}! Sua sessão com {profissional} é {data} às {hora}. Você confirma a presença? Se não houver confirmação até {prazo} antes, a sessão será desmarcada e o horário liberado.', ex: 'Oi, {paciente}! Sua sessão com {profissional} é {data} às {hora}. Você confirma a presença? Se não houver confirmação até {prazo} antes, a sessão será desmarcada e o horário liberado.' },
 { k: 'textoDesm', t: 'area', label: 'Texto de sessão desmarcada por falta de confirmação', def: '', ex: 'Oi, {paciente}. Como não recebemos a confirmação, a sessão de {data} às {hora} foi desmarcada e o horário liberado. Se quiser remarcar, é só me chamar por aqui.' },
 { k: 'oferecerEspera', t: 'bool', label: 'Oferecer a vaga liberada à lista de espera', def: true },
 { k: 'endereco', t: 'bool', label: 'Incluir endereço ou link da sessão online no lembrete', def: true }
 ]},
 { title: 'Pagamento em atraso', desc: 'A Vi só avisa e informa as formas de pagamento. Qualquer conversa sobre pagamento vai para a secretária.', note: 'Se o paciente responder sobre pagamento, ou não responder no prazo, a conversa vai para a secretária.', fields: [
 { k: 'pagarClinica', t: 'bool', label: 'Permitir que o paciente escolha pagar na clínica', help: 'A presença é confirmada e o pagamento fica em aberto até a secretária dar baixa.', def: true },
 { k: 'diasAviso', t: 'num', label: 'Avisar depois do vencimento', unit: 'dias', def: 1, ex: '1' },
 { k: 'repetir', t: 'select', label: 'Repetir o aviso', options: ['Não repetir', '1 vez, 7 dias depois', '2 vezes, a cada 7 dias'], def: 'Não repetir' },
 { k: 'formas', t: 'area', label: 'Formas de pagamento disponíveis', help: 'Uma por linha, com a instrução de cada uma.', def: '', ex: 'Pix: chave CNPJ 00.000.000/0001-00\nCartão de crédito ou débito na recepção\nDinheiro na recepção' },
 { k: 'mostrarValor', t: 'bool', label: 'Mostrar valor e vencimento no aviso', def: true },
 { k: 'textoAtraso', t: 'area', label: 'Texto do aviso de atraso', help: 'Use {paciente}, {valor}, {vencimento} e {formas}.', def: '', ex: 'Oi, {paciente}! Consta um pagamento em aberto de {valor}, com vencimento em {vencimento}. Você pode pagar por:\n{formas}\nSe já pagou, pode desconsiderar esta mensagem.' },
 { k: 'prazoRetorno', t: 'num', label: 'Sem retorno do paciente, encaminhar à secretária após', unit: 'horas', def: 24, ex: '24' }
 ]},
 { title: 'Transferência para a secretária', desc: 'Para quem vão as conversas que a Vi não deve conduzir. Nunca para os profissionais.', note: 'Sempre transferem, sem opção de desligar: crise ou risco, qualquer assunto de pagamento, pedido para falar com uma pessoa, pergunta clínica, identidade não confirmada e assunto jurídico.', fields: [
 { k: 'quem', t: 'select', label: 'Quem recebe as transferências', options: [] as string[], def: '' },
 { k: 'comoAvisar', t: 'select', label: 'Como avisar', options: ['Notificação no Prátyca + WhatsApp', 'Só notificação no Prátyca', 'Notificação no Prátyca + e-mail'], def: 'Notificação no Prátyca + WhatsApp' },
 { k: 'gatilhos', t: 'chips', label: 'Outros motivos para transferir', help: 'Toque para ligar ou desligar.', choices: ['Atraso sem retorno', 'Paciente novo sem profissional definido', 'Reclamação ou insatisfação', 'Pedido fora das regras', 'A Vi não entendeu'], def: ['Atraso sem retorno', 'Paciente novo sem profissional definido', 'Reclamação ou insatisfação', 'Pedido fora das regras', 'A Vi não entendeu'] },
 { k: 'tentativas', t: 'num', label: 'Tentativas antes de transferir quando não entende', unit: 'tentativas', def: 2, ex: '2' },
 { k: 'msgTransf', t: 'area', label: 'Mensagem ao paciente ao transferir', def: '', ex: 'Vou chamar a secretária para continuar com você. Ela responde em breve por aqui mesmo.' },
 { k: 'emergencia', t: 'area', label: 'Contatos de emergência', help: 'Enviados na hora quando houver sinal de crise ou risco.', def: 'CVV: ligue 188 (24 horas, gratuito)\nSAMU: 192\nEm risco imediato, procure o pronto-socorro mais próximo.', ex: 'CVV: ligue 188 (24 horas, gratuito)\nSAMU: 192\nEm risco imediato, procure o pronto-socorro mais próximo.' }
 ]},
 { title: 'Base de conhecimento', desc: 'O que a Vi sabe sobre a clínica. O que não estiver aqui, ela não inventa: transfere.', fields: [
 { k: 'local', t: 'area', label: 'Endereço, como chegar e estacionamento', def: '', ex: 'Rua das Acácias, 120, sala 4, Jardim Paulista, São Paulo. Estacionamento conveniado na rua de trás, com 1 hora grátis.' },
 { k: 'bios', t: 'area', label: 'Especialidades e apresentação dos profissionais', help: 'Uma linha por profissional.', def: '', ex: 'Ana Lima, fonoaudióloga: atende crianças de 2 a 12 anos.\nPaulo Mendes, psicólogo: atende crianças e adolescentes.' },
 { k: 'primeira', t: 'area', label: 'Como funciona a primeira sessão', def: '', ex: 'A primeira sessão é uma avaliação de 50 minutos com a criança e o responsável. Se tiver relatórios da escola ou exames, traga com você.' },
 { k: 'divulgar', t: 'bool', label: 'Divulgar valores das sessões', help: 'Desligado, perguntas sobre valores vão para a secretária.', def: false },
 { k: 'convenios', t: 'area', label: 'Convênios e reembolso', def: '', ex: 'Não atendemos por convênio. Emitimos recibo para você pedir reembolso ao seu plano.' },
 { k: 'faq', t: 'area', label: 'Perguntas e respostas frequentes', help: 'Escreva P: para a pergunta e R: para a resposta.', def: '', ex: 'P: Vocês atendem online?\nR: Sim, psicologia e psiquiatria têm sessões online.\nP: Qual a duração da sessão?\nR: 50 minutos.' },
 { k: 'proibidos', t: 'area', label: 'Assuntos que a Vi não deve comentar', def: '', ex: 'Política, religião, opinião sobre outros profissionais ou clínicas.' }
 ]},
 { title: 'Mensagens enviadas pela Vi', desc: 'Mensagens que a Vi manda por iniciativa própria, sempre dentro da janela de envio.', fields: [
 { k: 'fimPacote', t: 'bool', label: 'Avisar fim de pacote', def: true },
 { k: 'fimPacoteN', t: 'num', label: 'Avisar quando faltarem', unit: 'sessões', def: 2, ex: '2' },
 { k: 'textoFim', t: 'area', label: 'Texto do aviso de fim de pacote', help: 'Use {paciente} e {restantes}.', def: '', ex: 'Oi, {paciente}! Faltam {restantes} sessões do seu pacote. Quer que eu já reserve o próximo ciclo no mesmo dia e horário?' },
 { k: 'retomada', t: 'bool', label: 'Mensagem de retomada para paciente sem sessão', help: 'Só para quem aceitou receber comunicações.', def: false },
 { k: 'retomadaSem', t: 'num', label: 'Enviar depois de', unit: 'semanas sem sessão', def: 6, ex: '6' },
 { k: 'textoRetomada', t: 'area', label: 'Texto da retomada', def: '', ex: 'Oi, {paciente}! Sentimos sua falta por aqui. Se quiser retomar as sessões, posso ver os horários disponíveis para você.' },
 { k: 'aniversario', t: 'bool', label: 'Mensagem de aniversário', def: false },
 { k: 'textoAniv', t: 'area', label: 'Texto de aniversário', def: '', ex: 'Feliz aniversário, {paciente}! Toda a equipe da {clinica} deseja um novo ano cheio de conquistas.' }
 ]},
 { title: 'Privacidade', desc: 'Aviso de privacidade, sigilo nas mensagens e por quanto tempo as conversas ficam guardadas.', note: 'As conversas são dados de saúde. Revise estes textos com o jurídico da clínica antes de ativar a Vi.', fields: [
 { k: 'link', t: 'text', label: 'Link da política de privacidade da clínica', def: '', ex: 'https://suaclinica.com.br/privacidade' },
 { k: 'avisoPriv', t: 'area', label: 'Aviso de privacidade no primeiro contato', help: 'Use {link} para o endereço da política.', def: '', ex: 'Antes de continuar: sou uma assistente virtual e seus dados são tratados conforme a política de privacidade da clínica ({link}). Você concorda? Responda SIM para seguir.' },
 { k: 'ocultar', t: 'bool', label: 'Não citar a especialidade nas mensagens enviadas pela Vi', help: 'Ex.: "sua sessão" em vez de "sua sessão de psiquiatria".', def: true },
 { k: 'guarda', t: 'num', label: 'Tempo de guarda das conversas', unit: 'anos', def: 5, ex: '5' }
 ]}
];
