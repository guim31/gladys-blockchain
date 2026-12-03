# Blockchain.com

Siga el **saldo de sus direcciones Bitcoin** en Gladys: el importe en BTC, su valor en su divisa, el número de
transacciones y la fecha de la última, leídos en la API pública de
[Blockchain.com](https://www.blockchain.com), con [mempool.space](https://mempool.space) como respaldo. Sin
cuenta ni clave de API.

Esta integración solo sigue **direcciones**. Para las comisiones, la mempool, los bloques y la red, vea la
integración **Bitcoin Monitor** de la tienda: ambas pueden instalarse a la vez.

**Solo lectura**: la integración solo lee datos públicos y nunca pide una clave privada, una frase de
recuperación ni un archivo de monedero. No puede enviar nada. Sin afiliación con Blockchain.com.

## Qué obtiene

- Un **dispositivo por dirección**, con el nombre que usted le dé: saldo en BTC, valor en su divisa (euro,
  dólar, libra esterlina, franco suizo, dólar canadiense o australiano, yen), número de transacciones y fecha
  de la última, con su historial.
- Un dispositivo **total** cuando sigue varias direcciones: la suma de los saldos y su valor.
- Un **widget del panel** que lista las direcciones con su saldo y su valor, y el total.
- Dos **desencadenantes de escena**: fondos recibidos y fondos enviados en una dirección.
- Una **acción de escena**: leer el saldo de una dirección (o el total) en una frase para enviar por mensaje o
  hacer leer en voz alta.

## Requisitos

- Gladys Assistant 5.1 o posterior.
- Acceso a Internet desde el equipo de Gladys (la integración lee `blockchain.info` y `mempool.space`).

## Configuración

### Ajustes

| Ajuste                     | Qué hace                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Direcciones Bitcoin        | Separadas por punto y coma, 20 como máximo, cada una con un nombre opcional: `Ahorro: bc1q…; Donaciones: 3J98…`. |
| Divisa del valor           | EUR, USD, GBP, CHF, CAD, AUD o JPY (EUR por defecto), a la cotización del bitcoin de Blockchain.com.             |
| Intervalo de actualización | De 5 a 60 minutos (10 por defecto).                                                                              |
| Idioma de los textos       | Nombres de los dispositivos y funciones (al crearlos) y textos enviados a las escenas. Francés por defecto.      |

Se aceptan todos los tipos de direcciones de la red principal: legacy (`1…`), P2SH (`3…`), SegWit (`bc1q…`) y
Taproot (`bc1p…`). Se comprueba la suma de control de cada dirección: una dirección con un error de escritura
se ignora, y el estado de la integración la menciona. Las claves públicas extendidas (xpub) y las direcciones
de testnet no son compatibles.

Guarde, abra la pestaña **Descubrir** de la integración y cree los dispositivos que desee.

El botón **Mostrar los saldos ahora** de la configuración lee todas las direcciones a la vez e indica qué
fuente ha respondido.

### Privacidad

Las direcciones seguidas se envían a Blockchain.com (y a mempool.space cuando Blockchain.com no responde) en
cada lectura: estos servicios pueden vincularlas a la dirección IP pública de su hogar. Solo se envían
direcciones públicas, nunca nada que permita gastar sus bitcoins. Las direcciones y sus últimos saldos se
guardan en el volumen de datos de la integración, en su Gladys.

## Dispositivos

| Función            | Tipo               | Descripción                                                              |
| ------------------ | ------------------ | ------------------------------------------------------------------------ |
| Saldo              | Divisa, en bitcoin | Transacciones confirmadas y sin confirmar, como Blockchain.com.          |
| Valor              | Divisa             | Saldo multiplicado por la cotización del bitcoin, redondeado al céntimo. |
| Transacciones      | Contador           | Número de transacciones de la dirección.                                 |
| Última transacción | Texto              | Fecha y hora de la última transacción, en la zona horaria de Gladys.     |

El dispositivo total solo tiene el saldo y el valor. Los nombres de las funciones se asignan al crearlas, en
el idioma de la configuración. Cambiar de divisa cambia la unidad del valor: Gladys ofrece entonces
**actualizar** el dispositivo en la pestaña Descubrir.

## Widget del panel

**Saldos Bitcoin** lista las direcciones seguidas con su saldo y su valor, y después el total, con los nombres
dados en Gladys. Toque una fila para ver la dirección completa, sus transacciones y la fecha de la última, y
un enlace al explorador de Blockchain.com. Dos ajustes ocultan el valor y el total. El widget muestra 8 filas
como máximo: a partir de 7 direcciones, el total se queda en la última fila.

## Desencadenantes de escena

- **Bitcoin: fondos recibidos**: el saldo de una dirección ha subido.
- **Bitcoin: fondos enviados**: el saldo de una dirección ha bajado.

Elija una dirección, o ninguna para todas. Una transacción sin confirmar ya cuenta: el desencadenante se activa en la lectura que sigue a la transacción (cada 10 minutos por defecto). Un
movimiento hecho mientras Gladys estaba detenida se activa en el siguiente arranque.

Variables: nombre de la dirección, la dirección, importe (BTC), nuevo saldo (BTC), importe en divisa, divisa,
y una frase lista para usar («Ahorro ha recibido 0,015 BTC (774,08 €). Saldo: 0,19769271 BTC.»).

## Acciones de escena

**Bitcoin: leer un saldo** da el saldo de una dirección (o el total) y su valor: una frase, el saldo en BTC,
el valor y la divisa, para usar en las acciones siguientes de la escena.

## Ejemplos de escenas

- Recibir un mensaje al llegar un pago: desencadenante **Bitcoin: fondos recibidos** en la dirección, después
  **Enviar un mensaje** con la frase del desencadenante.
- Cada domingo por la mañana, hacer leer el total: desencadenante a una hora fija, acción **Bitcoin: leer un
  saldo** en el dispositivo total, después **Decir una frase** con su texto.
- Vigilar un monedero frío: desencadenante **Bitcoin: fondos enviados** en su dirección, después una
  notificación. Una dirección así nunca debería enviar nada.

## Fuentes de datos y límites de uso

- **Blockchain.com**: la API pública (`multiaddr`, `rawaddr`, `ticker`), sin clave. Blockchain.com pide no
  superar una solicitud cada 10 segundos; la integración hace dos por lectura, como mucho cada 5 minutos, más la última transacción de 3 direcciones con movimiento como máximo, espaciadas. Un rechazo (HTTP 429) deja tranquila a Blockchain.com durante una hora.
- **mempool.space**: la API REST pública, usada cuando Blockchain.com no responde, una solicitud por dirección,
  espaciadas. mempool.space aplica un límite de uso razonable.
- La cotización es la última cotización del bitcoin de la fuente, leída de nuevo en cada lectura. Es
  indicativa.

Las dos fuentes pueden contar una dirección de forma algo distinta (transacciones sin confirmar, la recompensa
no gastable del primer bloque): cuando cambia la fuente, la nueva lectura es un nuevo punto de partida y no
activa nada.

## Solución de problemas

- **Ningún dispositivo en la pestaña Descubrir**: compruebe que las direcciones están guardadas y son válidas;
  el estado de la integración lista las entradas ignoradas.
- **«Blockchain.com no responde»** en el estado: mientras tanto, los saldos se leen en mempool.space.
- **«Ni Blockchain.com ni mempool.space responden»**: compruebe el acceso a Internet del equipo de Gladys. Se
  conservan los últimos saldos.
- **Falta el valor**: aún no se ha leído ninguna cotización del bitcoin; vuelve en la lectura siguiente.
- Registros detallados: `LOG_LEVEL=debug` en el contenedor.

## Límites

- Solo direcciones de la red principal de Bitcoin: sin xpub, sin otra criptomoneda, sin testnet.
- 20 direcciones como máximo.
- Un saldo sigue las transacciones vistas por la fuente: una transacción sin confirmar reemplazada o abandonada
  lo hace volver atrás, y activa el desencadenante en el otro sentido.
- Cotizaciones y saldos son solo informativos: no para la contabilidad ni los impuestos.
