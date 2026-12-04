package com.cosmicnix.android;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

/**
 * Restarts the Cosmic Nix server service after boot or an app update.
 * Failures are non-fatal: Android may refuse background foreground-service
 * starts, in which case the user can simply open the app.
 */
public class ServerBootReceiver extends BroadcastReceiver {

    private static final String TAG = "CosmicNix-Boot";

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            Intent service = new Intent(context, ServerService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(service);
            } else {
                context.startService(service);
            }
        } catch (Exception e) {
            Log.w(TAG, "Could not start ServerService", e);
        }
    }
}
