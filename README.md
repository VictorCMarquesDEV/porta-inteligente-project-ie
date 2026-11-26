# Porta Inteligente

Sistema de porta com dois modos: **contador de pessoas** (local aberto ao público) e **sistema de segurança** (local fechado, porta aberta dispara o alarme). Uma ESP32 conversa por **HTTPS** com um painel **Next.js** hospedado na Vercel, e os dados ficam no **Supabase**.

```
┌──────────── ESP32 (firmware/) ────────────┐        HTTPS         ┌────── Next.js (web/) ──────┐       ┌──── Supabase ────┐
│ peças → HAL → mode_manager → event_queue  │ ── POST events ────▶ │ /api/device/events         │ ────▶ │ Postgres (RPCs)  │
│                      ▲                    │ ── POST heartbeat ─▶ │ /api/device/heartbeat      │ ◀──── │ pg_cron (agenda) │
│                      └── modo/comandos ◀──│ ◀── resposta ─────── │                            │       │ Realtime ────────┼──▶ navegador
└───────────────────────────────────────────┘                      │ Painel (login, gráficos)   │ ◀──── │ Auth             │
                                                                   └────────────────────────────┘       └──────────────────┘
```

---

## Sumário

1. [Estrutura do repositório](#1-estrutura-do-repositório)
2. [Regras de negócio](#2-regras-de-negócio)
3. [Regras de arquitetura](#3-regras-de-arquitetura)
4. [Regras de desenvolvimento](#4-regras-de-desenvolvimento)
5. [Contrato da API (placa ↔ servidor)](#5-contrato-da-api-placa--servidor)
6. [Banco de dados](#6-banco-de-dados)
7. [Painel: telas e métricas](#7-painel-telas-e-métricas)
8. [Como rodar](#8-como-rodar)
9. [Configuração do Supabase](#9-configuração-do-supabase)
10. [Configuração da Vercel](#10-configuração-da-vercel)
11. [Solução de problemas](#11-solução-de-problemas)

---

## 1. Estrutura do repositório

Um único repositório (monorepo) com três partes independentes:

```
porta-inteligente/
├── firmware/                         # ESP-IDF (abrir esta pasta com a extensão ESP-IDF)
│   ├── main/
│   │   ├── app_main.c                # inicialização
│   │   ├── drivers_registry.c        # ÚNICO arquivo que conhece as peças concretas
│   │   └── Kconfig.projbuild         # menuconfig: Wi-Fi, servidor, token, escolha de drivers
│   └── components/
│       ├── hal/                      # interfaces abstratas (presença, porta, alarme)
│       ├── drivers/                  # ← AS PEÇAS FICAM AQUI (1 componente por peça)
│       │   ├── presence_hcsr04/      #   2× HC-SR04 (fora + dentro) → entrada/saída
│       │   ├── door_mc38/            #   MC-38, reed switch magnético da porta
│       │   ├── alarm_buzzer/         #   buzzer PFD-21N30WQ via transistor NPN
│       │   ├── presence_mock/        #   simulado: entradas/saídas aleatórias
│       │   ├── door_mock/            #   simulado: botão BOOT = porta aberta
│       │   └── alarm_mock/           #   simulado: log + LED da placa
│       ├── mode_manager/             # máquina de estados (contador / segurança / alarme)
│       ├── event_queue/              # buffer offline de eventos
│       └── net_client/               # Wi-Fi, SNTP, HTTPS, heartbeat, envio de eventos
├── web/                              # Next.js 16 (App Router) — gerenciado com Yarn
│   ├── proxy.ts                      # regras de redirecionamento (login)
│   ├── app/
│   │   ├── login/                    # tela de login
│   │   ├── (dashboard)/              # home (painel) e /configuracoes (agenda)
│   │   ├── actions/                  # Server Actions (trocar modo, silenciar, salvar agenda)
│   │   └── api/device/               # rotas chamadas pela ESP32
│   ├── components/                   # gráficos e componentes do painel
│   └── lib/                          # clients Supabase, tipos, auth da placa
├── supabase/
│   ├── migrations/                   # schema versionado (aplicar em ordem)
│   ├── scripts/create_device.sql     # cadastra a placa e gera o token
│   └── scripts/simulate_data.sql     # limpa tudo e gera 30 dias de dados de teste
└── docs/
    ├── api.md                        # contrato detalhado da API da placa
    └── hardware.md                   # peças, pinos, ligações e instalação dos sensores
```

---

## 2. Regras de negócio

### 2.1 Modos de atuação

| Modo | Nome no código | Comportamento |
|---|---|---|
| **Aberto ao público** | `counter` | Conta **entradas** e **saídas**. Porta aberta é normal, sem alarme. |
| **Segurança** | `security` | Contagem **ignorada**. Porta aberta **dispara o alarme** (buzzer). |

- **R1.** Existe **um único modo ativo** por vez, e quem o executa é a placa.
- **R2.** O painel define o **modo desejado** (`desired_mode`). A placa aplica e informa o **modo reportado** (`reported_mode`). O painel mostra "Aplicando na placa…" até os dois coincidirem e depois "Confirmado pela placa".
- **R3.** A placa recebe o modo desejado no próximo **heartbeat** (padrão: a cada 3 s). Esse é o atraso máximo esperado, com a placa online.
- **R4.** O último modo fica salvo na memória da placa (NVS). Se ela reiniciar à noite, **volta em segurança**, mesmo sem rede.

### 2.2 Alarme

- **R5.** No modo segurança, **porta aberta → alarme liga na hora**. Isso acontece localmente, **sem depender de internet**.
- **R6.** O alarme **não desliga ao fechar a porta**. Ele só desliga de duas formas:
  - **Silenciar** (botão no painel): o buzzer para e a placa **continua em segurança**. Se a porta fechar e abrir de novo, o alarme dispara de novo.
  - **Desarmar** (trocar para "aberto ao público"): o buzzer para e a contagem volta.
- **R7.** **Tempo para sair:** ao entrar em segurança, a porta pode ficar aberta por `CONFIG_PORTA_ARM_DELAY_S` (padrão **30 s**) sem disparar. Se continuar aberta quando o tempo acabar, o alarme dispara.
- **R8.** Se a placa reiniciar em segurança com a porta aberta, o alarme dispara imediatamente, sem tempo para sair.
- **R9.** Cada disparo vira um registro em `alarms`, com início, fim, motivo do fim (`silenced` ou `disarmed`) e quem silenciou.

### 2.3 Contagem e ocupação

- **R10.** Só há contagem no modo `counter`. A direção vem de **dois sensores HC-SR04**, um **fora** e outro **dentro** do ambiente:
  - **fora → dentro** = entrada;
  - **dentro → fora** = saída;
  - quem para num sensor e volta não é contado.

  Os detalhes estão em [`docs/hardware.md`](docs/hardware.md).
- **R11.** **Ocupação atual** = entradas − saídas **desde 00:00 do dia** (fuso `America/Recife`), **nunca negativa**. Ela zera todo dia à meia-noite.
- **R12.** **Permanência média** é uma *estimativa* pela Lei de Little (W = L / λ): ocupação média ÷ taxa de entrada. Não identifica ninguém.

### 2.4 Agenda automática

- **R13.** A agenda é **opcional**, com liga/desliga na tela **Configurações**.
- **R14.** Os intervalos cadastrados são os **horários de funcionamento**. **Dentro** de um intervalo vale `counter`; **fora** de todos, vale `security`.
- **R15.** Cada dia da semana pode ter vários intervalos. Eles **não podem se sobrepor** no mesmo dia e o fim deve ser depois do início. O fim pode ser **24:00** (fim do dia). Para passar da meia-noite, divide-se em dois dias (ex.: 22:00–24:00 e 00:00–02:00). Não use 23:59: o minuto 23:59–00:00 ficaria em segurança.
- **R16.** Quem aplica a agenda é o **servidor** (pg_cron, **a cada minuto**). A placa não conhece a agenda, só recebe o modo.
- **R17.** **Troca manual com a agenda ligada:** vale **até a próxima transição da agenda**. Depois disso a agenda volta a mandar. O painel mostra "Troca manual ativa até HH:MM". Se a agenda nunca muda (ex.: sem intervalos), a troca manual vale até a próxima troca manual.
- **R18.** Salvar a agenda **cancela qualquer troca manual** e aplica a agenda imediatamente.

### 2.5 Acesso

- **R19.** Há **um único usuário**, criado no painel do Supabase. **Não existe cadastro público.**
- **R20.** **Deslogado:** qualquer página leva para `/login`. **Logado:** `/login` leva para a home, ou seja, o usuário logado nunca vê o login. Isso é feito pelo [`web/proxy.ts`](web/proxy.ts).
- **R21.** A ESP32 **não usa login**. Ela se autentica com um **token próprio** (`Authorization: Bearer …`), e o banco guarda só o hash SHA-256 desse token.

### 2.6 Conectividade

- **R22.** A placa é considerada **offline** se o último heartbeat tiver mais de **15 s**.
- **R23.** Sem internet a placa **continua contando e alarmando**. Os eventos ficam num buffer em RAM (padrão 256) e são enviados quando a rede volta. Se o buffer encher, os mais antigos são descartados. Se faltar energia, o buffer em RAM se perde.
- **R24.** O envio é **idempotente**: cada evento tem `(boot_id, seq)`, e um reenvio duplicado é ignorado pelo banco.
- **R25.** O horário dos eventos é o do **momento em que aconteceram** na placa (via SNTP), não o do momento em que chegaram.

---

## 3. Regras de arquitetura

- **A1. Peças isoladas.** Código que fala com hardware fica **somente** em `firmware/components/drivers/<peça>/`. Nenhum outro módulo inclui headers de driver, exceto `main/drivers_registry.c`.
- **A2. A HAL é o contrato.** `mode_manager` e `net_client` só conhecem `hal_presence.h`, `hal_door.h` e `hal_alarm.h`. Trocar uma peça **não altera** nenhum outro arquivo além do driver novo, do `Kconfig.projbuild`, do `drivers_registry.c` e do `main/CMakeLists.txt`. Passo a passo em [`firmware/components/drivers/README.md`](firmware/components/drivers/README.md).
- **A3. O servidor não conhece peças.** Ele recebe só eventos semânticos (`entry`, `exit`, `door_open`…).
- **A4. A placa sempre inicia a conexão.** O canal servidor → placa é a **resposta do heartbeat** (modo desejado + comandos). Não há porta aberta na placa.
- **A5. A ESP32 nunca acessa o Supabase diretamente.** Ela fala com o Next.js, que valida o token e usa a **secret key** no servidor.
- **A6. O navegador só lê.** O painel lê as tabelas (RLS: `authenticated` → `select`). **Toda escrita** passa por funções RPC `security definer` (`request_mode`, `request_silence_alarm`, `save_schedule`), chamadas pelas Server Actions.
- **A7. A lógica de negócio fica no banco.** Agenda, aplicação do modo, abertura e fechamento de alarmes e agregações dos gráficos são funções SQL em `supabase/migrations/`. O Next.js valida a entrada (zod) e repassa.
- **A8. Tempo real** vem do **Supabase Realtime** (`postgres_changes`). O painel atualiza os gráficos **incrementalmente** a cada evento e só reconsulta as agregações pesadas a cada 5 min ou na virada do dia.

---

## 4. Regras de desenvolvimento

- **D1. Yarn sempre.** Use `yarn`, `yarn add`, `yarn dev`. **Não use npm**: não comite `package-lock.json`. O `packageManager` está fixado no `package.json`.
- **D2. Segredos fora do git.** `.env*` (exceto `.env.example`) e `firmware/sdkconfig` estão no `.gitignore`. A `SUPABASE_SECRET_KEY` **nunca** leva prefixo `NEXT_PUBLIC_`.
- **D3. O banco só muda por migration.** Toda alteração de schema vira um **novo arquivo** em `supabase/migrations/` com prefixo de data (`AAAAMMDDHHMMSS_descricao.sql`). Migrations já aplicadas não são editadas.
- **D4. Os nomes de eventos são um contrato.** O enum `event_type` do banco, o `eventSchema` em `web/app/api/device/events/route.ts`, `event_type_name()` no firmware e `web/lib/types.ts` **devem bater**. Mudou um, mude os quatro.
- **D5. Antes de subir:** `yarn lint`, `yarn typecheck` e `yarn build` passando em `web/`, e `idf.py build` passando em `firmware/`.
- **D6. Cores dos gráficos** vêm dos tokens em `web/app/globals.css` (claro e escuro), validados para daltonismo e contraste. Não use hex soltos nos componentes.
- **D7. Idioma:** interface e comentários em português; identificadores de código em inglês.

---

## 5. Contrato da API (placa ↔ servidor)

Detalhes e exemplos em [`docs/api.md`](docs/api.md). Resumo:

| Rota | Quem chama | Corpo | Resposta |
|---|---|---|---|
| `POST /api/device/heartbeat` | ESP32, a cada 3 s | `{ reported_mode, door_state, alarm_active, fw, rssi, uptime_s, acked_commands[] }` | `{ desired_mode, server_time, commands: [{id, type}] }` |
| `POST /api/device/events` | ESP32, a cada 1 s se houver fila | `{ boot_id, events: [{ seq, type, occurred_at, payload? }] }` (máx. 100) | `{ accepted, received }` |

Códigos de resposta: `200` = ok · `401` = token inválido · `422` = payload inválido (a placa descarta o lote) · `500` = erro interno (a placa tenta de novo com backoff).

---

## 6. Banco de dados

| Tabela | Conteúdo |
|---|---|
| `devices` | A placa: modo desejado e reportado, porta, alarme, último contato, RSSI, firmware |
| `device_credentials` | Hash do token da placa (inacessível pelo navegador) |
| `events` | Todos os eventos brutos: fonte de todos os gráficos |
| `mode_changes` | Auditoria das trocas de modo (origem `manual` ou `schedule`, quando a placa aplicou) |
| `alarms` | Incidentes de alarme |
| `schedule_settings` | Agenda ligada ou desligada, fuso, troca manual vigente |
| `schedule_intervals` | Horários de funcionamento por dia da semana |
| `commands` | Fila servidor → placa (`silence_alarm`), com status `pending` → `sent` → `acked` |

Funções principais: `device_heartbeat`, `device_ingest_events` (placa) · `request_mode`, `request_silence_alarm`, `save_schedule` (painel) · `apply_schedule` (cron) · `flow_by_bucket`, `daily_totals`, `weekly_heatmap`, `dashboard_summary` (gráficos).

---

## 7. Painel: telas e métricas

**`/login`**: e-mail e senha do usuário único.

**`/` (home)**, tudo em tempo real:

| Bloco | O que mostra |
|---|---|
| Banner de alarme | Aparece só com alarme ativo. Tem o botão **Silenciar alarme**. |
| Modo de atuação | Switch *Aberto ao público ↔ Segurança*, status de confirmação e aviso de agenda ou troca manual |
| Cards | Ocupação atual (destaque) · Entradas hoje · Saídas hoje · Porta · Alarmes hoje · Permanência média |
| Linha do tempo de modos | Faixa 00h–24h com os períodos aberto e segurança, mais marcadores de alarme |
| Fluxo por hora | Barras de entradas × saídas por hora, hoje |
| Ocupação ao longo do dia | Área a cada 15 min, com o pico do dia |
| Visitantes por dia | Barras dos últimos 30 dias, com linha de média |
| Horários de pico | Mapa de calor dia da semana × hora (média de 4 semanas) |
| Eventos ao vivo | Os últimos 30 eventos |
| Saúde da placa | Online/offline, último contato, sinal Wi-Fi, tempo ligada, firmware, tempo médio para aplicar o modo |

**`/configuracoes`**: liga/desliga da agenda e intervalos por dia, com o atalho "copiar segunda para dias úteis".

---

## 8. Como rodar

### 8.1 Web (Next.js)

Pré-requisitos: **Node v24.22.1** (fixado em `web/.nvmrc`) e **Yarn 1.22**.

```bash
cd web
cp .env.example .env.local     # preencha com as chaves do Supabase (seção 9)
yarn install
yarn dev                       # http://localhost:3000
```

### 8.2 Firmware (ESP-IDF)

Pré-requisitos: **ESP-IDF v6.0** (também compila na v5.3+) e a extensão ESP-IDF do VS Code. O cJSON vem do Component Manager (`espressif/cjson`), que é baixado automaticamente no primeiro build.

**Antes de ligar:** monte o circuito conforme [`docs/hardware.md`](docs/hardware.md). O ECHO dos HC-SR04 precisa do divisor 1k/2k, porque 5 V queima a entrada do ESP32.

1. Abra a pasta `firmware/` no VS Code.
2. **ESP-IDF: Set Espressif Device Target** → `esp32`.
3. **ESP-IDF: SDK Configuration Editor (menuconfig)** → **Porta Inteligente**:
   - *Rede e servidor*: SSID, senha, **URL do servidor** (`https://porta-inteligente.vercel.app`) e **token** (gerado na seção 9.4).
   - *Comportamento*: tempo para sair, tamanho do buffer.
   - *Drivers (peças)*: o padrão já são as peças reais (2× HC-SR04, MC-38 e buzzer), com os pinos de [`docs/hardware.md`](docs/hardware.md).
4. **Build, Flash and Monitor**.
5. Ao ligar, **deixe a passagem livre por cerca de 1 s**: os HC-SR04 medem a distância de referência. O monitor serial mostra a referência e o limiar de cada sensor.

Para testar sem o hardware, troque qualquer peça por **Simulado** em *Drivers (peças)*:
- **presença simulada:** pessoas "entram e saem" sozinhas a cada 5–20 s;
- **porta simulada:** segurar o botão BOOT = porta aberta;
- **alarme simulado:** o LED da placa (GPIO2) pisca.

> Para testar a placa contra o `yarn dev` local, a URL precisa ser HTTPS acessível pela placa. Use a URL da Vercel ou um túnel HTTPS (ex.: `cloudflared tunnel --url http://localhost:3000`).

### 8.3 Testar sem a placa

Rode `supabase/scripts/simulate_data.sql` no SQL Editor. Ele **apaga** eventos, trocas de modo, alarmes, comandos e agenda (a placa e o token são **mantidos**) e gera 30 dias completos:

- agenda ativa (seg–sex 08–12 e 14–18 · sáb 08–12 · dom 09–13);
- entradas e saídas com picos às 9–10h e 15–16h; porta abrindo e fechando;
- trocas de modo da agenda e manuais (aberturas antecipadas);
- alarmes noturnos silenciados (com comando confirmado) e desarmados, e pelo menos 1 alarme hoje;
- reboots da placa e estado atual coerente com a agenda.

Pode rodar quantas vezes quiser: cada execução recomeça do zero. Os eventos gerados levam `"seed": true` no `payload`.

---

## 9. Configuração do Supabase

### 9.1 Projeto
1. Crie um projeto em [supabase.com](https://supabase.com). Região sugerida: **South America (São Paulo)**.

### 9.2 Banco
2. **Database → Extensions** → habilite **`pg_cron`** (o `pgcrypto` já vem habilitado).
3. **SQL Editor** → rode, **nesta ordem**, o conteúdo de:
   1. `supabase/migrations/20261108000000_init.sql`
   2. `supabase/migrations/20261108000100_functions.sql`
   3. `supabase/migrations/20261108000200_cron.sql`
   4. `supabase/migrations/20261126000000_fixes.sql`

   *(Alternativa com a Supabase CLI: `supabase link --project-ref <ref>` e `supabase db push`.)*
4. Confira em **Integrations → Cron** (ou `select * from cron.job;`) se o job **`apply-schedule`** está ativo, rodando `* * * * *`.

### 9.3 Realtime
5. **Database → Publications → `supabase_realtime`**: confirme que `devices`, `events`, `mode_changes`, `alarms`, `commands` e `schedule_settings` estão marcadas. A migration já faz isso.

### 9.4 Placa
6. **SQL Editor** → rode `supabase/scripts/create_device.sql`. **Copie o `device_token`**: ele aparece só nessa hora. Ele vai no menuconfig do firmware.

### 9.5 Autenticação (usuário único)
7. **Authentication → Sign In / Providers**:
   - **Allow new users to sign up** → **desligado**.
   - **Email** provider → ligado (e-mail + senha).
8. **Authentication → Users → Add user → Create new user**: e-mail e senha do único usuário, com **Auto Confirm User** marcado.
9. **Authentication → URL Configuration**:
   - **Site URL**: `https://porta-inteligente.vercel.app`
   - **Redirect URLs**: `http://localhost:3000/**` e `https://porta-inteligente.vercel.app/**`

### 9.6 Chaves
10. **Project Settings → API Keys**:
    - **Publishable key** (`sb_publishable_…`) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
    - **Secret key** (`sb_secret_…`) → `SUPABASE_SECRET_KEY` (**só no servidor**)
    - **Project URL** (Project Settings → Data API) → `NEXT_PUBLIC_SUPABASE_URL`

---

## 10. Configuração da Vercel

1. **Add New → Project** → importe o repositório.
2. **Root Directory**: `web`. Isso é obrigatório, porque o Next.js não está na raiz.
3. **Framework Preset**: Next.js (detectado automaticamente). **Node.js Version**: `24.x` (lido do `engines` do `package.json`).
4. **Install Command**: `yarn install --frozen-lockfile` · **Build Command**: `yarn build`. A Vercel detecta o Yarn pelo `yarn.lock`.
5. **Environment Variables** (Production, Preview e Development):

   | Nome | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
   | `SUPABASE_SECRET_KEY` | `sb_secret_…` |

6. **Settings → Functions → Function Region**: `gru1` (São Paulo), perto do Supabase de São Paulo, para menor latência.
7. **Deploy**. Depois:
   - Coloque a URL final em **Site URL** e **Redirect URLs** do Supabase (9.5).
   - Coloque a mesma URL no menuconfig do firmware (`CONFIG_PORTA_SERVER_URL`, sem barra no final).
8. *(Opcional)* **Settings → Deployment Protection**: se a **Vercel Authentication** estiver ligada nos *Preview deployments*, a placa não consegue chamar as URLs de preview. Use sempre a URL de **produção** no firmware.

---

## 11. Solução de problemas

| Sintoma | Causa provável |
|---|---|
| Painel mostra "Nenhuma placa cadastrada" | `create_device.sql` não foi rodado |
| Placa: `heartbeat HTTP 401` | Token errado no menuconfig, ou URL de preview protegida |
| Placa: `aguardando SNTP` | Rede bloqueia NTP (porta UDP 123). Os eventos ficam na fila até sincronizar. |
| Modo fica em "Aplicando na placa…" | Placa offline. Veja "Saúde da placa" e o monitor serial. |
| Agenda não troca sozinha | `pg_cron` não habilitado ou job `apply-schedule` ausente (9.2) |
| Gráficos não atualizam sozinhos | Tabelas fora da publicação `supabase_realtime` (9.3) |
| Placa: `No matching trusted root certificate found` / `-0x3000` | A cadeia do servidor termina numa raiz fora do bundle. Veja [`firmware/certs/README.md`](firmware/certs/README.md) e confira no menuconfig (*Component config → mbedTLS → Certificate Bundle*) se o bundle personalizado e o suporte a cruzados estão ligados |
| Erro de TLS na placa | `CONFIG_MBEDTLS_CERTIFICATE_BUNDLE` desligado, ou relógio muito errado |
| Build do firmware: `cJSON.h` não encontrado | O Component Manager não baixou o `espressif/cjson`. Confira a internet e rode o build de novo (ou `idf.py reconfigure`) |
| Conta entrada como saída | Os sensores estão trocados: inverta os GPIOs *externo* e *interno* no menuconfig |
| Conta pessoas que não passaram | Há algo na frente na hora da calibração, ou a margem está pequena: reinicie com a passagem livre ou aumente *Margem de detecção* |
| Não conta ninguém | ECHO sem divisor ou mal ligado, sensores muito juntos (afaste para 15–30 cm), ou nenhuma superfície plana do outro lado |
| Porta aparece invertida | O MC-38 é do tipo NA: mude *Nível lógico com a porta ABERTA* para 0 |
| Buzzer apita ao ligar a placa | Falta o resistor de 10 kΩ entre a base do transistor e o GND |
