# osu! Stats Updater

Consulta tus puestos mundiales por mapa y comparte tus estadísticas de osu! en Twitch con un comando de StreamElements.

[Descargar v1.0.1 para Windows (ZIP)](https://github.com/SiliusJM/osu-stats-updater/archive/refs/tags/v1.0.1.zip) · [Ver la versión en GitHub](https://github.com/SiliusJM/osu-stats-updater/releases/tag/v1.0.1)

## Vista previa

Las capturas muestran la aplicación con datos de demostración.

### Top mundial

Encuentra tu mejor puesto en dificultades **Ranked** y **Loved**. Puedes elegir entre los cuatro modos de osu!, las tablas **Clásica** y **Clásica + lazer**, y un límite entre Top 50 y Top 500. Los resultados aparecen mientras se realiza la búsqueda y puedes exportarlos a Excel.

![Top mundial con resultados, acciones de Excel y cuenta regresiva de actualización](assets/screenshots/v1.0.1-top-mundial.png)

### Bot

Inicia o detén la sincronización con StreamElements y revisa su actividad en la ventana. Si eliges el nombre de comando `osu`, tus espectadores pueden escribir `!osu` en Twitch para ver el puesto mundial y nacional, los PP, la precisión y las demás estadísticas que hayas activado.

![Pestaña Bot con la actualización de un comando de demostración](assets/screenshots/v1.0.1-bot.png)

### Configuración

Conecta tu cuenta de osu! y tu canal de StreamElements. Puedes cambiar el modo del bot, el nombre del comando, el intervalo de actualización y las estadísticas que aparecen en el chat. La integración del comando usa **StreamElements**.

![Pestaña Configuración con los campos de osu!, StreamElements y comando](assets/screenshots/v1.0.1-configuracion.png)

![Estadísticas que puedes mostrar en el chat de Twitch](assets/screenshots/v1.0.1-comando.png)

## Instalación en Windows

1. Instala [Node.js](https://nodejs.org/) **22.12 o superior**, con npm.
2. Descarga el ZIP y extrae la carpeta.
3. Abre `run.vbs` con doble clic. La primera vez instala las dependencias si hacen falta. También puedes ejecutar `osu-stats.bat`.
4. Entra en **Configuración**, introduce el nombre de usuario de osu! tal como aparece en tu perfil y completa los campos de la función que quieras usar.

Si actualizas desde la v1.0.0, conserva tu `config.json` local en la carpeta de la nueva versión para recuperar tus ajustes.

| Función | Campos requeridos |
|---|---|
| **Bot de Twitch** | **osu! API Key** de la sección **API heredada**, y **Account ID** y **JWT Token** de tu canal de StreamElements. |
| **Top mundial** | **OAuth Client ID** y **Client Secret** de una aplicación OAuth de osu!. Puedes dejar vacía su URL de redirección. |

[Ajustes de osu!](https://osu.ppy.sh/home/account/edit) · [Registro de una aplicación OAuth](https://osu.ppy.sh/docs/#registering-an-oauth-application) · [Account ID y JWT de StreamElements](https://docs.streamelements.com/getting-started/account-settings#finding-your-account-id-and-jwt-token)

Pulsa **Guardar configuración**. Para el bot, usa **Probar conexión** y después **Iniciar** en la pestaña **Bot**. Si guardas cambios mientras el bot está activo, la aplicación lo reinicia con los nuevos ajustes. El intervalo del bot admite de 10 a 3.600 segundos y usa 60 de forma predeterminada.

También puedes instalar y abrir desde una terminal en la carpeta del proyecto.

```bash
npm ci
npm start
```

## Actualizar Top mundial

La selección inicial es **osu!standard · Clásica · Top 50**. En osu!standard, **Clásica** calcula el rango con las reglas de osu!stable y los juicios de la puntuación. **Clásica + lazer** muestra el rango que entrega la API moderna. El puesto se consulta en la tabla seleccionada. [Reglas de rango de osu!](https://osu.ppy.sh/wiki/en/Help_centre/Upgrading_to_lazer#differences-in-grading-systems)

- Pulsa **Buscar / actualizar**. Cada ejecución consulta hasta 50 partidas completadas del modo seleccionado que osu! devuelve como recientes. Así puede comprobar mapas nuevos y actualizar el puesto en los mapas que volviste a jugar. La disponibilidad depende de cuándo osu! publique la partida. El total de **Jugadas** se actualiza con el catálogo de mapas.
- Cuando termina la búsqueda, la interfaz muestra **Próxima búsqueda en 5 s**. Al finalizar la cuenta regresiva, puedes pulsar **Buscar / actualizar** otra vez. La aplicación deja **2,5 s entre peticiones** y respeta una pausa mayor si osu! responde con HTTP 429.
- La primera búsqueda puede tardar horas en perfiles con miles de mapas. Pulsa **Detener** para guardar el progreso y continuar después. El catálogo y los puestos del Top 500 se revisan a partir de las 24 horas. Los puestos restantes se revisan a partir de los 30 días. Una partida reciente o un cambio en el recuento de jugadas puede adelantar la comprobación.

## Excel y progreso

Al terminar una búsqueda con resultados, la aplicación genera el Excel automáticamente. **Guardar Excel** exporta la selección actual. **Abrir Excel** abre el archivo y **Abrir carpeta de Excel** muestra la carpeta donde se guarda.

- El Excel usa guiones y distingue el usuario, modo, tabla y límite. Ejemplo `Top-Share-JugadorDemo-Standard-Clasica-Top-50.xlsx`. Si vuelves a exportar esa selección, se actualiza el mismo archivo.
- El progreso se guarda en un archivo local `Top-Share-Progreso-….json`. La aplicación también puede leer el archivo de progreso de la versión anterior.
- Las claves se guardan en el `config.json` local, excluido de Git. `config.example.json` contiene los campos de ejemplo.

## Licencia

MIT
