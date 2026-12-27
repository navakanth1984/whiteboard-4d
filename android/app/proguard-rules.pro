# Add project specific ProGuard rules here.

# Keep JavaScript Interface methods to prevent R8 from stripping or renaming them
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep the bridge class itself and all its public constructors and methods
-keep class com.bleuboard.whiteboard4d.BleuBoardWebAppInterface {
    public <init>(...);
    public <methods>;
    public <fields>;
}

# Preserve AndroidX WebKit reflection classes and interfaces across API versions
-keep class androidx.webkit.** { *; }
-dontwarn androidx.webkit.**
