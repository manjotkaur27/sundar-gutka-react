package com.WahegurooNetwork.SundarGutka

import android.app.Activity
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

/**
 * Google Play in-app updates, FLEXIBLE flow, for the JS side.
 *
 * Play draws the "update available" consent dialog itself and downloads in the
 * background while the app stays usable. Play does NOT restart the app when the
 * download finishes; the app has to ask, and `completeUpdate()` then installs
 * and restarts it.
 *   https://developer.android.com/guide/playcore/in-app-updates/kotlin-java
 *
 * Every method RESOLVES, never rejects, when Play cannot help — a sideloaded or
 * debug install, a device without the Play Store, an outdated Play Store. An
 * update offer is optional; its absence is not an error anywhere in the app.
 */
class InAppUpdateModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private val manager: AppUpdateManager by lazy { AppUpdateManagerFactory.create(reactContext) }

  // Registered once, on first use, and kept for the life of the bridge: the
  // download outlives the dialog that started it, and the DOWNLOADED state is
  // what tells JS to ask for the restart.
  private var listening = false
  private val listener = InstallStateUpdatedListener { state ->
    emitStatus(statusName(state.installStatus()))
  }

  override fun getName() = "InAppUpdate"

  /** Resolves the update state as a map, or null when Play cannot be asked. */
  @ReactMethod
  fun check(promise: Promise) {
    try {
      manager.appUpdateInfo
          .addOnSuccessListener { info -> promise.resolve(toMap(info)) }
          .addOnFailureListener { promise.resolve(null) }
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }

  /**
   * Shows Play's flexible-update dialog. Resolves "accepted", "declined",
   * "failed", or "unavailable" when there is nothing to offer or no screen to
   * show it on. A fresh AppUpdateInfo is requested each time: Play allows one
   * to start an update only once.
   */
  @ReactMethod
  fun startFlexibleUpdate(promise: Promise) {
    val activity = currentActivity ?: return promise.resolve("unavailable")
    ensureListening()
    val options = AppUpdateOptions.defaultOptions(AppUpdateType.FLEXIBLE)
    try {
      manager.appUpdateInfo
          .addOnSuccessListener { info ->
            if (info.updateAvailability() != UpdateAvailability.UPDATE_AVAILABLE ||
                !info.isUpdateTypeAllowed(options)) {
              promise.resolve("unavailable")
              return@addOnSuccessListener
            }
            // Launches an activity for result, so from the main thread.
            UiThreadUtil.runOnUiThread {
              try {
                manager
                    .startUpdateFlow(info, activity, options)
                    .addOnSuccessListener { code ->
                      promise.resolve(
                          when (code) {
                            Activity.RESULT_OK -> "accepted"
                            Activity.RESULT_CANCELED -> "declined"
                            else -> "failed"
                          })
                    }
                    .addOnFailureListener { promise.resolve("failed") }
              } catch (e: Exception) {
                promise.resolve("failed")
              }
            }
          }
          .addOnFailureListener { promise.resolve("unavailable") }
    } catch (e: Exception) {
      promise.resolve("unavailable")
    }
  }

  /** Installs a downloaded flexible update; the platform restarts the app. */
  @ReactMethod
  fun completeUpdate(promise: Promise) {
    try {
      manager
          .completeUpdate()
          .addOnSuccessListener { promise.resolve(true) }
          .addOnFailureListener { promise.resolve(false) }
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  // NativeEventEmitter calls these. Subscribing is what starts the listener,
  // so a download already running when the app reopens still reports in.
  @ReactMethod
  fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) {
    ensureListening()
  }

  @ReactMethod fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Double) {}

  override fun invalidate() {
    if (listening) {
      manager.unregisterListener(listener)
      listening = false
    }
    super.invalidate()
  }

  private fun ensureListening() {
    if (listening) return
    try {
      manager.registerListener(listener)
      listening = true
    } catch (e: Exception) {
      // No Play: nothing will ever report, and nothing needs to.
    }
  }

  private fun emitStatus(status: String) {
    if (!reactApplicationContext.hasActiveReactInstance()) return
    val payload = Arguments.createMap().apply { putString("status", status) }
    reactApplicationContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT, payload)
  }

  private fun toMap(info: AppUpdateInfo): WritableMap =
      Arguments.createMap().apply {
        putString("availability", availabilityName(info.updateAvailability()))
        putString("installStatus", statusName(info.installStatus()))
        putBoolean(
            "flexibleAllowed",
            info.isUpdateTypeAllowed(AppUpdateOptions.defaultOptions(AppUpdateType.FLEXIBLE)))
        putInt("availableVersionCode", info.availableVersionCode())
        putInt("priority", info.updatePriority())
        val staleness = info.clientVersionStalenessDays()
        if (staleness == null) putNull("stalenessDays") else putInt("stalenessDays", staleness)
      }

  companion object {
    const val EVENT = "InAppUpdateStatus"

    fun availabilityName(value: Int): String =
        when (value) {
          UpdateAvailability.UPDATE_AVAILABLE -> "available"
          UpdateAvailability.UPDATE_NOT_AVAILABLE -> "none"
          UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS -> "inProgress"
          else -> "unknown"
        }

    fun statusName(value: Int): String =
        when (value) {
          InstallStatus.PENDING -> "pending"
          InstallStatus.DOWNLOADING -> "downloading"
          InstallStatus.DOWNLOADED -> "downloaded"
          InstallStatus.INSTALLING -> "installing"
          InstallStatus.INSTALLED -> "installed"
          InstallStatus.FAILED -> "failed"
          InstallStatus.CANCELED -> "canceled"
          else -> "unknown"
        }
  }
}
