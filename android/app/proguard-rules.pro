# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# The native SQLite plugin bundles Google Tink for optional encryption. Tink references
# compile-time annotation classes that are not needed at runtime, and R8 otherwise fails
# the release build because those annotations are absent.
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**

# Keep line numbers for readable release stack traces without the original source file name.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

