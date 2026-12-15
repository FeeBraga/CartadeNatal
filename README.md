# Cartas que Florescem

Site de árvores natalinas compartilháveis. O frontend fica no Netlify; Firebase Authentication e Cloud Firestore armazenam as contas, árvores e cartas. Não há servidor próprio, Cloud Functions ou exigência do plano Blaze.

## Configuração do Firebase

1. No Firebase Console, habilite **Authentication → E-mail/senha**.
2. Crie o banco **Cloud Firestore**. A região escolhida para o banco não pode ser alterada depois; escolha uma próxima dos seus visitantes.
3. Registre um app Web em **Configurações do projeto → Geral → Seus apps** e copie a configuração para `frontend/.env`, seguindo `frontend/.env.example`.
4. Adicione o domínio do Netlify à lista de domínios autorizados do Firebase Authentication.
5. Publique as regras do Firestore na raiz do projeto:

   ```powershell
   npx --yes firebase-tools deploy --only firestore:rules
   ```

   A CLI usa o projeto selecionado no `.firebaserc` local. Esse arquivo é ignorado pelo Git.

## Executar localmente

```powershell
cd frontend
npm install
Copy-Item .env.example .env
# Preencha frontend/.env com a configuração do app Web do Firebase.
npm run dev
```

## Publicar no Netlify

Conecte o repositório ao Netlify. O arquivo `netlify.toml` define `frontend` como diretório do app, `npm run build` como comando de build e `dist` como pasta publicada. Configure as variáveis `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` e `VITE_FIREBASE_APP_ID` nas variáveis de ambiente do Netlify. O redirecionamento SPA atende links como `/arvore/felipe-abc123`.

## Segurança e limites

- As regras do Firestore protegem cada carta no servidor: só o dono autenticado pode ler o documento privado, e somente quando `releaseAt <= request.time`.
- As regras só aceitam como liberação o próximo dia 25 de dezembro à meia-noite de Brasília (03:00 UTC), calculado contra o horário confiável do Firestore. Alterar o relógio do navegador não antecipa a leitura.
- Visitantes leem a cor e a posição das cartas; o nome só fica público quando o remetente não escolhe anonimato. O texto permanece privado até o Natal.
- Cartas anônimas não armazenam o nome informado: ficam como “Anônimo” também depois da abertura e nunca expõem o remetente na árvore.
- Envios são validados pelas regras quanto a tamanho, cor, posição e gravação atômica do documento privado e do enfeite público.
- Sem Cloud Functions, não há limitação confiável de envios por IP. Para um grupo pequeno, compartilhe o link apenas com pessoas conhecidas e acompanhe os limites gratuitos do Firebase.
- O fluxo de verificação de e-mail e recuperação de senha ainda não está incluído.

## Recursos visuais

O GIF `jesusinho.gif` enviado foi integrado em `frontend/public/assets/jesusinho.gif`, ao lado da base da árvore. Ao enviar uma carta, o Jesusinho a leva até um galho e volta à base; também há presentes extras e brilhos na neve ao redor da base. As imagens fornecidas com marca d'água não são usadas; o vídeo enviado foi considerado referência de movimento.
