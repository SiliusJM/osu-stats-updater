# osu! Stats Updater

Aplicación de escritorio para mostrar tus estadísticas de osu! en un comando de Twitch con StreamElements y consultar tus puestos mundiales por mapa y por modos de osu.

---

## Capturas de pantalla

![Top mundial en osu!standard, tabla Clásica y Top 50](assets/screenshots/top-mundial-user.png)

| Bot en ejecución | Configuración |
|---|---|
| ![Bot en ejecución](assets/screenshots/programa-iniciado.png) | ![Configuración](assets/screenshots/configuracion.png) |

**Captura anterior del comando en el chat de Twitch**

![Chat de Twitch](assets/screenshots/twitch-chat.png)

---

## Características

- Consulta periódicamente la **API v1 de osu!** para obtener el ranking global y nacional, PP, precisión, nivel, jugadas, rangos SS/S/A y horas jugadas.
- Crea el comando de **StreamElements** cuando hace falta y actualiza su respuesta si cambian las estadísticas. Al actualizarla, conserva los ajustes del comando, como los alias y los tiempos de espera.
- Permite elegir qué estadísticas aparecen en Twitch desde **Configuración**.
- **Top mundial** consulta la **API v2 de osu!** para encontrar puestos por dificultad **Ranked** o **Loved** en los cuatro modos. Guarda el avance y permite exportar resultados a Excel.
- La ventana y su botón en la barra de tareas de Windows usan el logo de osu! incluido en `assets/icons/osu-logo.ico`.

---

## Requisitos

