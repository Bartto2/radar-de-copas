# 🍸 Radar de Copas

Las discotecas, pubs, coctelerías, salas de conciertos y karaokes de España en un mapa de neón, pensado para el móvil. Cada local lleva su cóctel con el precio de la **entrada** y el de la **copa**; cuanto más lleno y más rojo, más duele.

- **Mapa por barrios**: 22.000 locales; todo Madrid, con sus barrios por el nombre de la noche (Malasaña, Chueca, Huertas…).
- **Filtros** por precio de la entrada y de la copa, tipo, zona (varias a la vez), música y lo que ofrece el local. Donde no consta la entrada pone «En puerta o gratis» y sale también al pedir gratis; donde no consta la copa se estima con los sitios parecidos más cercanos («unos 8 €») y se filtra por ella. Con «Precio seguro» solo salen los que se saben. «Más baratos» ordena igual: lo que no consta, gratis o estimado.
- **Abiertos por aquí**: un botón saca los que están abiertos ahora en el trozo de mapa que estás mirando.
- **Sin cobertura** también abre: guarda en el móvil la app, Madrid y las provincias que visites.
- **Ficha** con precios, horario, música, enlace para **comprar entradas** y botón a su ficha de **Google Maps**.
- **Rutas**: las montas, se ordenan para andar menos, dicen lo que cuestan y se comparten con un enlace.
- **Pecados** (favoritos) y **chivatazos**: cualquiera cuenta lo que le han cobrado. Sale la media del último año sin los disparates: una copa de 30 € o más no cuenta hasta que lo dicen tres personas (`TECHO`, en `api/dominio/tipos.ts`), y con tres o más opiniones se quita lo que se vaya de lo normal más de una vez y media.
- **Lo que suele sonar**: también lo pone la gente. Sale lo que repite la mitad de los que opinan o, si no hay acuerdo, lo más repetido (cuatro estilos como mucho). El techno, el house y el hardcore van en «electrónica» (`MUSICAS`, en `api/dominio/tipos.ts`).
- **Contra las mentiras** (`api/dominio/resumen.ts`):
  - Nadie cambia solo lo que ya se sabe: hasta que coinciden tres, la gente únicamente rellena huecos.
  - Un precio que dicen uno o dos no sale si pasa del doble (la copa, de vez y media) de lo que cobran los sitios parecidos o no llega a la mitad. Lo estimado sale solo de las guías: la gente no lo mueve. Si dos no se parecen, vale el barato; si hay empate, ninguno.
  - Lo que ofrece un sitio lo tienen que decir dos personas; LGTBI+ y accesible, tres y al menos una de cada cuatro.
  - A quien los demás pillan mintiendo en tres sitios, y en un tercio de los suyos, se le deja de creer en toda la provincia.
  - Cualquiera con cuenta puede avisar de que algo es mentira. Con tres avisos se esconde, aunque lo retoque, hasta que un admin lo mire, en *Yo → Moderar chivatazos*, donde también puede retirarlo o vetar a su autor (para deshacerlo: `UPDATE usuarios SET vetado = 0 WHERE alias = '…'`).
- **Cuentas** con Google, Apple o correo, y rol de usuario o de admin.
- **App de Android** para Google Play.

## Arrancar

```sh
npm ci --ignore-scripts
npm run dev       # la app sin cuentas, en http://localhost:5173
npm run api       # la app con su API y su base de datos, todo en local, en http://localhost:8787
```

Sin cuentas también funciona: los favoritos y las rutas se guardan en cada móvil.

## Cómo está hecho

```
navegador ──► Cloudflare ──► dist/ (la app y los datos de los locales, ficheros)
                        └──► /api  (api/, un Worker) ──► D1 (SQLite, en la UE)
```

La app nunca habla con la base de datos: todo pasa por la API, que es hexagonal.

