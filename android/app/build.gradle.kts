import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Passwords live in keystore.properties, which git ignores. See keystore.properties.example.
val keystoreFile = rootProject.file("keystore.properties")

android {
    namespace = "com.bleuboard.whiteboard4d"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.bleuboard.whiteboard4d"
        minSdk = 26
        targetSdk = 36
        versionCode = 10003
        versionName = "1.0.1"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    signingConfigs {
        if (keystoreFile.exists()) {
            val keys = Properties().apply { keystoreFile.inputStream().use { load(it) } }
            create("release") {
                storeFile = file(keys.getProperty("storeFile"))
                storePassword = keys.getProperty("storePassword")
                keyAlias = keys.getProperty("keyAlias")
                keyPassword = keys.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ".debug"
            isDebuggable = true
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
        viewBinding = false
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.activity:activity-ktx:1.9.0")
}

// The web app has one source, ../v2. It is bundled into the APK on every build.
abstract class BundleWebApp @Inject constructor(private val exec: ExecOperations) : DefaultTask() {
    @get:InputFiles
    abstract val sources: ConfigurableFileCollection

    @get:Internal
    abstract val script: RegularFileProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    @TaskAction
    fun run() {
        exec.exec {
            commandLine("node", script.get().asFile.path, output.get().asFile.path)
        }
    }
}

val bundleWebApp = tasks.register<BundleWebApp>("bundleWebApp") {
    val web = rootProject.file("web")
    sources.from(
        rootProject.fileTree("../v2"),
        web.resolve("build-web.mjs"), web.resolve("android-bridge.js"), web.resolve("package-lock.json")
    )
    script.set(web.resolve("build-web.mjs"))
}

androidComponents.onVariants { variant ->
    variant.sources.assets?.addGeneratedSourceDirectory(bundleWebApp, BundleWebApp::output)
}

tasks.matching { it.name == "preReleaseBuild" }.configureEach {
    val keysPresent = keystoreFile.exists()
    doFirst {
        if (!keysPresent) throw GradleException(
            "Release builds must be signed. Copy android/keystore.properties.example to " +
                "android/keystore.properties and fill in the key details."
        )
    }
}