| Requisito | Detalle |
|---|---|
| Windows | Para abrir la aplicación con `run.vbs` u `osu-stats.bat` |
| [Node.js](https://nodejs.org/) | 22.12 o superior. El instalador incluye npm |
| Internet | Para instalar dependencias y acceder a los servicios de osu! y StreamElements |

---

## Configuración inicial

1. **Instala Node.js y descarga el proyecto.** En GitHub, pulsa **Code → Download ZIP** y extrae la carpeta. [Repositorio del proyecto](https://github.com/SiliusJM/osu-stats-updater)
2. **Abre la aplicación.** Haz doble clic en `run.vbs` en la carpeta extraída. Si falta `node_modules`, el lanzador instala las dependencias. Cuando se abra la ventana, entra en **Configuración**.
3. **Conecta tu cuenta de osu!** Escribe tu nombre de usuario tal como aparece en tu perfil. En los ajustes de tu cuenta, abre **API heredada** y copia la clave en **osu! API Key**. Si tienes que registrarla, puedes usar `https://streamelements.com/dashboard/bot/commands/custom` como URL de la aplicación. [Ajustes de osu!](https://osu.ppy.sh/home/account/edit)
4. **Conecta tu canal de Twitch.** En los ajustes de StreamElements, abre **Channels** y copia el **Account ID** de tu canal. Activa **Show Secrets** para ver y copiar el **JWT Token**. Pega ambos en **Configuración**. [Guía de StreamElements](https://docs.streamelements.com/getting-started/account-settings#finding-your-account-id-and-jwt-token)
5. **Añade OAuth si vas a usar Top mundial.** En los ajustes de osu!, registra una aplicación OAuth, deja vacía la URL de redirección y copia el **Client ID** y el **Client Secret** en **Configuración**. Puedes dejar estos campos vacíos si solo quieres usar el bot. [Ajustes de osu!](https://osu.ppy.sh/home/account/edit#oauth) · [Registro de aplicaciones OAuth](https://osu.ppy.sh/docs/#registering-an-oauth-application)
6. **Guarda y empieza.** Escribe `osu` como nombre del comando para usar `!osu` en Twitch y pulsa **Guardar configuración**. Para el bot, pulsa **Probar conexión**, abre **Bot** y pulsa **Iniciar**. Para buscar puestos, abre **Top mundial** y pulsa **Buscar / actualizar**.

---

## Ejecución

- En Windows, abre `run.vbs` con doble clic. `osu-stats.bat` también abre el mismo lanzador.
- Para instalar y abrir la aplicación desde una terminal, ejecuta estos comandos desde la carpeta del proyecto.

```bash
npm ci
npm start
```

---

## Interfaz

### Pestaña Bot

- Botón **▶ Iniciar** — arranca el bot y muestra el log en tiempo real.
- Botón **■ Detener** — detiene el bot.
- Botón **Limpiar** — limpia la consola de log.
- Al guardar la configuración mientras el bot está en ejecución, se reinicia automáticamente con los nuevos ajustes.

### Pestaña Top mundial

1. Abre **Top mundial**. La selección inicial es **osu!standard**, tabla **Clásica** y puesto máximo **50**, independientemente del modo del bot. También puedes elegir `osu!taiko`, `osu!catch` u `osu!mania`, usar la tabla **Clásica + lazer** y ampliar el puesto máximo a **100, 200, 250 o 500**. Una misma puntuación puede ocupar distintos puestos según la tabla.
2. Pulsa **Buscar / actualizar**. La aplicación usa `most_played` para descubrir dificultades jugadas y consulta el puesto mundial de tu mejor puntuación en cada mapa Ranked o Loved aplicable al modo. La tabla se actualiza durante la búsqueda y muestra el puesto, el rango, la precisión, los aciertos de 100 y 50, los fallos, los PP, las jugadas y el enlace de cada mapa. Puedes copiar el título y pasar el cursor sobre los PP para ver el valor completo.
3. Puedes pulsar **Detener** y reanudar más tarde. La aplicación guarda el avance cada 20 mapas y al detenerse. Al terminar una búsqueda con resultados, crea un `.xlsx`. **Guardar Excel** exporta la selección actual y **Abrir carpeta de Excel** muestra los archivos. La exportación incluye la fecha de comprobación de cada puesto.

**Frecuencia de consulta.** Top mundial deja al menos **2,5 segundos entre peticiones** a osu! (hasta **24 por minuto**), incluidas la autenticación, la carga de mapas y la consulta de puestos. Se detiene ante HTTP 429 o 403. osu! pide un máximo de 60 peticiones por minuto y desaconseja la recopilación masiva. La primera búsqueda puede tardar horas si tienes miles de mapas. [Normas de uso de osu! API](https://osu.ppy.sh/docs/)

**Caché y cobertura.** Al volver a buscar, la aplicación usa los datos guardados por modo y tabla. Vuelve a descubrir mapas y revisa los puestos del Top 500 a partir de las 24 horas. Los demás se revisan a partir de los 30 días. Si cambia el recuento de jugadas de un mapa, se vuelve a comprobar aunque su plazo siga vigente. La caché antigua de osu!standard aparece en **Clásica + lazer**. `most_played` ofrece dificultades y recuentos de jugadas, con cobertura limitada a los mapas y las puntuaciones que devuelve la API.

### Pestaña Configuración

| Campo | Descripción |
|---|---|
| **Nombre de usuario** | El username exacto del perfil de osu! |
| **Modo del bot** | Uno de los cuatro modos; Top mundial se elige por separado |
| **osu! API Key** | Clave de API heredada de `osu.ppy.sh` |
| **OAuth Client ID y Client Secret** | Opcionales para el bot y requeridos por Top mundial |
| **Account ID** | ID de cuenta / canal mostrado en los ajustes de SE |
| **JWT Token** | Token JWT de los ajustes de cuenta de SE |
| **Nombre del comando** | Palabra activadora del comando en el chat (sin `!`) |
| **Intervalo de actualización** | Cada cuántos segundos consulta estadísticas el bot. Admite de 10 a 3.600 y usa 60 por defecto |

**🔌 Probar conexión** verifica la clave de osu! API v1 y el acceso a los comandos de StreamElements con las credenciales guardadas. Top mundial usa sus credenciales OAuth al iniciar la búsqueda.

### Estadísticas configurables

Puedes activar o desactivar cada estadística en **Mostrar en el chat**. Estos son los valores de ejemplo de `[--SiliusXix--]`.

| Estadística | Ejemplo en el chat |
|---|---|
| 👤 Nombre | `👤 [--SiliusXix--]` |
| 🌍 Puesto mundial | `🌍 #194,037` |
| 🏳️ Puesto nacional | `🇪🇨 #215` |
| 🎯 PP total | `🎯 3,941pp` |
| ✨ Accuracy | `✨ 97.65%` |
| ⭐ Nivel | `⭐ Lvl 99` |
| 🎮 Plays totales | `🎮 40,410 plays` |
| 🏅 Rangos SS/S/A | `SS:292 S:975 A:221` |
| ⏱️ Horas jugadas | `⏱️ 442h` |

> Los cambios en la configuración toman efecto inmediatamente al guardar.

---

## Ejemplo de resultado en el chat

```
🎵 osu! | 👤 [--SiliusXix--] | 🌍 #194,037 | 🇪🇨 #215 | 🎯 3,941pp | ✨ 97.65% | ⭐ Lvl 99 | 🎮 40,410 plays | SS:292 S:975 A:221 | ⏱️ 442h
```

---

## Seguridad

- La aplicación guarda las credenciales en `config.json`, excluido de Git mediante `.gitignore`. La caché de mapas y puestos guarda los datos de búsqueda.
- `config.example.json` incluye marcadores de ejemplo para identificar los campos.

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
├── osu-stats.bat                  # Lanzador alternativo de Windows
├── assets/
│   └── screenshots/               # Capturas de pantalla para el README
└── package.json
```

---

## Licencia

MIT
