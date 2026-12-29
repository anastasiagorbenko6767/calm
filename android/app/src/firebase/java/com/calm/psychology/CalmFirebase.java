package com.calm.psychology;
import android.content.Context;
import com.google.firebase.messaging.*;
public class CalmFirebase extends FirebaseMessagingService {
    public static void bind(Context c,String ticket){
        FirebaseMessaging.getInstance().getToken()
          .addOnSuccessListener(token->new Thread(()->{
              if(ticket.equals(CalmEvents.prefs(c).getString("token","")))CalmEvents.check(c,token);
          }).start())
          .addOnFailureListener(error->CalmEvents.registration(c,ticket,"periodic"));
    }
    @Override public void onNewToken(String token){CalmEvents.check(this,token);}
    @Override public void onMessageReceived(RemoteMessage message){CalmEvents.check(this,null);}
}
