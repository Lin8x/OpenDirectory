# The backup engine (crates/od-android) calls these by name.
-keep class dev.opendirectory.agent.Backup$Host { public *; }
-keepclasseswithmembernames class dev.opendirectory.agent.Backup { native <methods>; }
