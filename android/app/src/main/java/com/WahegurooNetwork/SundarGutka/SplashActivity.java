package com.WahegurooNetwork.SundarGutka;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import androidx.appcompat.app.AppCompatActivity;

public class SplashActivity extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // The platform paints an opaque scrim behind the three-button
        // navigation bar unless a window opts out, and the setting is
        // PER WINDOW. This activity is the launcher, so its window is the
        // first one on screen — MainActivity's own opt-out comes too late to
        // cover it. There is no theme attribute for this: the underlying
        // `enforceNavigationBarContrast` is @hide and not in public.xml, so
        // the Java API is the only supported way to set it.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }

        // A tap on a notification the system drew (a push campaign while the
        // app is closed or in the background) launches THIS activity, with
        // the message in the intent's extras. The push library looks for it
        // only on MainActivity's intent, so the extras are carried across or
        // the notification's route is lost and the app opens on Home.
        Intent intent = new Intent(this, MainActivity.class);
        Bundle extras = getIntent().getExtras();
        if (extras != null) {
            intent.putExtras(extras);
        }
        // The audio player's notification launches this activity too, with a
        // URL as the intent's data that says the tap came from it. React
        // Native reports a URL to the app (Linking) only for a VIEW intent's
        // data on MainActivity, so the action and data are carried across as
        // well, or the tap cannot open what is playing. A launcher tap has no
        // data and is unchanged.
        if (getIntent().getData() != null) {
            intent.setAction(Intent.ACTION_VIEW);
            intent.setData(getIntent().getData());
        }
        startActivity(intent);
        finish();
    }
}
