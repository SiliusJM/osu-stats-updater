# osu! Stats Updater

Aplicación de escritorio que obtiene las estadísticas de osu! de un jugador y mantiene actualizado un comando de bot de StreamElements en tiempo real, de modo que los espectadores en el chat de Twitch puedan consultar las estadísticas actuales del streamer escribiendo un solo comando.

---

## Capturas de pantalla

| Bot en ejecución | Configuración |
|---|---|
| ![Bot en ejecución](assets/screenshots/programa-iniciado.png) | ![Configuración](assets/screenshots/configuracion.png) |

**Resultado en el chat de Twitch:**

![Chat de Twitch](assets/screenshots/twitch-chat.png)

---

## Características

- Lee estadísticas en vivo desde la **osu! API v1**: ranking global, ranking por país, PP, accuracy, nivel, número de plays, conteo de rangos (SS / S / A) y horas jugadas.
- Actualiza (o crea) un comando personalizado de **StreamElements** automáticamente en cada ciclo de actualización.
- Toda la configuración — incluyendo qué estadísticas son visibles en el chat — se gestiona desde una **interfaz de escritorio integrada** (sin necesidad de navegador).
- Preserva la configuración existente del comando de StreamElements (palabras clave, cooldowns, alias) al actualizar el texto de respuesta.
- Las credenciales se almacenan **únicamente de forma local** y nunca se suben al control de versiones.
- La pestaña **Top mundial** busca puestos del jugador en dificultades **Ranked** y **Loved** de los cuatro modos con la API v2, muestra sus datos y guarda una hoja de Excel.
- La ventana y su botón en la barra de tareas de Windows usan el logo de osu! incluido en `assets/icons/osu-logo.ico`.

---

## Requisitos

