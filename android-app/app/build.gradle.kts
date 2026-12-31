plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.kapt")
}

import java.io.File
import java.util.Properties

val reverbAppKey = providers.gradleProperty("REVERB_APP_KEY")
    .orElse(providers.environmentVariable("REVERB_APP_KEY"))
    .orElse("2ezdwp0sm918nve8judm").get()
val reverbHost = providers.gradleProperty("REVERB_HOST")
    .orElse(providers.environmentVariable("REVERB_HOST"))
    .orElse("vahanspot.in").get()
val reverbPort = providers.gradleProperty("REVERB_PORT")
    .orElse(providers.environmentVariable("REVERB_PORT"))
    .orElse("443").get()
val reverbScheme = providers.gradleProperty("REVERB_SCHEME")
    .orElse(providers.environmentVariable("REVERB_SCHEME"))
    .orElse("https").get()

android {
    namespace = "cloud.gearrent.vahanspot"
    compileSdk = 34

    val signingPropertiesFile = File(System.getenv("VAHANSPOT_SIGNING_PROPERTIES")
        ?: "${System.getProperty("user.home")}/.vahanspot-signing/signing.properties")
    val signingProperties = Properties().apply {
        if (signingPropertiesFile.exists()) {
            signingPropertiesFile.inputStream().use(::load)
        }
    }

    signingConfigs {
        create("vahanspotRelease") {
            val storeFilePath = signingProperties.getProperty("storeFile")
            val storePasswordValue = signingProperties.getProperty("storePassword")
            val keyAliasValue = signingProperties.getProperty("keyAlias")
            val keyPasswordValue = signingProperties.getProperty("keyPassword")
            if (storeFilePath != null && storePasswordValue != null && keyAliasValue != null && keyPasswordValue != null) {
                storeFile = file(storeFilePath)
                storePassword = storePasswordValue
                keyAlias = keyAliasValue
                keyPassword = keyPasswordValue
            }
        }
    }

    defaultConfig {
        applicationId = "cloud.gearrent.vahanspot"
        minSdk = 26
        targetSdk = 34
        versionCode = 5
        versionName = "1.4.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        buildConfigField("String", "BASE_WEB_URL", "\"https://vahanspot.in\"")
        buildConfigField("String", "API_BASE_URL", "\"https://vahanspot.in/api/v1\"")
        buildConfigField("String", "REVERB_APP_KEY", "\"$reverbAppKey\"")
        buildConfigField("String", "REVERB_HOST", "\"$reverbHost\"")
        buildConfigField("String", "REVERB_PORT", "\"$reverbPort\"")
        buildConfigField("String", "REVERB_SCHEME", "\"$reverbScheme\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            buildConfigField("boolean", "REMOTE_DIAGNOSTICS_ENABLED", "false")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.getByName("vahanspotRelease")
        }
        debug {
            applicationIdSuffix = ".debug"
            isDebuggable = true
            buildConfigField("boolean", "REMOTE_DIAGNOSTICS_ENABLED", "true")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        viewBinding = true
        buildConfig = true
    }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.activity:activity-ktx:1.9.1")
    
    // Lifecycle & Coroutines
    implementation("androidx.lifecycle:lifecycle-service:2.8.4")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.4")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.8.1")

    // Google Play Services Fused Location
    implementation("com.google.android.gms:play-services-location:21.3.0")

    // Background WorkManager for recovery and sync
    implementation("androidx.work:work-runtime-ktx:2.9.1")

    // Keystore-backed Encrypted SharedPreferences
    implementation("androidx.security:security-crypto:1.1.0-alpha06")

    // Durable, bounded offline location queue
    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.room:room-ktx:2.6.1")
    kapt("androidx.room:room-compiler:2.6.1")

    // OkHttp & WebSocket
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.squareup.okhttp3:logging-interceptor:4.12.0")

    // JSON
    implementation("com.google.code.gson:gson:2.11.0")

    // Testing
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.6.1")
}
