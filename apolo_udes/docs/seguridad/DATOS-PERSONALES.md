# Datos personales (Ley 1581 de 2012 y Decreto 1377 de 2013)

Apolo trata datos de graduandos, invitados y directivos **a nombre de la UDES**,
que es la responsable. Esta guía dice qué hace Apolo, qué hay que hacer a mano y
qué falta que confirme la universidad.

## Qué cumple Apolo

| Exigencia | Cómo |
|---|---|
| Autorización previa e informada (art. 9) | Casilla obligatoria en `invitados.html` con enlace al aviso de privacidad |
| Guardar prueba (art. 17-b) | Cada invitado guarda `autorizacionFecha` (hora del servidor) y `autorizacionVersion`; las reglas rechazan el registro sin ellas |
| Aviso de privacidad y canal (Decreto 1377, art. 14 y 15) | `web/privacidad.html`, enlazado en todas las páginas y correos; canal habeasdata@udes.edu.co |
| Solo lo necesario, y solo quien lo necesita | El operador no ve cédula, correo ni teléfono de los graduandos |
| No guardar más de lo necesario | `admin-scripts/fin-ceremonia.js`, máximo 30 días después |

Los datos del graduando no los pide Apolo: los entrega la universidad en el Excel.
Su autorización es la que dio al matricularse; eso lo confirma la UDES.

Si cambia el texto del aviso, cambia la fecha en `web/privacidad.html` y en
`VERSION_AVISO` de `web/js/invitados-validaciones.js` (una prueba revisa que coincidan).

## Si alguien pide sus datos, corregirlos o borrarlos

Plazo: 10 días hábiles para una consulta y 15 para un reclamo.

1. Comprobar que quien escribe es el dueño de los datos (que responda desde el
   correo registrado o muestre el documento).
2. `cd C:\Apolo-Udes\admin-scripts` y `node datos-persona.js --documento 1098765432`:
   muestra todo lo que hay, con la prueba de la autorización.
3. Corregir: desde la app. Borrar: el mismo comando con `--aplicar`. Avisarle que sin
   datos no podrá entrar.
4. Responder por el canal de la UDES y anotar fecha y qué se hizo.

## Al terminar la ceremonia (máximo 30 días)

1. En la app: **Histórico → Guardar ceremonia actual** y descargar el PDF.
2. `node fin-ceremonia.js` (solo muestra) y luego `node fin-ceremonia.js --aplicar --borrar-respaldos`.
3. A mano: borrar el Excel de graduandos, el respaldo de ese día, los correos enviados
   de Gmail y la app o sus datos en las tablets.

## Lo que tiene que confirmar la UDES antes de publicar

- [ ] Que el texto de `web/privacidad.html` es correcto y habeasdata@udes.edu.co puede
      recibir estas solicitudes.
- [ ] Que autoriza por escrito el uso de los datos en Apolo (carta de abajo).
- [ ] Que acepta que los correos salgan de una cuenta personal de Gmail. Lo recomendado
      es una cuenta institucional.
- [ ] Si estas bases deben quedar en el Registro Nacional de Bases de Datos de la SIC.

### Borrador de carta

> Bucaramanga, [fecha]
>
> Señores **[Dirección de Graduados / Oficina de Gestión Documental]**, Universidad de Santander
>
> Asunto: autorización para tratar datos personales en el sistema Apolo UDES
>
> Apolo UDES es el proyecto de grado de Ingeniería de Software con el que se gestionan
> los invitados y el ingreso a las ceremonias de grado. Para usarlo solicito que la
> universidad, como responsable de los datos:
>
> 1. autorice por escrito el tratamiento de los datos de graduandos (nombre, documento,
>    código, programa, facultad, correo y teléfono), invitados (nombre, documento, correo
>    o celular) y directivos (nombre, cargo, correo y teléfono), solo para enviar las
>    invitaciones y controlar el ingreso a la ceremonia del [fecha];
> 2. revise y apruebe el aviso de privacidad https://apolo-udes.web.app/privacidad.html;
> 3. indique quién atenderá las solicitudes que lleguen a habeasdata@udes.edu.co;
> 4. apruebe que los datos se guarden en Google Cloud (Firebase) y se borren a más tardar
>    30 días después de la ceremonia.
>
> Me comprometo a guardar la confidencialidad de los datos y a no usarlos para otro fin.
>
> [Nombre, documento, código y firma del estudiante] · [Nombre y firma del director]
