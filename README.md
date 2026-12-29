# 🍸 Radar de Copas

Las discotecas, pubs, coctelerías, salas de conciertos y karaokes de España en un mapa de neón, pensado para el móvil. Cada local lleva su cóctel con el precio de la **entrada** y el de la **copa**; cuanto más lleno y más rojo, más duele.

- **Mapa por barrios**: 22.000 locales; todo Madrid, con sus barrios por el nombre de la noche (Malasaña, Chueca, Huertas…).
- **Filtros** por precio de la entrada y de la copa, tipo, zona (varias a la vez), música y lo que ofrece el local.
- **Abiertos por aquí**: un botón saca los que están abiertos ahora en el trozo de mapa que estás mirando.
- **Sin cobertura** también abre: guarda en el móvil la app, Madrid y las provincias que visites.
- **Ficha** con precios, horario, música, enlace para **comprar entradas** y botón a su ficha de **Google Maps**.
- **Rutas**: las montas, se ordenan para andar menos, dicen lo que cuestan y se comparten con un enlace.
- **Pecados** (favoritos) y **chivatazos**: cualquiera cuenta lo que le han cobrado.
- **Cuentas** con Google, Apple o correo, y rol de usuario o de admin.

## Arrancar

```sh
npm install
npm run dev       # http://localhost:5173
npm run build     # deja la web en dist/, lista para cualquier hosting estático
```

Funciona sin configurar nada: los favoritos y las rutas se guardan en cada móvil. Para que haya usuarios, falta lo siguiente.

## Publicar

En GitHub, *Settings → Pages → Source: GitHub Actions*. A partir de ahí se publica sola con cada cambio en la rama principal y con cada actualización de datos (`.github/workflows/publicar.yml`). Si hay cuentas, las variables de `.env.example` se ponen en *Settings → Secrets and variables → Actions → Variables*. En Netlify, Vercel o Cloudflare Pages basta con conectar el repositorio: comando `npm run build`, carpeta `dist`.

## Activar las cuentas

1. Crea un proyecto en [Supabase](https://supabase.com) y ejecuta `supabase/migrations/0001_inicial.sql` en su editor SQL.
2. En *Authentication → URL Configuration*, pon la dirección de la app como *Site URL* y en *Redirect URLs*.
3. En *Authentication → Providers*, activa las formas de entrar:
   - **Google**: credenciales OAuth de Google Cloud, con `https://<proyecto>.supabase.co/auth/v1/callback` como URI de redirección.
   - **Apple**: hace falta una cuenta de desarrollador de Apple (de pago).
   - **Correo**: manda un enlace para entrar. Para abrirlo al público, configura un SMTP propio.
4. Copia `.env.example` a `.env` y rellena la dirección, la clave **pública** y `VITE_ACCESOS`. Vuelve a hacer el build.
5. Para hacer admin a alguien que ya haya entrado, en el editor SQL:

   ```sql
   update public.perfiles set rol = 'admin' where id = (select id from auth.users where email = 'tu@correo.com');
   ```

Un usuario solo ve y cambia lo suyo; un admin puede además ver y retirar los chivatazos. Lo impone la base de datos (RLS), no la app. Lo que cuenta la gente sale resumido y sin nombres: la mediana de cada precio y cuántos lo dicen, del último año.

## Los datos

| Qué | De dónde sale | Licencia |
|---|---|---|
| Locales | [Overture Maps](https://overturemaps.org) | CDLA Permissive 2.0 |
| Horarios y locales que faltaban | [OpenStreetMap](https://www.openstreetmap.org/copyright), con el año de la última edición de cada horario | ODbL |
| Qué es cada local de Madrid ciudad y si consta cerrado | [Censo de locales](https://datos.madrid.es/dataset/200085-0-censo-locales) del Ayuntamiento | CC BY 4.0 |
| Barrios | Overture Maps, a partir de OpenStreetMap | ODbL |
| Calles del mapa | [OpenFreeMap](https://openfreemap.org) | ODbL |
| Precios, horarios y taquillas | `datos/fichas.json`, a mano, con la web de la que sale cada uno | |

Si no se sabe el horario de un local de Madrid, la ficha dice a qué hora tiene que cerrar como tarde, según lo que es en el censo y la [Orden de 21 de abril de 2022](https://www.bocm.es/boletin/CM_Orden_BOCM/2022/04/29/BOCM-20220429-10.PDF).

Como mezcla datos de OpenStreetMap, lo que hay en `public/datos/` va con licencia ODbL. Los precios son **orientativos** y cambian con la noche y la fiesta. Si no se sabe un precio, el vaso sale vacío: no se inventa ninguno. No se copia nada de Google Maps, porque sus condiciones no lo permiten; se enlaza.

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
python3 scripts/generar_locales.py sitios.parquet barrios.parquet osm.json censo.json
```

## Pruebas

```sh
npm test            # lógica y datos publicados
npm run test:datos  # altas, cierres e identificadores al actualizar (Python)
npm run test:bd     # tablas y permisos, en un Postgres de usar y tirar (necesita PostgreSQL instalado)
npm run test:web    # la app entera en un móvil simulado, con un Supabase de mentira
```

La última necesita Playwright: `npm i --no-save playwright && npx playwright install chromium`.
