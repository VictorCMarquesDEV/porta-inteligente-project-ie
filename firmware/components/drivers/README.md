# Drivers (peças)

Cada peça física é **um componente ESP-IDF** nesta pasta. Os drivers implementam uma das interfaces da HAL (`components/hal/include/`):

| Interface | O driver precisa… |
|---|---|
| `hal_presence_driver_t` | detectar uma pessoa **e a direção** (entrada/saída) e chamar o callback uma vez por pessoa |
| `hal_door_driver_t` | informar porta aberta/fechada, **com debounce**, e chamar o callback só na mudança |
| `hal_alarm_driver_t` | ligar/desligar o alarme (`set(true)` mantém ligado até `set(false)`) |

**Drivers existentes:**

| Componente | Interface | Peça |
|---|---|---|
| `presence_hcsr04` | presença | 2× HC-SR04 (externo + interno) com direção |
| `door_mc38` | porta | MC-38, reed switch magnético |
| `alarm_buzzer` | alarme | Buzzer ativo PFD-21N30WQ via NPN |
| `presence_mock`, `door_mock`, `alarm_mock` | todas | Simulados, para testes sem hardware |

As ligações e os pinos de cada peça estão em [`docs/hardware.md`](../../../docs/hardware.md).

**Regras:**
- Os callbacks são chamados em **contexto de tarefa**, nunca de ISR. Se a peça usa interrupção, o driver repassa para uma tarefa própria (fila/notify).
- O driver **não sabe** nada de modo, rede ou servidor. Ele só traduz hardware ↔ HAL.
- Pinos e parâmetros da peça ficam em `Kconfig` (menuconfig), não fixos no código.

## Adicionando ou trocando uma peça (ex.: sirene 12 V no lugar do buzzer)

1. Crie a pasta `components/drivers/alarm_sirene/` com:
   ```
   alarm_sirene/
   ├── CMakeLists.txt          # idf_component_register(SRCS "alarm_sirene.c" INCLUDE_DIRS "include" REQUIRES hal esp_driver_gpio)
   ├── include/alarm_sirene.h  # extern const hal_alarm_driver_t alarm_sirene_driver;
   └── alarm_sirene.c          # #if CONFIG_PORTA_ALARM_DRIVER_SIRENE ... #endif
   ```
   Use os `*_mock` como modelo.

2. Em `main/Kconfig.projbuild`, dentro de `choice PORTA_ALARM_DRIVER`:
   ```
   config PORTA_ALARM_DRIVER_SIRENE
       bool "Sirene 12 V"
   ```
   E as configurações da peça (ex.: `PORTA_SIRENE_GPIO`, `depends on PORTA_ALARM_DRIVER_SIRENE`).

3. Em `main/drivers_registry.c`:
   ```c
   #if CONFIG_PORTA_ALARM_DRIVER_MOCK
       err = hal_alarm_register(&alarm_mock_driver);
   #elif CONFIG_PORTA_ALARM_DRIVER_SIRENE
       err = hal_alarm_register(&alarm_sirene_driver);
   #else
   ```
   E o `#include "alarm_sirene.h"` correspondente, dentro de `#if`.

4. Em `main/CMakeLists.txt`, adicione `alarm_sirene` em `REQUIRES`.

5. No menuconfig: **Porta Inteligente → Drivers (peças)** → selecione a nova peça.

Nada em `mode_manager/`, `net_client/`, `web/` ou `supabase/` muda.
