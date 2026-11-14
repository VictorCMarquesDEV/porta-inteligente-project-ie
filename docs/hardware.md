# Hardware

Montagem baseada nos datasheets das peças (ESP32 Series Datasheet v5.3, HC-SR04 Elecfreaks,
MC-38 Synacorp e Mallory Sonalert PFD-21N30WQ).

## Lista de peças

| Qtd | Peça | Função | Driver no firmware |
|---|---|---|---|
| 1 | Placa ESP32 (DevKit com USB e regulador 3,3 V) | Controlador, Wi-Fi | — |
| 2 | **HC-SR04**, sensor ultrassônico | Detecta passagem e **direção** (um fora, um dentro) | `presence_hcsr04` |
| 1 | **MC-38**, reed switch magnético | Porta aberta/fechada | `door_mc38` |
| 1 | **PFD-21N30WQ**, buzzer ativo (Mallory Sonalert) | Alarme | `alarm_buzzer` |
| 1 | Transistor NPN (2N2222, BC547 ou similar) | Liga o buzzer em 5 V | — |
| 2 | Resistor 1 kΩ | Divisor do ECHO (lado de cima) | — |
| 2 | Resistor 2 kΩ (ou 2,2 kΩ) | Divisor do ECHO (lado de baixo) | — |
| 1 | Resistor 1 kΩ | Base do transistor | — |
| 1 | Resistor 10 kΩ | Base → GND (buzzer mudo durante o boot) | — |
| — | Fonte 5 V (USB ou fonte externa ≥ 1 A), protoboard e jumpers | — | — |

## Mapa de pinos (ESP32)

| Sinal | GPIO | Por que este pino |
|---|---|---|
| HC-SR04 **externo** TRIG | **25** | Saída comum; sem função de boot |
| HC-SR04 **externo** ECHO | **34** | Só entrada (não precisa de saída nem de pull) |
| HC-SR04 **interno** TRIG | **26** | Saída comum; sem função de boot |
| HC-SR04 **interno** ECHO | **35** | Só entrada |
| MC-38 | **27** | Tem pull-up interno (os GPIO 34–39 não têm) |
| Buzzer (base do NPN) | **32** | Saída comum; sem função de boot |

Todos podem ser trocados em **menuconfig → Porta Inteligente → Drivers (peças)**.

**Pinos a evitar** (datasheet do ESP32):
- **0, 2, 5, 12, 15** são *strapping pins*. O nível deles no boot define o modo de inicialização, e um sensor ligado ali pode impedir a placa de ligar.
- **6 a 11** ficam ligados à memória flash interna.
- **1 e 3** são a UART0 (USB/monitor serial).
- **34 a 39** são só entrada e não têm pull-up nem pull-down.

## Ligações

### 1. HC-SR04 (×2): divisor de tensão obrigatório no ECHO

O HC-SR04 funciona em **5 V** e devolve o ECHO em **5 V**. O ESP32 aceita no máximo
**VDD + 0,3 V = 3,6 V** na entrada (tabela 5-3 do datasheet), então o ECHO passa por um divisor:

```
HC-SR04                         ESP32
  VCC  ───────────────────────── 5V (VIN)
  GND  ───────────────────────── GND
  TRIG ───────────────────────── GPIO25 (externo) / GPIO26 (interno)   ← 3,3 V já basta (TTL)
  ECHO ──[ 1 kΩ ]──┬──────────── GPIO34 (externo) / GPIO35 (interno)
                   │
                [ 2 kΩ ]
                   │
                  GND            5 V × 2k / (1k + 2k) ≈ 3,33 V
```

> Não use dois resistores iguais. O resultado seria cerca de 2,5 V, praticamente no limite mínimo de nível alto do ESP32 (0,75 × 3,3 = 2,48 V).

### 2. MC-38: sensor de porta

O MC-38 não tem polaridade. O contato fica **fechado com o ímã junto** (porta fechada) e
**abre quando o ímã se afasta** (porta aberta).

```
MC-38 fio 1 ── GPIO27   (pull-up interno ligado pelo firmware)
MC-38 fio 2 ── GND
```

- Porta **fechada**: contato fechado, GPIO em **0**.
- Porta **aberta**: contato aberto, o pull-up leva o GPIO a **1**.
- Instale o ímã na **folha** da porta e o corpo do sensor no **batente**, a no máximo **15 a 25 mm** um do outro com a porta fechada.
- Se a leitura vier invertida (alguns MC-38 são vendidos como NA), ajuste `Nível lógico com a porta ABERTA` para 0 no menuconfig.
- Com cabo longo (mais de 1 m), coloque um pull-up externo de 10 kΩ do GPIO27 para o 3,3 V, para reduzir ruído.

