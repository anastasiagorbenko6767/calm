package com.calm.psychology;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="CalmPush", permissions={
    @Permission(alias="alerts", strings={Manifest.permission.POST_NOTIFICATIONS})
})
public class CalmPush extends Plugin {
    @PluginMethod public void pinPhrase(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            boolean requested = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    android.appwidget.AppWidgetManager manager = android.appwidget.AppWidgetManager.getInstance(getContext());
                    if (manager.isRequestPinAppWidgetSupported()) {
                        android.content.ComponentName provider = new android.content.ComponentName(getContext(), CalmWidgets.Phrase.class);
                        requested = manager.requestPinAppWidget(provider, null, null);
                    }
                } catch (RuntimeException ignored) {
                    // Launchers without pin support can still add it from the widget picker.
                }
            }
            JSObject result = new JSObject();
            result.put("requested", requested);
            call.resolve(result);
        });
    }

    @PluginMethod public void start(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("alerts") != PermissionState.GRANTED) {
            requestPermissionForAlias("alerts", call, "granted");
            return;
        }
        granted(call);
    }

    @PermissionCallback private void granted(PluginCall call) {
        if (!NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) {
            call.reject("Разреши уведомления в настройках Android для Calm.");
            return;
        }
        String endpoint=call.getString("url","");
        String token=call.getString("token","");
        Uri uri=Uri.parse(endpoint);
        if (!"https".equals(uri.getScheme()) || uri.getHost()==null || uri.getUserInfo()!=null ||
            !"/api/club/push-check".equals(uri.getPath()) || !token.matches("[0-9a-f]{64}")) {
            call.reject("Для уведомлений нужен HTTPS-адрес сервера Calm.");
            return;
        }
        try {
            CalmEvents.enable(getContext(),endpoint,token,call.getString("owner"));
            call.resolve();
        } catch (RuntimeException e) {
            android.util.Log.w("CalmPush","Cannot schedule checks",e);
            call.reject("Android не разрешил фоновую проверку. Проверь ограничения батареи для Calm.");
        }
    }

    @PluginMethod public void stop(PluginCall call) {
        CalmEvents.disable(getContext());
        call.resolve();
    }
    @PluginMethod public void status(PluginCall call) {
        JSObject result=new JSObject();
        result.put("owner",CalmEvents.prefs(getContext()).getString("owner",""));
        result.put("delivery",CalmEvents.delivery(getContext()));
        result.put("allowed",NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(result);
    }
    @PluginMethod public void settings(PluginCall call) {
        Intent settings = Build.VERSION.SDK_INT>=26
          ? new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getContext().getPackageName())
          : new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getContext().getPackageName()));
        getActivity().runOnUiThread(()->{
            try{getActivity().startActivity(settings);call.resolve();}
            catch(RuntimeException e){call.reject("Открой настройки уведомлений Calm на телефоне.");}
        });
    }
    @PluginMethod public void shareTest(PluginCall call) {
        String url=call.getString("url","");
        Uri uri=Uri.parse(url);
        if(!"https".equals(uri.getScheme()) || uri.getPath()==null || !uri.getPath().matches("/(tests|fun/run)/[a-zA-Z0-9_-]+")){
            call.reject("Ссылка недоступна");return;
        }
        Intent share=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,call.getString("title","Calm")+"\n"+url);
        getActivity().runOnUiThread(()->{
            try{getActivity().startActivity(Intent.createChooser(share,"Поделиться тестом"));call.resolve();}
            catch(RuntimeException e){call.reject("Нет приложения для отправки.");}
        });
    }
    @PluginMethod public void takeTap(PluginCall call) {
        getActivity().runOnUiThread(()->{
            Intent i=getActivity().getIntent();
            JSObject result=new JSObject();
            String path=null;
            if(CalmEvents.OPEN.equals(i.getAction()))path="/notifications";
            Uri u=i.getData();
            if(u!=null && "calm".equals(u.getScheme()) && "open".equals(u.getHost()) && u.getPath()!=null)
                path=u.getPath();
            if(path!=null){
                result.put("path",path);
                i.setAction(Intent.ACTION_MAIN);
                i.setData(null);
            }
            call.resolve(result);
        });
    }
}