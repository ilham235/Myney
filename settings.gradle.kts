pluginManagement {
  repositories {
    google {
      content {
        includeGroupByRegex("com\\.android.*")
        includeGroupByRegex("com\\.google.*")
        includeGroupByRegex("androidx.*")
      }
    }
    mavenCentral()
    gradlePluginPortal()
  }
}

plugins { id("org.gradle.toolchains.foojay-resolver-convention") version "1.0.0" }

dependencyResolutionManagement {
  repositoriesMode.set(RepositoriesMode.PREFER_SETTINGS)
  repositories {
    google()
    mavenCentral()
  }
}

rootProject.name = "Myney"

include(":app")
include(":capacitor-android")
project(":capacitor-android").projectDir = file("node_modules/@capacitor/android/capacitor")

include(":capacitor-app")
project(":capacitor-app").projectDir = file("node_modules/@capacitor/app/android")

include(":capacitor-camera")
project(":capacitor-camera").projectDir = file("node_modules/@capacitor/camera/android")

include(":capacitor-filesystem")
project(":capacitor-filesystem").projectDir = file("node_modules/@capacitor/filesystem/android")

include(":capacitor-keyboard")
project(":capacitor-keyboard").projectDir = file("node_modules/@capacitor/keyboard/android")

include(":capacitor-share")
project(":capacitor-share").projectDir = file("node_modules/@capacitor/share/android")

include(":capacitor-splash-screen")
project(":capacitor-splash-screen").projectDir = file("node_modules/@capacitor/splash-screen/android")

include(":capacitor-status-bar")
project(":capacitor-status-bar").projectDir = file("node_modules/@capacitor/status-bar/android")

include(":capacitor-community-sqlite")
project(":capacitor-community-sqlite").projectDir = file("node_modules/@capacitor-community/sqlite/android")

include(":capacitor-local-notifications")
project(":capacitor-local-notifications").projectDir = file("node_modules/@capacitor/local-notifications/android")

