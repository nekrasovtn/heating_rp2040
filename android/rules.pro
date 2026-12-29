-keep class ru.boilernaya.home.HomeActivity extends android.app.Activity { public <init>(); }
-keepattributes *Annotation*,InnerClasses,EnclosingMethod
-dontwarn org.jetbrains.annotations.**
-dontwarn java.lang.ClassValue
-keep class ru.boilernaya.home.InstallResult extends android.content.BroadcastReceiver { public <init>(); }
-keep class ru.boilernaya.home.NoticeJob extends android.app.job.JobService { public <init>(); }
-keep class ru.boilernaya.home.ConnectJob extends android.app.job.JobService { public <init>(); }
-keep class ru.boilernaya.home.QrActivity extends android.app.Activity { public <init>(); }
-keep class ru.boilernaya.home.**Widget extends android.appwidget.AppWidgetProvider { public <init>(); }

# Native zxing-cpp reads the Kotlin options and result types by name.
-keep class zxingcpp.** { *; }
