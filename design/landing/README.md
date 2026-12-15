# Página de vendas do Prátyca (landing)

- `pratyca-landing-page.json`: estrutura, textos, cores e seções da página de vendas (rota `/`, botão Entrar → `/login`).
- `imagens/`: fotos usadas na página (hero, avatares dos depoimentos, foto da equipe, médicos da seção "Por que o Prátyca").
- `videos/`: vídeo em loop da simulação de atendimento no WhatsApp (seção do agente) e imagem de capa.
- `canvas/Main.dc.html`: código-fonte atual do design no canvas (referência visual para o Next.js; as imagens e a fonte aparecem lá como `/_blob/...`).

## Fonte Clash Grotesk
A fonte usada na página (Clash Grotesk, Fontshare/ITF) **não fica neste repositório**: a licença ITF FFL proíbe
disponibilizar os arquivos da fonte em repositórios públicos. Baixe em https://www.fontshare.com/fonts/clash-grotesk
e coloque os `.woff2` em `public/fonts/ClashGrotesk/` (pasta ignorada pelo git).

## Canvas da página
`canvas/Main.dc.html` é a versão mais recente do design da página de vendas
(https://claude.ai/artifact/ThNiDQSkJ31UnD3oJ7mPe4). Roda dentro do canvas do Claude.
