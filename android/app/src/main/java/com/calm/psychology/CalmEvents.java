package com.calm.psychology;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.Build;
import android.net.Uri;
import androidx.core.app.NotificationCompat;
import java.io.*;
import java.net.*;
import org.json.JSONObject;

public class CalmEvents extends JobService {
    static final String OPEN="com.calm.psychology.ALERT",CHANNEL="calm_events_2";
    static volatile boolean visible;
    static final int JOB=4024, ALERT=4025;
    static SharedPreferences prefs(Context c){ return c.getSharedPreferences("alerts",0); }
    private static boolean schedule(Context c,boolean network,boolean persist) {
        try {
            JobScheduler js=(JobScheduler)c.getSystemService(JOB_SCHEDULER_SERVICE);
            if(js==null)return false;
            JobInfo.Builder job=new JobInfo.Builder(JOB,new ComponentName(c,CalmEvents.class))
                .setPeriodic(15*60000L).setPersisted(persist);
            if(network)job.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
            return js.schedule(job.build())==JobScheduler.RESULT_SUCCESS;
        }catch(IllegalArgumentException|SecurityException|IllegalStateException e){
            android.util.Log.w("CalmPush","Scheduler refused job",e);
            return false;
        }
    }
    static synchronized void enable(Context c,String url,String token,String owner){
        if(!schedule(c,true,true)&&!schedule(c,false,true)&&!schedule(c,false,false))throw new IllegalStateException();
        prefs(c).edit().clear().putString("owner",owner).putString("url",url).putString("token",token).apply();
        refreshRegistration(c);
    }
    // Existing users may have enabled polling before installing the Firebase APK.
    static synchronized void refreshRegistration(Context c){
        SharedPreferences p=prefs(c);
        String ticket=p.getString("token","");
        if(ticket.isEmpty())return;
        long age=System.currentTimeMillis()-p.getLong("attempt",0);
        if(age>=0 && age<("ready".equals(p.getString("delivery",""))?12*3600000L:30000L))return;
        p.edit().putLong("attempt",System.currentTimeMillis()).putString("delivery","pending").apply();
        try {
            Class.forName("com.calm.psychology.CalmFirebase").getMethod("bind",Context.class,String.class)
                .invoke(null,c.getApplicationContext(),ticket);
        } catch(Exception e){registration(c,ticket,"periodic");}
    }
    static synchronized void registration(Context c,String ticket,String state){
        SharedPreferences p=prefs(c);
        if(!ticket.isEmpty()&&ticket.equals(p.getString("token","")))p.edit().putString("delivery",state).apply();
    }
    static String delivery(Context c){
        SharedPreferences p=prefs(c);
        String mode=p.getString("delivery","periodic");
        if("pending".equals(mode)&&System.currentTimeMillis()-p.getLong("attempt",0)>20000L)return "periodic";
        return mode;
    }
    static synchronized void disable(Context c){
        prefs(c).edit().clear().apply();
        ((JobScheduler)c.getSystemService(JOB_SCHEDULER_SERVICE)).cancel(JOB);
        clearAlert(c);
    }
    static void clearAlert(Context c){((NotificationManager)c.getSystemService(NOTIFICATION_SERVICE)).cancel(ALERT);}
    static void check(Context c,String device){
        SharedPreferences p=prefs(c);
        String token=p.getString("token","");
        if(token.isEmpty())return;
        boolean registered=false;
        HttpURLConnection conn=null;
        try{
            conn=(HttpURLConnection)new URL(p.getString("url","")).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(6000);conn.setReadTimeout(6000);
            conn.setRequestProperty("Authorization","Bearer "+token);
            conn.setRequestProperty("ngrok-skip-browser-warning","1");
            if(device!=null){
                conn.setRequestMethod("POST");conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type","application/json");
                conn.setRequestProperty("X-Requested-With","calm");
                try(OutputStream out=conn.getOutputStream()){out.write(new JSONObject().put("device",device).toString().getBytes("UTF-8"));}
            }
            int code=conn.getResponseCode();
            if(code==401){
                synchronized(CalmEvents.class){if(token.equals(p.getString("token","")))disable(c);}
            }else if(code==200){
                try(BufferedReader in=new BufferedReader(new InputStreamReader(conn.getInputStream(),"UTF-8"))){
                    JSONObject row=new JSONObject(in.readLine());
                    synchronized(CalmEvents.class){
                        if(!token.equals(p.getString("token","")))return;
                        if(device!=null){
                            registered=true;
                            registration(c,token,row.optBoolean("firebase")?"ready":"periodic");
                        }
                        if(row.getLong("seq")<=p.getLong("seq",0))return;
                        p.edit().putLong("seq",row.getLong("seq")).apply();
                        if(!visible && row.optBoolean("unread"))alert(c,row.optString("kind"));
                    }
                }
            }
        }catch(Exception ignored){}finally{
            if(device!=null&&!registered)registration(c,token,"periodic");
            if(conn!=null)conn.disconnect();
        }
    }
    static void alert(Context c,String kind){
        String text;
        switch(kind){
            case "flower":text="Цветок в профиле";break;
            case "message":text="Новое сообщение";break;
            case "wave":text="С тобой хотят познакомиться";break;
            case "reply":text="Новый ответ";break;
            case "like":text="Новый лайк";break;
            case "reaction":text="Новая реакция";break;
            default:text="Новый комментарий";
        }
        NotificationManager nm=(NotificationManager)c.getSystemService(NOTIFICATION_SERVICE);
        Uri sound=Uri.parse("android.resource://"+c.getPackageName()+"/raw/calm_chime");
        if(Build.VERSION.SDK_INT>=26){
            NotificationChannel channel=new NotificationChannel(CHANNEL,"Сообщения и события",NotificationManager.IMPORTANCE_HIGH);
            channel.setSound(sound,new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION).build());
            nm.createNotificationChannel(channel);
        }
        Intent open=new Intent(c,MainActivity.class).setAction(OPEN);
        PendingIntent tap=PendingIntent.getActivity(c,ALERT,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        nm.notify(ALERT,new NotificationCompat.Builder(c,CHANNEL).setSmallIcon(R.drawable.ic_calm_alert)
            .setContentTitle("Calm").setContentText(text).setSound(sound).setContentIntent(tap)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setAutoCancel(true).build());
    }
    private volatile boolean stopped;
    @Override public boolean onStartJob(JobParameters params){
        stopped=false;
        refreshRegistration(this);
        new Thread(()->{check(this,null);if(!stopped)jobFinished(params,false);}).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){stopped=true;return true;}
}