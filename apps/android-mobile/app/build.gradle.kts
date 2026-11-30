// OpenDirectory for Android: a read-only Admin Center for your phone or
// tablet. It signs in to a Management Server and shows the directory,
// endpoints and audit log; changes are made in the Admin Center or the web
// console. Like the Endpoint Agent, it uses only platform APIs and the
// Kotlin standard library.

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Version from the workspace (Cargo.toml), so every app ships the same number.
val workspaceVersion: String = rootDir.resolve("../../Cargo.toml").readLines()
    .dropWhile { !it.startsWith("[workspace.package]") }
    .first { it.startsWith("version") }
    .substringAfter('"').substringBefore('"')
val versionParts = workspaceVersion.substringBefore('-').split('.').map { it.toInt() }

android {
    namespace = "io.github.lin8x.opendirectory"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.lin8x.OpenDirectory"
        minSdk = 26
        targetSdk = 35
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
