// OpenDirectory Endpoint Agent for Android.
//
// Deliberately small: no AndroidX, Compose or Google Play services, only the
// platform APIs and the Kotlin standard library. The app has no background
// service; the system JobScheduler runs a check-in about every 15 minutes
// when there's a network and the battery isn't low.
// Version from the workspace (Cargo.toml), so every app ships the same number.
val workspaceVersion: String = rootDir.resolve("../../Cargo.toml").readLines()
    .dropWhile { !it.startsWith("[workspace.package]") }
    .first { it.startsWith("version") }
    .substringAfter('"').substringBefore('"')
val versionParts = workspaceVersion.substringBefore('-').split('.').map { it.toInt() }

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The backup engine, built from crates/od-android with the Android NDK.
// OD_ANDROID_ABIS limits it for quick local builds, e.g. "x86_64".
val engineDir = layout.buildDirectory.dir("engine").get().asFile
val buildEngine by tasks.registering(Exec::class) {
    val abis = (System.getenv("OD_ANDROID_ABIS") ?: "arm64-v8a armeabi-v7a x86_64").split(" ")
    commandLine(listOf("bash", "../../../scripts/build-android-engine.sh", engineDir.path) + abis)
}
tasks.named("preBuild") { dependsOn(buildEngine) }

android {
    namespace = "dev.opendirectory.agent"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.opendirectory.agent"
        minSdk = 26
        targetSdk = 35
        // The server sends each agent only the settings its version understands.
        versionCode = versionParts[0] * 10000 + versionParts[1] * 100 + versionParts[2]
        versionName = workspaceVersion
    }

    // Release builds are signed with the OpenDirectory key from the
    // environment (CI), or the debug key for local builds.
    val ks = System.getenv("ANDROID_KEYSTORE")
    signingConfigs {
        if (ks != null) create("release") {
            storeFile = file(ks)
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "opendirectory"
            keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
        }
    }

    sourceSets["main"].java.srcDir("../../android-shared/java")
    sourceSets["main"].jniLibs.srcDir(engineDir)
    // Compressed in the APK: phones download it from the Management Server.
    packaging { jniLibs { useLegacyPackaging = true } }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = if (ks != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { buildConfig = true }
    dependenciesInfo { includeInApk = false; includeInBundle = false }
    lint { abortOnError = true; warningsAsErrors = false }
}

kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
