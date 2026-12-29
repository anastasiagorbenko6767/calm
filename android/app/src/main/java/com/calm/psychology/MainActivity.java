package com.calm.psychology;

import android.os.Bundle;
import android.content.Intent;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(CalmPush.class);
        super.onCreate(savedInstanceState);
        // Retire the previously pinned plan snapshot on upgrade. Notes remain on the server.
        getSharedPreferences("calm_plan",0).edit().clear().apply();
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (bridge == null) return;
                bridge.getWebView().evaluateJavascript("!!(window.calmBack && window.calmBack())", value -> {
                    if ("false".equals(value)) moveTaskToBack(true);
                });
            }
        });
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null) setIntent(intent);
        if (bridge != null) bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('calm-intent'))",null);
    }
    @Override public void onResume() {
        super.onResume();
        CalmEvents.visible = true;
        CalmEvents.refreshRegistration(this);
        CalmEvents.clearAlert(this);
    }
    @Override public void onPause() {
        CalmEvents.visible = false;
        super.onPause();
    }
}