| Dependencia | Versión |
|---|---|
| [Node.js](https://nodejs.org/) | 22.12 o superior (requerido por Electron 45) |
| npm | Incluido con Node.js |

---

## Configuración inicial

### 1. Clonar el repositorio

```bash
git clone https://github.com/SiliusJM/osu-stats-updater.git
cd osu-stats-updater
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Obtener las credenciales

#### osu! API Key

1. Iniciar sesión en [osu.ppy.sh](https://osu.ppy.sh).
2. Hacer clic en el avatar (arriba a la derecha) → **Configuración**.
3. Bajar hasta la sección **API heredada** → clic en **Mostrar clave API**.
4. Si aún no se tiene una clave, registrar una nueva aplicación con cualquier nombre y usar `https://streamelements.com/dashboard/bot/commands/custom` como URL.

#### OAuth de osu! API v2 para Top mundial

La clave heredada anterior sigue siendo necesaria para el bot. La búsqueda de puestos usa además un **Client ID** y **Client Secret** de una aplicación OAuth creada en la [configuración de osu!](https://osu.ppy.sh/home/account/edit#oauth). Copia ambos valores en los campos nuevos de **Configuración** solo si usarás Top mundial: el bot funciona sin estas credenciales v2. La aplicación solicita un token `client_credentials` con alcance `public`; no necesita la contraseña de osu!.

#### StreamElements — Account ID y JWT Token

1. Iniciar sesión en [StreamElements](https://streamelements.com).
2. Hacer clic en el avatar (arriba a la derecha) → **Mi Cuenta** o **Channel settings**.
3. Abrir la pestaña **Channels**.
4. Copiar el **Account ID** de Twitch (ejemplo: `5edc06d994438f3f2a2...`).
5. Copiar el **JWT Token** de Twitch desde la misma pantalla.

### 4. Configurar la aplicación

Al iniciar la aplicación, ir a la pestaña **⚙️ Configuración**, rellenar todos los campos y hacer clic en **Guardar configuración**.

---

## Ejecución

**Windows (recomendado — sin ventana de terminal):**

```
Doble clic en  run.vbs
```

**Windows (con salida de terminal para depuración):**

```
Doble clic en  run.bat
```

**Inicio manual:**

```bash
npm start
```

En el primer inicio, si `node_modules` no existe, el lanzador instalará las dependencias automáticamente antes de abrir la aplicación.

---

## Interfaz

### Pestaña Bot

- Botón **▶ Iniciar** — arranca el bot y muestra el log en tiempo real.
- Botón **■ Detener** — detiene el bot.
- Botón **Limpiar** — limpia la consola de log.
- Al guardar la configuración mientras el bot está en ejecución, se reinicia automáticamente con los nuevos ajustes.

### Pestaña Top mundial

1. Guarda tu usuario de osu! y las credenciales OAuth v2 en **Configuración**.
2. Abre **Top mundial** y elige el modo (`osu!standard`, `osu!taiko`, `osu!catch` u `osu!mania`). **Clásica + lazer** es la tabla inicial e incluye puntuaciones de ambos clientes en una sola clasificación (`legacy_only=0`). **Clásica** consulta solo la clasificación clásica (`legacy_only=1`). Un score puede ocupar puestos distintos en cada tabla.
3. Elige un puesto máximo de **50, 100, 200, 250 o 500** y pulsa **Buscar / actualizar**. Se consultan las páginas de `most_played`, se conservan las dificultades Ranked o Loved del modo elegido (y los mapas estándar convertibles para los otros modos) y se comprueba el puesto mundial del mejor score del jugador en cada una. El puesto máximo y los selectores de modo y tabla quedan bloqueados mientras se busca.
4. La tabla se actualiza durante la búsqueda y muestra mapa, puesto, estado, icono de rango, accuracy, 100, 50, misses, PP, veces jugado y un enlace directo. Los PP se muestran sin decimales ni redondeo, con el valor completo al pasar el cursor. Puedes seleccionar el nombre completo de un mapa para copiarlo.
5. La aplicación guarda el avance cada 20 mapas y al detenerse. **Detener** permite reanudar más tarde. Al terminar, crea un `.xlsx` en la carpeta de datos locales de la aplicación. **Guardar Excel** vuelve a crear el archivo con el filtro elegido; su nombre incluye usuario, modo, tipo de tabla y Top máximo. La ruta se puede seleccionar y copiar; **Abrir carpeta de Excel** muestra los archivos. Borrar un Excel no borra la caché de búsqueda.

La búsqueda hace **como máximo una petición cada 2,5 segundos** desde esta función (24/minuto), se detiene ante HTTP 429 o 403 y no repite de inmediato las comprobaciones ya guardadas. Actualiza los puestos hasta el Top 500 después de 24 horas, los demás después de 30 días y vuelve a descubrir mapas después de 24 horas. Si aumenta el recuento de jugadas de un mapa, vuelve a comprobarlo aunque su plazo no haya vencido. La posición puede cambiar entre comprobaciones: la fecha visible indica la vigencia de cada fila. Los resultados y fechas se guardan por modo y tipo de tabla. La caché antigua de osu!standard se conserva como tabla combinada; la primera búsqueda clásica debe revisar sus mapas una vez. `most_played` enumera dificultades con recuento de jugadas; **no** entrega cada intento individual ni garantiza que haya un score online para cada mapa jugado.

Un perfil con miles de mapas puede tardar horas en la primera búsqueda. El límite de peticiones reduce la carga, pero **no garantiza que osu! permita un barrido masivo**. Revisa sus [normas actuales de uso de la API](https://osu.ppy.sh/docs/) antes de ejecutarlo. Esta función no consulta servicios no oficiales ni rutas privadas.

### Pestaña Configuración

| Campo | Descripción |
|---|---|
| **Nombre de usuario** | El username exacto del perfil de osu! |
| **Modo del bot** | Uno de los cuatro modos; Top mundial se elige por separado |
| **osu! API Key** | Clave de API heredada de `osu.ppy.sh` |
| **OAuth Client ID y Client Secret** | Opcionales para el bot; necesarios para Top mundial |
| **Account ID** | ID de cuenta / canal mostrado en los ajustes de SE |
| **JWT Token** | Token JWT de los ajustes de cuenta de SE |
| **Nombre del comando** | Palabra activadora del comando en el chat (sin `!`) |
| **Intervalo de actualización** | Cada cuántos segundos se consultan las estadísticas |

Botón **🔌 Probar conexión** — verifica que las credenciales de osu! y StreamElements sean correctas antes de iniciar el bot.

### Estadísticas configurables

Cada estadística puede activarse o desactivarse de forma independiente desde la sección **Mostrar en el chat**:

| Toggle | Ejemplo en el chat |
|---|---|
| 👤 Nombre | `👤 SiliusJM` |
| 🌍 Puesto mundial | `🌍 #205,998` |
| 🏳️ Puesto nacional | `🇲🇽 #233` |
| 🎯 PP total | `🎯 3,679pp` |
| ✨ Accuracy | `✨ 97.63%` |
| ⭐ Nivel | `⭐ Lvl 100` |
| 🎮 Plays totales | `🎮 12,345 plays` |
| 🏅 Rangos SS/S/A | `SS:12 S:81 A:230` |
| ⏱️ Horas jugadas | `⏱️ 1,823h` |

> Los cambios en la configuración toman efecto inmediatamente al guardar.

---

## Ejemplo de resultado en el chat

```
🎵 osu! | 👤 SiliusJM | 🌍 #205,998 | 🇲🇽 #233 | 🎯 3,679pp | ✨ 97.63%
```

---

## Primer uso (después de clonar)

Al abrir la app por primera vez las credenciales están vacías. Antes de iniciar el bot:

1. Ir a la pestaña **⚙️ Configuración**.
2. Rellenar **todos** los campos, incluyendo el **Nombre del comando** (ej: `osu`).  
   ⚠️ Si el campo *Nombre del comando* queda vacío, el bot fallará con un error 400 al intentar crear el comando en StreamElements.
3. Hacer clic en **💾 Guardar configuración**.
4. Hacer clic en **🔌 Probar conexión** para verificar que las credenciales sean correctas.
5. Recién entonces ir a la pestaña **🤖 Bot** y hacer clic en **▶ Iniciar**.

> Si el bot muestra `HTTP 400 "command is not allowed to be empty"`, significa que el campo *Nombre del comando* estaba vacío al momento de guardar. Completarlo y guardar de nuevo resuelve el problema.

---

## Seguridad

- `config.json` está listado en `.gitignore` y nunca se subirá a un repositorio público.
- El Client Secret de OAuth también permanece en `config.json`; la caché de mapas y puestos no almacena claves ni tokens.
- Se incluye `config.example.json` con valores de ejemplo vacíos como referencia.
- Las credenciales se almacenan solo en la máquina local y nunca se transmiten a ningún destino que no sea la API oficial de osu! y la API de StreamElements.

---

## Estructura del proyecto

```
osu-stats-updater/
├── main.js                        # Proceso principal de Electron
├── preload.js                     # Puente IPC seguro
├── gui.html                       # Interfaz de escritorio
├── index.js                       # Lógica del bot (osu! API + StreamElements)
├── top-search.js                  # Búsqueda API v2, caché y exportación Excel
├── top-ui.js                      # Tabla y controles de Top mundial
├── config.json                    # Credenciales locales (excluido de git)
├── config.example.json            # Plantilla de configuración sin datos
├── run.vbs                        # Lanzador silencioso (sin ventana de terminal)
├── run.bat                        # Lanzador alternativo
├── assets/
│   └── screenshots/               # Capturas de pantalla para el README
└── package.json
```

---

## Licencia

MIT
