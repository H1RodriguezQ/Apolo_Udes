# La entrada en un Android, con y sin internet

Abre la app en un emulador de Android con las reglas reales y comprueba, en orden:

1. Sin PIN en la tablet, la app no abre. Al ponerlo, sí.
2. Con internet, entra cualquier invitado por cualquier entrada.
3. En modo avión, solo entran las familias de esa entrada, cada código una vez, y a las
   demás las manda a la otra. "Cerrar jornada" se niega a borrar nada.
4. Al volver el internet, lo leído sin conexión llega al servidor.
5. Si la otra entrada pierde el internet, a sus familias no las acepta nadie más.
6. Al cerrar la jornada, la tablet vuelve al inicio de sesión y se puede entrar otra vez.

`acompanante.cjs` pone el PIN y el modo avión, y hace de tablet de la Entrada 2.

Corre sola en GitHub (trabajo `android`). A mano, con un **emulador** abierto en Android
Studio (cambia el PIN y el modo avión: no la use en una tablet de la ceremonia), desde
`apolo_udes` y en Git Bash:

```bash
npm run test:android
```

`revisar-apk.sh` mira los permisos y la configuración de la APK compilada.