### 3. Buzzer PFD-21N30WQ via transistor NPN

O buzzer é **ativo**: tem oscilador próprio (3 kHz) e só precisa ser ligado e desligado.
Ele funciona de 3 a 30 V. Em 5 V soa bem mais alto que em 3,3 V, por isso é acionado por um
transistor alimentado pelos 5 V.

```
5V (VIN) ─────────────── buzzer VERMELHO (+)
                         buzzer AZUL (− pulsado, ~3 Hz)  ──┐
                                                           │ coletor
GPIO32 ──[ 1 kΩ ]──┬────────────────────────────── base  NPN
                   │                                       │ emissor
                [ 10 kΩ ]                                 GND
                   │
                  GND
```

- **Fio azul** (− pulsado): o próprio buzzer bipa em cerca de 3 Hz, que é o som típico de alarme. É o padrão do firmware.
- **Fio preto** (− contínuo): som contínuo. Para bipar, ative `Bipe por software` no menuconfig.
- Isole o fio que não for usado.
- O resistor de 10 kΩ entre a base e o GND mantém o buzzer **mudo durante o boot**, enquanto o GPIO ainda está flutuando.
- Consumo de no máximo 12 mA: um 2N2222 ou BC547 com 1 kΩ na base (cerca de 2,6 mA de base) satura com folga.

### 4. Alimentação

- Alimente o ESP32 pela USB ou com 5 V no pino **VIN**. O regulador da placa gera os 3,3 V.
- Os HC-SR04 e o buzzer usam os **5 V** (VIN). O **GND é comum a tudo**.
- Consumo aproximado: ESP32 com Wi-Fi até cerca de 240 mA em pico, HC-SR04 15 mA cada e buzzer 12 mA. Uma fonte de 5 V e 1 A sobra.
- O datasheet do HC-SR04 recomenda ligar **o GND antes** do VCC ao conectar o módulo energizado.

## Instalação dos HC-SR04 na passagem

```
        LADO DE FORA                         LADO DE DENTRO
                       ┌──── porta ────┐
   [HC-SR04 EXTERNO] ──┤               ├── [HC-SR04 INTERNO]
        (GPIO25/34)    │   passagem    │       (GPIO26/35)
                       └───────────────┘
   pessoa entrando:  externo → interno  = ENTRADA
   pessoa saindo:    interno → externo  = SAÍDA
```

- Os dois sensores ficam no **mesmo batente**, apontados **na horizontal, atravessando a passagem**, na altura do tronco (cerca de 1,0 a 1,2 m).
- Separe os dois de **15 a 30 cm** no sentido da passagem: um antes da porta (fora) e outro depois (dentro). Se ficarem muito juntos, os dois detectam ao mesmo tempo e a direção se perde.
- O feixe abre cerca de **15°** (datasheet). Do outro lado deve haver uma superfície **plana**, como o batente oposto ou uma parede, para a medição de referência ficar estável.
- No boot, cada sensor mede a passagem **vazia** e usa essa medida como referência. Por isso, **mantenha a passagem livre por cerca de 1 s ao ligar a placa**. A partir daí, alguém é detectado quando a medida cai abaixo de `referência − margem` (margem padrão: 25 cm).
- Os dois sensores disparam **alternados**, a cada 35 ms, para um não ouvir o eco do outro. Assim cada sensor mede a cada 70 ms, respeitando o mínimo de 60 ms do datasheet.

### Como a direção é decidida

| Situação | Resultado |
|---|---|
| Externo detecta, depois interno | **Entrada** (+1) |
| Interno detecta, depois externo | **Saída** (−1) |
| Detecta só um lado e some por mais de 1,5 s | Nada (a pessoa desistiu) |
| Os dois continuam ocupados depois da contagem | Espera os dois liberarem antes de contar de novo |

Ajustes no menuconfig: distância máxima, margem, intervalo entre disparos e tempo máximo entre os sensores.

## Teste rápido sem a montagem completa

Em **menuconfig → Porta Inteligente → Drivers (peças)**, cada peça pode ser trocada pelo modo
**Simulado**:
- **presença simulada:** entradas e saídas aleatórias;
- **porta simulada:** o botão BOOT faz o papel da porta aberta;
- **alarme simulado:** o LED da placa pisca.

Dá para testar uma peça real por vez.
