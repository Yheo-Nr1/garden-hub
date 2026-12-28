// These libraries are pulled in by the Android Gradle plugin and the Kotlin plugin
// (build tooling only, none ships in the APK). Upstream has no plugin release that
// clears the advisories yet, so each one is raised to its patched version here.
// A constraint only lifts a version: if a plugin asks for a higher one, that wins.
// Drop an entry once the plugin it comes from already resolves a patched version.
buildscript {
    dependencies {
        constraints {
            val netty = "4.1.137.Final"
            listOf(
                "netty-handler",
                "netty-handler-proxy",
                "netty-codec",
                "netty-codec-http",
                "netty-codec-http2",
                "netty-common",
            ).forEach { classpath("io.netty:$it:$netty") }
            classpath("org.bouncycastle:bcprov-jdk18on:1.85")
            classpath("org.bouncycastle:bcpkix-jdk18on:1.84")
            classpath("com.google.guava:guava:33.7.2-jre")
            classpath("org.bitbucket.b_c:jose4j:0.9.6")
            classpath("org.jdom:jdom2:2.0.6.1")
            classpath("com.google.protobuf:protobuf-java:3.25.5")
            classpath("com.google.protobuf:protobuf-kotlin:3.25.5")
            classpath("org.apache.commons:commons-compress:1.26.0")
        }
    }
}

plugins {
    id("com.android.application") version "8.9.1" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
