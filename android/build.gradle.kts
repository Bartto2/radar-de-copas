// La app para Google Play: abre la web a pantalla completa en el Chrome del móvil (Trusted Web Activity), sin código propio.
// Lo que cambia en la web sale solo en la app; únicamente se vuelve a subir si cambia algo de esta carpeta.
// La compila .github/workflows/android.yml. A mano: ./gradlew bundleRelease -Pdominio=tudominio.com -Pnumero=1

plugins { id("com.android.application") version "8.9.1" }

val dominio = providers.gradleProperty("dominio").get()
val numero = providers.gradleProperty("numero").get().toInt() // Google Play exige que suba en cada versión

android {
    namespace = "app.radardecopas"
    compileSdk = 36
    defaultConfig {
        applicationId = "app.radardecopas" // no se puede cambiar una vez publicada; va también en vite.config.ts
        minSdk = 26
        targetSdk = 36
        versionCode = numero
        versionName = "1.$numero"
        manifestPlaceholders["dominio"] = dominio
        resValue("string", "de_la_web", """[{\"relation\": [\"delegate_permission/common.handle_all_urls\"], \"target\": {\"namespace\": \"web\", \"site\": \"https://$dominio\"}}]""")
    }
    // La clave de firma nunca está en el repositorio: la pone el workflow desde los secretos de GitHub
    System.getenv("ANDROID_CLAVE_FICHERO")?.let { fichero ->
        signingConfigs.create("subida") {
            storeFile = file(fichero)
            storePassword = System.getenv("ANDROID_CLAVE_CONTRASENA")
            keyAlias = "subida"
            keyPassword = storePassword
        }
    }
    buildTypes.getByName("release") {
        isMinifyEnabled = true
        isShrinkResources = true
        signingConfig = signingConfigs.findByName("subida")
    }
}

dependencies { implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0") }
