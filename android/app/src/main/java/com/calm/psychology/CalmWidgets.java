package com.calm.psychology;
import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.net.Uri;
import android.widget.RemoteViews;
import java.io.*;
import java.util.*;
import org.json.JSONArray;

public class CalmWidgets extends AppWidgetProvider {
    public static class Phrase extends CalmWidgets{}
    static String phrase(Context c){
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(c.getResources().openRawResource(R.raw.phrases),"UTF-8"))){
            JSONArray list=new JSONArray(reader.readLine());
            long now=System.currentTimeMillis();
            return list.getString((int)(((now+TimeZone.getDefault().getOffset(now))/86400000L)%list.length()));
        }catch(Exception ex){return "Сегодня можно идти в своём темпе.";}
    }
    @Override public void onUpdate(Context c,AppWidgetManager mgr,int[] ids){

        String body=phrase(c);
        RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.calm_widget);
        v.setTextViewText(R.id.widgetCopy,body);
        Intent open=new Intent(c,MainActivity.class).setAction(Intent.ACTION_VIEW)
            .setData(Uri.parse("calm://open/"));
        v.setOnClickPendingIntent(R.id.tile,PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE));
        for(int id:ids)mgr.updateAppWidget(id,v);
    }
}