| Carpeta | Qué hay |
|---|---|
| `api/dominio/` | Las reglas: qué es válido, quién puede qué, cómo se resume un precio. No sabe nada de fuera |
| `api/casos/` | Lo que se puede hacer: entrar, guardar, contar un precio, moderar |
| `api/puertos.ts` | Lo que los casos necesitan de fuera: almacén, correo, identidad, freno |
| `api/adaptadores/` | Quién lo da: HTTP, D1, Google y Apple, Resend |
| `api/worker.ts` | Donde se junta todo. Cambiar de base de datos o de proveedor es cambiar un adaptador |

## Publicar

Va en [Cloudflare](https://dash.cloudflare.com/sign-up). No vale un alojamiento solo de ficheros, como GitHub Pages: hace falta la API, y la app de Android tiene que poder leer `/.well-known/` en la raíz del dominio.

1. En Cloudflare, *My Profile → API Tokens → Create Token*, plantilla **Edit Cloudflare Workers**, y añádele el permiso *Account → D1 → Edit*. Limítalo a tu cuenta.
2. En GitHub, *Settings → Secrets and variables → Actions → Secrets*: `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`.
3. Al lado, en *Variables*:

   | Variable | Para qué |
   |---|---|
   | `DOMINIO` | La dirección de la app, sin `https://`. Un dominio tuyo que esté en Cloudflare, o el `….workers.dev` que sale al publicar por primera vez |
   | `CONTACTO`, `RESPONSABLE` | El correo y el nombre que salen en la página de privacidad. Obligatorio por ley antes de abrirla al público |
   | `HUELLAS_ANDROID` | Solo para la app de Android (más abajo) |

4. *Actions → Publicar la app → Run workflow*. Crea la base de datos en la UE, las tablas y el secreto del que salen las huellas.

Desde entonces se publica sola con cada cambio en la rama principal que pase las pruebas, y con cada actualización de datos.

**Con dominio propio**, en Cloudflare, activa *SSL/TLS → Edge Certificates → Always Use HTTPS* y crea en *Security → WAF → Rate limiting rules* una regla para las direcciones que empiecen por `/api/`. Corta los abusos antes de que gasten cuota.

**Lo que cuesta**: nada para empezar. Con el plan gratis, si alguien se empeña en agotar la cuota del día se caen las cuentas hasta el día siguiente, pero el mapa sigue. El plan de pago (desde 5 $ al mes) lo evita.

## Activar las cuentas

Cada forma de entrar aparece sola en la app cuando están sus secretos. Se guardan en Cloudflare con `npx wrangler secret put NOMBRE`, o en *Workers → radar-de-copas → Settings → Variables and Secrets*; nunca en el repositorio.

| Forma | Secretos | De dónde salen |
|---|---|---|
| Google | `GOOGLE_CLIENTE`, `GOOGLE_SECRETO` | Google Cloud → *APIs & Services → Credentials → OAuth client ID*, de tipo web. URI de redirección: `https://DOMINIO/api/entrar/google/vuelta` |
| Apple | `APPLE_CLIENTE` (Services ID), `APPLE_EQUIPO` (Team ID), `APPLE_ID_CLAVE` (Key ID), `APPLE_CLAVE` (el contenido del `.p8`) | Cuenta de desarrollador de Apple, de pago. URI de vuelta: `https://DOMINIO/api/entrar/apple/vuelta` |
| Correo | `RESEND_CLAVE`, `CORREO_DE` (`Radar de Copas <hola@DOMINIO>`) | [Resend](https://resend.com), con el dominio verificado. Manda un código de seis cifras |

`SECRETO` lo crea la publicación. **No lo cambies**: de él salen las huellas de los correos, y quien entra con el suyo perdería la cuenta.

**Hacer admin a alguien**: que entre en la app y abra `https://DOMINIO/api/sesion`; ahí sale su `id`. El alias no sirve, porque puede repetirse. Para echarlo, y borrar todo lo suyo, la segunda orden.

```sh
npx wrangler d1 execute BD --remote --command "UPDATE usuarios SET rol = 'admin' WHERE id = '…'"
npx wrangler d1 execute BD --remote --command "DELETE FROM usuarios WHERE id = '…'"
```

## Seguridad

- **Inyección**: ninguna consulta se monta con texto de fuera; todo va como parámetro y, antes, por una lista cerrada de lo que vale. La página no ejecuta nada que no sea suyo (CSP estricta, sin `unsafe-inline`).
- **Token**: 256 bits al azar en una cookie `__Host-`, `HttpOnly` y `SameSite=Strict`, que ni el código de la página puede leer. En la base solo está su huella, y se puede cerrar la sesión en todos los móviles.
- **Permisos**: cada dirección dice en una tabla quién puede usarla (`RUTAS`, en `api/adaptadores/http.ts`); lo que no está no existe. Ninguna lleva dentro el usuario, así que cambiando la URL no se llega a lo de otro. Un admin retira chivatazos, pero no ve favoritos ni rutas.
- **Fuerza bruta**: los códigos valen diez minutos, cinco intentos y solo en el navegador que los pidió. Hay topes por red, por usuario y por buzón.
- **Datos**: no se guarda ningún nombre, correo ni IP, ni en la base ni en los registros.
- **Cadena de suministro**: ningún paquete ejecuta nada al instalarse, las acciones de GitHub van fijadas por su huella y las pruebas corren sin secretos.

`npm run test:ataques` levanta la API de verdad y la ataca de unas cuarenta maneras. Corre en GitHub con cada cambio: si algo se cuela, no se publica.

## Google Play

`android/` es la app para la tienda: abre la web a pantalla completa con el Chrome del móvil (*Trusted Web Activity*). Lo que cambia en la web le llega solo; únicamente se vuelve a subir si cambia algo de esa carpeta. **Antes hay que tener `DOMINIO` definitivo**, porque va dentro de la app.

1. Crea la clave de firma y guárdala bien, fuera del repositorio:

   ```sh
   keytool -genkeypair -keystore subida.jks -alias subida -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 subida.jks
   ```

2. En los secretos de GitHub, `ANDROID_CLAVE` (lo que saca `base64`) y `ANDROID_CLAVE_CONTRASENA`.
3. *Actions → App de Android → Run workflow*. Al acabar deja un `.aab`, que es lo que se sube a [Play Console](https://play.google.com/console), y un `.apk` para probarla.
4. En Play Console, *Protegido con Play → Firma de aplicaciones* (el menú cambia a menudo) da la huella SHA-256 de la clave de firma de la app; no vale la de `subida.jks`. Ponla en la variable `HUELLAS_ANDROID` (varias, separadas por comas) y vuelve a publicar la web. Sin ella, la app sale con la barra del navegador.

Lo que pide la ficha:

- **Cuenta de desarrollador**: pago único. Si es personal y nueva, antes de abrirla hace falta una prueba cerrada con [12 personas durante 14 días](https://support.google.com/googleplay/android-developer/answer/14151465).
- **Imágenes**: `android/ficha/`, y el icono, `public/icono-512.png`.
- **Privacidad**: `https://DOMINIO/privacidad`. **Borrado de la cuenta**: `https://DOMINIO/privacidad#borrar`; también se borra desde la app.
- **Seguridad de los datos**: se recoge el correo, si se entra con él, y un identificador de usuario, para gestionar la cuenta; y los favoritos, rutas y precios que cuenta cada uno, para que funcione la app. Va cifrado, se puede borrar y no se comparte ni se vende. La ubicación no sale del móvil.
- **Contenido**: para mayores de 18; habla de alcohol, pero ni lo vende ni anima a beber más. Lo que publica la gente son solo números y opciones cerradas, con botón para avisar de lo falso, moderación y veto.

## Los datos

| Qué | De dónde sale | Licencia |
|---|---|---|
| Locales | [Overture Maps](https://overturemaps.org) | CDLA Permissive 2.0 |
| Horarios y locales que faltaban | [OpenStreetMap](https://www.openstreetmap.org/copyright), con el año de la última edición de cada horario | ODbL |
| Qué es cada local de Madrid ciudad y si consta cerrado | [Censo de locales](https://datos.madrid.es/dataset/200085-0-censo-locales) del Ayuntamiento | CC BY 4.0 |
| Horarios y locales que faltaban en Barcelona ciudad | [Espacios de música y copas](https://opendata-ajuntament.barcelona.cat/data/dataset/culturailleure-espaismusicacopes) del Ayuntamiento, con el año de la última revisión | CC BY 4.0 |
| Horarios que faltaban | La web de cada local, si lo publica para los buscadores (JSON-LD): `datos/horarios.json`. Se mira cada una cada tres o cuatro semanas y se respeta su `robots.txt` | |
| Barrios | Overture Maps, a partir de OpenStreetMap | ODbL |
| Calles del mapa | [OpenFreeMap](https://openfreemap.org) | ODbL |
| Precios, horarios y taquillas | `datos/fichas.json`, a mano, con la web de la que sale cada uno | |

Si no se sabe el horario de un local de Madrid, la ficha dice a qué hora tiene que cerrar como tarde, según lo que es en el censo y la [Orden de 21 de abril de 2022](https://www.bocm.es/boletin/CM_Orden_BOCM/2022/04/29/BOCM-20220429-10.PDF). En el resto de España, dice lo que manda la norma de su comunidad (`NORMAS`, en `src/lib/horario.ts`); faltan Baleares, Cantabria, Castilla-La Mancha, Extremadura, La Rioja, Navarra, Ceuta y Melilla.

Como mezcla datos de OpenStreetMap, lo que hay en `public/datos/` va con licencia ODbL. Los precios son **orientativos** y cambian con la noche y la fiesta. Si no se sabe la entrada, la ficha dice «En puerta o gratis» y lo que suelen cobrar los sitios del mismo tipo de los que sí se sabe; la copa que no se sabe sale como «unos 8 €», y dice que es una estimación. No se copia nada de Google Maps, porque sus condiciones no lo permiten; se enlaza.

`public/datos/` va partido por provincias para que el móvil solo baje lo que mira: `28.json` (lo del mapa y la lista), `28-d.json` (lo que solo sale en la ficha) y `28-b.json` (polígonos de los barrios) son Madrid, con el código del INE; `espana.json` es el índice y `cambios.json`, lo nuevo y lo que ya no está. El identificador de cada local empieza por su provincia.

**Añadir o corregir un local con precio**: se edita `datos/fichas.json`. `busca` es una expresión regular sobre el nombre en minúsculas y sin tildes, y `cp`, el principio del código postal. Los locales que faltan en el mapa se añaden en `datos/extras.json`, y las rutas de la casa, en `datos/rutas.json`.

**Se actualizan solos** los lunes y los jueves (`.github/workflows/actualizar.yml`): vuelve a bajar las fuentes, añade los garitos nuevos, quita los que ya no salen en ninguna fuente, avisa en los que alguna da por cerrados, refresca horarios y direcciones, pasa las pruebas y publica. Si una fuente viene mal o faltan de golpe más de un 10 % de los locales, no toca nada y GitHub avisa por correo. Los precios no los da ninguna fuente abierta: cambian con los chivatazos o a mano en `datos/fichas.json`. Un local mantiene su identificador entre actualizaciones, así que nadie pierde favoritos ni rutas; si desaparece, la app se lo dice a quien lo tenía guardado. Para no esperar: *Actions → Actualizar los garitos → Run workflow*.

**Regenerar `public/datos/` a mano** (hace falta Python 3):

```sh
pip install -r scripts/requirements.txt
python3 scripts/descargar_overture.py sitios.parquet
python3 scripts/descargar_barrios.py barrios.parquet
python3 scripts/descargar_osm.py osm.json                               # si no contesta, con --copia
python3 scripts/descargar_censo.py censo.json
python3 scripts/descargar_barcelona.py barcelona.json
python3 scripts/descargar_horarios.py datos/horarios.json               # opcional: tarda unos minutos
python3 scripts/generar_locales.py sitios.parquet barrios.parquet osm.json censo.json barcelona.json
```

## Pruebas

```sh
npm test              # lógica, reglas de la API y datos publicados
npm run test:datos    # altas, cierres e identificadores al actualizar (Python)
npm run test:web      # la app entera en un móvil simulado, contra la API de verdad
npm run build && npm run test:ataques
```

Las dos últimas necesitan Playwright: `npm i --no-save playwright && npx playwright install chromium`.
