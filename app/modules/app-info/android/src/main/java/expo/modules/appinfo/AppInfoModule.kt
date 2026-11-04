package expo.modules.appinfo

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AppInfoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AppInfo")

    Function("installer") {
      val context = appContext.reactContext
      if (context == null) null else installerOf(context)
    }

    Function("buildNumber") {
      val context = appContext.reactContext
      if (context == null) 0 else buildNumberOf(context)
    }
  }

  @Suppress("DEPRECATION")
  private fun installerOf(context: Context): String? =
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName
      } else {
        context.packageManager.getInstallerPackageName(context.packageName)
      }
    } catch (e: Exception) {
      null
    }

  @Suppress("DEPRECATION")
  private fun buildNumberOf(context: Context): Int =
    try {
      val info = context.packageManager.getPackageInfo(context.packageName, 0)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode.toInt() else info.versionCode
    } catch (e: Exception) {
      0
    }
}
