# Missões a Dois — como colocar no ar

O app é um **app web instalável (PWA)**. Você hospeda a pasta num site gratuito, abre o link no Chrome do Android e escolhe **"Instalar app"**. Ele ganha um ícone na tela inicial e abre em tela cheia, como um app normal.

Sem configurar nada, ele roda em **MODO DEMO**: os dados ficam só naquele aparelho, e no Perfil dá para "Testar como Esposa". Para os dois celulares se enxergarem, siga os passos abaixo (uns 20 minutos, tudo grátis).

---

## Passo 1 — Criar o Firebase (o "servidor" gratuito do Google)

1. Acesse **https://console.firebase.google.com** e entre com sua conta Google.
2. **Criar um projeto** → dê um nome (ex: `missoes-a-dois`) → pode desativar o Google Analytics → Criar.
3. No menu da esquerda, abra **Criação (Build) → Authentication** → **Vamos começar** → aba **Método de login** e ative os métodos que quiser. O app aceita os três:
   - **E-mail/senha**
   - **Google**: escolha um e-mail de suporte e salve.
   - **Telefone**: o envio de SMS só funciona no plano **Blaze** (pago por SMS). No plano gratuito, o app mostra um aviso e vocês podem usar e-mail ou Google.
4. No menu, abra **Firestore Database** → **Criar banco de dados**:
   - Local: **southamerica-east1 (São Paulo)**
   - Modo: **produção**
5. Ainda no Firestore, abra a aba **Regras**, apague tudo, cole o conteúdo do arquivo **`firestore.rules`** desta pasta e clique em **Publicar**.
6. Clique na engrenagem ⚙️ → **Configurações do projeto** → em "Seus apps" clique no ícone **`</>`** (Web) → dê um apelido → **Registrar app**.
7. Vai aparecer um bloco `const firebaseConfig = { apiKey: "...", ... }`. Abra o arquivo **`firebase-config.js`** desta pasta num editor de texto (Bloco de Notas serve) e troque os valores pelos seus. Salve.

> O plano gratuito (Spark) aguenta tranquilamente o uso de um casal.

## Passo 2 — Publicar o site (grátis)

Opção mais simples, o **Netlify**:

1. Crie uma conta grátis em **https://app.netlify.com**.
2. Vá em **Add new site → Deploy manually** e **arraste a pasta `missoes-a-dois` inteira** para a página.
3. Em alguns segundos você recebe um link tipo `https://nome-aleatorio.netlify.app`. Em *Site configuration → Change site name* dá para trocar o nome.
4. Volte ao Firebase → **Authentication → Configurações → Domínios autorizados** → **Adicionar domínio** → cole `nome-aleatorio.netlify.app` (sem `https://`).

Sempre que mudar algum arquivo, arraste a pasta de novo na aba **Deploys** do site.

## Passo 3 — Instalar nos dois celulares

1. No Android, abra o link no **Chrome**.
2. Toque nos **⋮** (três pontinhos) → **Instalar app** (ou "Adicionar à tela inicial").
3. Abra pelo ícone novo e entre com **Google**, **e-mail** ou **telefone**. Depois, **permita a localização**.
   - Use sempre o mesmo método para entrar, senão o Firebase pode criar uma conta separada.
4. **Você:** toque em **CRIAR CASAL** → aparece um código de 6 letras → envie para ela.
5. **Ela:** cria a conta dela → **ENTRAR COM CÓDIGO** → digita o código. Pronto, conectados ❤️
6. (Opcional) No Perfil, toque em **Ativar notificações**.

## Quer um arquivo .apk de verdade? (opcional)

Com o site já publicado, entre em **https://www.pwabuilder.com**, cole o link do seu site → **Package for stores → Android** → baixe o pacote. Dentro vem um `.apk` que dá para instalar direto no celular (é preciso permitir "instalar apps de fontes desconhecidas").

---

## Como funciona

| Aba | O que faz |
|---|---|
| **Mapa** | Mapa neon com vocês dois (azul-turquesa = você, rosa = ela) e as missões. **🏪 Comércios** mostra padarias, mercados, farmácias etc. Toque num comércio → **Criar missão aqui**. Também dá para buscar pelo nome ou **segurar o dedo no mapa** para marcar qualquer ponto. |
| **Localização** | Cartões com onde cada um está, endereço, bateria, a distância entre vocês e um botão de rota. |
| **Chat** | Conversa do casal. As missões criadas, concluídas e avaliadas aparecem ali automaticamente. |
| **Relacionamento** | Status do casal (de "Alerta" até "Lendários"), nível e XP, satisfação de um com o outro, sequência de dias, gráfico das notas e conquistas. |

**Ciclo da missão:** um cria para o outro → o outro toca em **Marcar como concluída** → para quem criou, abre automaticamente a tela de **avaliação (1 a 5 estrelas + comentário)** → a nota alimenta a aba Relacionamento.

**Pontos:** cada missão concluída vale 10 XP, e cada estrela da avaliação vale mais 20 XP. O status do casal usa a média das últimas 10 avaliações.

## Limitações importantes

- **Localização só atualiza com o app aberto** (ou recém-minimizado). Apps web não conseguem rastrear em segundo plano. Para rastreamento contínuo, só um app nativo.
- **Notificações** só chegam enquanto o app ainda está rodando. Notificação com o app fechado exigiria o Firebase Cloud Messaging e um servidor, o que não está incluso.
- **Comércios** vêm do OpenStreetMap, que é gratuito. Se a padaria do seu bairro não aparecer, use a busca ou segure o dedo no mapa sobre ela. Você também pode cadastrá-la em openstreetmap.org, e ela aparece para todo mundo.
- O visual é inspirado em mapas de jogos de mundo aberto (neon, pôr do sol, pinos de missão), sem usar marcas ou artes de nenhum jogo.

## Arquivos

- `index.html`, `style.css`, `app.js`: o app
- `firebase-config.js`: **onde você cola sua configuração**
- `backend-firebase.js`: sincronização real; `backend-demo.js`: modo demonstração
- `firestore.rules`: regras de segurança (só vocês dois veem os dados do casal)
- `manifest.webmanifest`, `sw.js`, `icons/`: o que torna o app instalável
