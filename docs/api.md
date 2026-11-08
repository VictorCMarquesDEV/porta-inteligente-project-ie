# API da placa (ESP32 ↔ servidor)

Base: `https://porta-inteligente.vercel.app`
Autenticação: header `Authorization: Bearer <device_token>` (64 caracteres hex, gerado por `supabase/scripts/create_device.sql`).
Conteúdo: `Content-Type: application/json`.

A placa **sempre** inicia a conexão. O caminho servidor → placa é a **resposta** do heartbeat.

---

## `POST /api/device/heartbeat`

Enviado a cada `CONFIG_PORTA_HEARTBEAT_INTERVAL_MS` (padrão 3000 ms).

### Request
```json
{
  "reported_mode": "security",
  "door_state": "closed",
  "alarm_active": false,
  "fw": "0.1.0",
  "rssi": -61,
  "uptime_s": 3600,
  "acked_commands": [12]
}
```

| Campo | Tipo | Obrig. | Descrição |
|---|---|---|---|
| `reported_mode` | `"counter" \| "security"` | sim | Modo que a placa está executando |
| `door_state` | `"open" \| "closed"` | não | Estado atual da porta |
| `alarm_active` | boolean | não | Buzzer ligado? |
| `fw` | string (≤ 32) | não | Versão do firmware |
| `rssi` | int (−127..0) | não | Sinal Wi-Fi em dBm |
| `uptime_s` | int ≥ 0 | não | Segundos desde o boot |
| `acked_commands` | int[] (≤ 50) | não | IDs de comandos **já executados** |

### Response `200`
```json
{
  "desired_mode": "counter",
  "server_time": "2026-11-08T14:00:00.123+00:00",
  "commands": [{ "id": 13, "type": "silence_alarm" }]
}
```

- Se `desired_mode` ≠ modo atual, a placa troca de modo.
- Cada comando é reenviado em todo heartbeat **até** aparecer em `acked_commands`. A placa ignora IDs que já executou.

| Comando | Efeito na placa |
|---|---|
| `silence_alarm` | Desliga o buzzer, emite `alarm_silenced` e **mantém** o modo segurança |

---

## `POST /api/device/events`

Enviado quando há eventos na fila (a cada `CONFIG_PORTA_EVENT_FLUSH_INTERVAL_MS`, padrão 1000 ms), em lotes de até 20 (o servidor aceita até 100). Só é enviado depois que o SNTP sincronizou.

### Request
```json
{
  "boot_id": 1849302211,
  "events": [
    { "seq": 41, "type": "entry",        "occurred_at": "2026-11-08T13:59:58.120Z" },
    { "seq": 42, "type": "door_open",    "occurred_at": "2026-11-08T13:59:59.004Z" },
    { "seq": 43, "type": "mode_changed", "occurred_at": "2026-11-08T14:00:01.500Z", "payload": { "mode": "security" } }
  ]
}
```

| Campo | Descrição |
|---|---|
| `boot_id` | Aleatório (31 bits), gerado a cada boot |
| `seq` | Inteiro > 0, crescente dentro do boot |
| `type` | Um dos tipos abaixo |
| `occurred_at` | ISO-8601 com fuso: o momento **em que aconteceu** |
| `payload` | Objeto opcional |

| `type` | Quando | `payload` |
|---|---|---|
| `entry` | Pessoa entrou (só em `counter`) | — |
| `exit` | Pessoa saiu (só em `counter`) | — |
| `door_open` / `door_close` | Mudança da porta | — |
| `alarm_on` | Alarme disparou | — |
| `alarm_silenced` | Silenciado pelo painel | — |
| `alarm_off` | Desligado por desarme | `{ "reason": "disarmed" }` |
| `mode_changed` | Placa trocou de modo | `{ "mode": "counter" \| "security" }` |
| `boot` | Placa ligou | `{ "mode": "<modo restaurado>" }` |

### Response `200`
```json
{ "accepted": 3, "received": 3 }
```
`accepted < received` significa que parte do lote já existia (reenvio). Isso é normal.

---

## Códigos de erro

| Código | Significado | O que a placa faz |
|---|---|---|
| `400` | JSON inválido | tenta de novo com backoff |
| `401` | Token ausente ou inválido | loga o erro e tenta de novo com backoff |
| `422` | Payload fora do contrato | **descarta o lote** (nunca passaria) |
| `500` | Erro interno | tenta de novo com backoff (até 30 s) |

## Testando com curl

```bash
TOKEN=<device_token>
URL=https://porta-inteligente.vercel.app

curl -s -X POST "$URL/api/device/heartbeat" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"reported_mode":"counter","door_state":"closed","alarm_active":false}'

curl -s -X POST "$URL/api/device/events" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"boot_id\":1,\"events\":[{\"seq\":1,\"type\":\"entry\",\"occurred_at\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}]}"
```
