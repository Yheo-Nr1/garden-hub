// These libraries are pulled in by the Android Gradle plugin and the Kotlin plugin
// (build tooling only, none ships in the APK). Upstream has no plugin release that
// clears the advisories yet, so each one is raised to its patched version here.
// A constraint only lifts a version: if a plugin asks for a higher one, that wins.
// Drop an entry once the plugin it comes from already resolves a patched version.
//
// There are two classpaths to cover, and they resolve independently:
//   * the buildscript classpath, where the AGP and Kotlin plugins bring netty,
//     guava, jose4j, jdom2, protobuf and commons-compress (constrained below);
//   * the :app configurations, where AGP's Unified Test Platform resolves
//     io.grpc:grpc-netty 1.57.2 -> netty 4.1.93.Final. The buildscript
//     constraints never reach those, so they are constrained per configuration
//     in the `allprojects` block further down.
//
// BouncyCastle (bcprov-jdk18on, bcpkix-jdk18on, bcutil-jdk18on) is raised to 1.85
// for all three artifacts at once: bcprov 1.85 next to bcpkix 1.84 fails debug
// signing on the id_MLKEM768_RSA2048_SHA3_256 composite algorithm, so the versions
// must move together. These libraries only sign debug and release builds on the
// build machine and never ship in the APK.
buildscript {
    dependencies {
        constraints {
            val netty = "4.1.137.Final"
            listOf(
                "netty-buffer",
                "netty-codec",
                "netty-codec-http",
                "netty-codec-http2",
                "netty-codec-socks",
                "netty-common",
                "netty-handler",
                "netty-handler-proxy",
                "netty-resolver",
                "netty-transport",
                "netty-transport-native-unix-common",
            ).forEach { classpath("io.netty:$it:$netty") }
            classpath("com.google.guava:guava:33.7.2-jre")
            classpath("org.bitbucket.b_c:jose4j:0.9.6")
            classpath("org.jdom:jdom2:2.0.6.1")
            classpath("com.google.protobuf:protobuf-java:3.25.5")
            classpath("com.google.protobuf:protobuf-kotlin:3.25.5")
            classpath("org.apache.commons:commons-compress:1.26.0")
            classpath("org.apache.commons:commons-lang3:3.18.0")
            // Raised together: a mismatch between the three breaks debug signing.
            val bouncycastle = "1.85"
            listOf(
                "bcprov-jdk18on",
                "bcpkix-jdk18on",
                "bcutil-jdk18on",
            ).forEach { classpath("org.bouncycastle:$it:$bouncycastle") }
        }
    }
}

// AGP's Unified Test Platform (com.android.tools.utp, pulled in by the Android
// plugin for its test and tooling configurations) brings io.grpc:grpc-netty
// 1.57.2, which asks for netty 4.1.93.Final. The buildscript constraints above
// do not reach these configurations, so the same floor is applied to every
// configuration of every project. A constraint lifts a requested version and
// loses to a higher one; configurations that reject a constraint (for example
// `archives`) get the same floor through resolutionStrategy.force.
allprojects {
    configurations.configureEach {
        val cfg = this
        val netty = "4.1.137.Final"
        val floors = mutableListOf<String>()
        listOf(
            "netty-buffer",
            "netty-codec",
            "netty-codec-http",
            "netty-codec-http2",
            "netty-codec-socks",
            "netty-common",
            "netty-handler",
            "netty-handler-proxy",
            "netty-resolver",
            "netty-transport",
            "netty-transport-native-unix-common",
        ).forEach { floors += "io.netty:$it:$netty" }
        // The same Unified Test Platform configurations also resolve guava,
        // protobuf and commons-lang3 below their patched versions, and the
        // buildscript constraints do not reach them either.
        floors += "com.google.guava:guava:33.7.2-jre"
        floors += "com.google.protobuf:protobuf-java:3.25.5"
        floors += "com.google.protobuf:protobuf-kotlin:3.25.5"
        floors += "org.apache.commons:commons-lang3:3.18.0"
        floors.forEach { coordinate ->
            try {
                project.dependencies.constraints.add(name, coordinate)
            } catch (e: Throwable) {
                cfg.resolutionStrategy.force(coordinate)
            }
        }
    }
}

plugins {
    id("com.android.application") version "8.9.1" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
