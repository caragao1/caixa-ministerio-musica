# Caixa do Ministério de Música

Site para acompanhar o caixa do ministério e receber as mensalidades via Pix (EFÍ).

- Saldo e entradas do ministério calculados a partir dos Pix recebidos na EFÍ (veja "Conta compartilhada")
- Rodízio de 3 grupos: cada membro paga num mês e só volta a pagar 3 meses depois
- O membro escolhe o nome, paga o Pix (QR Code / copia e cola) e a tela confirma sozinha
- Login e senha para ver o site; painel `/admin` (senha própria) para gerenciar membros

> **Repositório público:** nenhum nome de membro, credencial ou certificado vai no código.
> Os membros ficam no banco (Upstash Redis) e são cadastrados pelo painel admin.

## Regras

- Mensalidade: `MENSALIDADE` (padrão R$ 30,00), individual.
- Rodízio: `RODIZIO_BASE` (AAAA-MM) é o mês em que o **grupo 1** paga. Depois vêm o grupo 2 e o 3, e o ciclo se repete.
  Com `2027-01`: jan/2027 = grupo 1, fev/2027 = grupo 2, mar/2027 = grupo 3, abr/2027 = grupo 1… Antes do mês-base o site informa que o rodízio ainda não começou e não gera cobranças.

## Atrasos

Cada membro deve a mensalidade nos meses do **seu** grupo, a partir do mês em que começou a ser cobrado (`desde`; padrão: início do rodízio, ou o mês do cadastro se o rodízio já começou).

- Quem não paga no seu mês fica **Atrasado** nos meses seguintes, até pagar.
- Quando o grupo da pessoa volta e ela ainda não pagou, a dívida **acumula** (uma mensalidade por ciclo).
- O Pix gerado cobra o **total acumulado** e, ao ser pago, quita todos os meses em aberto de uma vez.
- No painel admin, cada mês devido aparece como etiqueta (• em aberto, ✓ pago) e pode ser marcado/desmarcado manualmente (ex.: pagou em dinheiro). O campo de mês ajusta desde quando a pessoa é cobrada.

## Conta compartilhada

Como a conta EFÍ também é usada para outras coisas, o saldo **não** é o saldo da conta. Ele é a soma dos Pix **recebidos** que são do ministério, desde `SALDO_DESDE`:

1. gerados por este site (o `txid` começa com `CX`); ou
2. recebidos fora do site com a palavra `EFI_PALAVRA_CHAVE` (padrão "ministerio", sem diferenciar acento/maiúscula) na mensagem do pagador.

Despesas são lançadas manualmente em **Admin → Despesas** e descontadas do saldo (aparecem como saídas no extrato). Pix devolvidos também são descontados.

## Credenciais da EFÍ

Na aplicação da EFÍ (API Pix), habilite estes escopos:

| Escopo | Para quê |
| --- | --- |
| `pix.read` | Pix recebidos (saldo e entradas) |
| `cob.read` / `cob.write` | consultar e **criar cobranças** (não movimenta dinheiro) |

O certificado `.p12` vai em base64 na variável `EFI_CERT_BASE64`:

```bash
base64 -w0 certificado.p12     # Linux/Mac/Git Bash
```
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("certificado.p12"))   # Windows
```

## Rodando local (dados fictícios)

```bash
npm install
cp .env.example .env.local     # preencha; use EFI_MOCK=true para testar sem a EFÍ
npm run dev
```

Com `EFI_MOCK=true` o saldo/extrato são fictícios e o Pix "é pago" 8 segundos depois de gerado.

## Deploy na Vercel

1. Importe o repositório na Vercel.
2. Em **Storage / Marketplace**, adicione **Upstash Redis** (preenche `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`).
3. Cadastre as demais variáveis de `.env.example` (nunca no repositório).
4. Entre em `/login` como admin, vá em **Admin** e cadastre os membros (um por linha: `Nome, grupo`).

### Confirmação de pagamento

- **Automática pela tela:** enquanto o membro está com o QR aberto, o site consulta a cobrança na EFÍ.
- **Webhook (recomendado):** registre na EFÍ a URL `https://SEU-SITE/api/webhook?secret=<EFI_WEBHOOK_SECRET>`
  para a sua chave Pix. A EFÍ chama `.../pix` no final; já está tratado. Como a Vercel não valida mTLS,
  registre o webhook com o cabeçalho `x-skip-mtls-checking: true`. O corpo do webhook não é confiado:
  cada `txid` é reconsultado na EFÍ antes de marcar como pago.
- Pagamentos fora do site (dinheiro etc.) podem ser marcados manualmente no painel admin.

## Segurança

- Sessão por cookie assinado (HttpOnly). Dois perfis: membro (`SITE_USER`) e admin (`ADMIN_USER`).
- Todas as rotas da API exigem sessão; as de admin exigem o perfil admin.
- Não há envio de dinheiro: o código só consulta saldo/extrato e cria cobranças.
