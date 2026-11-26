# Certificados extras do bundle TLS

`globalsign_root_ca.pem` é a **GlobalSign Root CA (R1)**:

- SHA-256: `EB:D4:10:40:E4:BB:3E:C7:42:C9:E3:81:D3:1E:F2:A4:1A:48:B6:68:5C:96:E7:CE:F3:C1:DF:6C:D4:33:1C:99`
- Validade: até 28/01/2028

## Por que ele existe

O `porta-inteligente.vercel.app` envia esta cadeia:

```
*.vercel.app  →  WR1 (Google Trust Services)  →  GTS Root R1 (cruzado, assinado pela GlobalSign Root CA)
```

O bundle do ESP-IDF olha o **emissor do último certificado** recebido. Esse emissor é a
GlobalSign Root CA, que saiu da lista de raízes da Mozilla e não vem no bundle padrão.
Sem ela a placa mostra `No matching trusted root certificate found` e o handshake falha
com `-0x3000`.

O `sdkconfig.defaults` resolve isso de duas formas:
1. `CONFIG_MBEDTLS_CERTIFICATE_BUNDLE_CROSS_SIGNED_VERIFY`: aceita o GTS Root R1 cruzado
   (ESP-IDF 5.4+);
2. `CONFIG_MBEDTLS_CUSTOM_CERTIFICATE_BUNDLE_PATH`: adiciona este PEM ao bundle (qualquer versão).

## Conferir a cadeia atual do servidor

```bash
openssl s_client -connect porta-inteligente.vercel.app:443 -servername porta-inteligente.vercel.app -showcerts </dev/null \
  | grep -E "^ *[0-9] s:|^ *i:"
```

Se o Vercel trocar de autoridade certificadora, coloque aqui a raiz nova (PEM, sem linhas
de comentário) e recompile.
