package app.varagh.keepawake

import android.app.Activity
import android.view.WindowManager
import androidx.appcompat.app.AppCompatActivity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class KeepAwakeArgs {
  var awake: Boolean = false
}

@TauriPlugin
class KeepAwakePlugin(private val activity: Activity) : Plugin(activity) {
  // Written from the plugin's command thread, read on the UI thread in onPause/onResume.
  @Volatile private var requested = false

  @Command
  fun setKeepAwake(invoke: Invoke) {
    requested = invoke.parseArgs(KeepAwakeArgs::class.java).awake
    applyFlag(requested)
    invoke.resolve()
  }

  // AC-39: leaving the app must let the display sleep. `requested` is unchanged, so resuming
  // with a live hand restores the flag even if the webview never told the UI it left.
  override fun onPause(activity: AppCompatActivity) {
    applyFlag(false)
  }

  override fun onResume(activity: AppCompatActivity) {
    applyFlag(requested)
  }

  private fun applyFlag(on: Boolean) {
    activity.runOnUiThread {
      if (on) {
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }
  }
}
