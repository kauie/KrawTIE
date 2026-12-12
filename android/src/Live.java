package io.github.kauie.krawtie;
import android.app.*;
import android.content.*;
import android.graphics.*;
import android.hardware.display.*;
import android.media.*;
import android.media.projection.*;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.webkit.JavascriptInterface;
import android.widget.*;
import org.json.*;

public final class Live extends Service {
  static volatile boolean running;
  final Handler ui=new Handler(Looper.getMainLooper());
  WindowManager windows;
  MediaProjection projection;
  VirtualDisplay display;
  ImageReader frames;
  Reader reader;
  Button stop;
  JSONObject settings;
  LinearLayout menu;
  View selector;
  boolean paused,original;
  long lastJob,delay=350;
  String mode;
  int fontSize;
  void closeMenu(){if(menu!=null&&menu.isAttachedToWindow())windows.removeView(menu);menu=null;}
  void option(String label,Runnable action){
    Button b=new Button(this);b.setAllCaps(false);b.setText(label);
    b.setOnClickListener(v->{closeMenu();action.run();});menu.addView(b);
  }
  void select(){
    if(selector!=null)return;
    paused=true;layer.removeAllViews();
    FrameLayout target=new FrameLayout(this);selector=target;
    target.setBackgroundColor(0x33000000);
    View box=new View(this);box.setBackgroundColor(0x99ff7755);target.addView(box,new FrameLayout.LayoutParams(1,1));
    float[] down=new float[2];
    target.setOnTouchListener((v,e)->{
      if(e.getAction()==MotionEvent.ACTION_DOWN){down[0]=e.getX();down[1]=e.getY();}
      int x=(int)Math.min(down[0],e.getX()),y=(int)Math.min(down[1],e.getY());
      int dx=(int)Math.abs(e.getX()-down[0]),dy=(int)Math.abs(e.getY()-down[1]);
      FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(dx,dy);lp.leftMargin=x;lp.topMargin=y;box.setLayoutParams(lp);
      if(e.getAction()==MotionEvent.ACTION_UP||e.getAction()==MotionEvent.ACTION_CANCEL){
        try{if(dx>20&&dy>20&&e.getAction()==MotionEvent.ACTION_UP)settings.put("crop",new JSONObject().put("x",(double)x/v.getWidth()).put("y",(double)y/v.getHeight()).put("w",(double)dx/v.getWidth()).put("h",(double)dy/v.getHeight()));else settings.remove("crop");}catch(Exception ignored){}
        windows.removeView(v);selector=null;paused=false;reset();
      }return true;
    });
    windows.addView(target,new WindowManager.LayoutParams(-1,-1,2038,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,PixelFormat.TRANSLUCENT));
    Toast.makeText(this,"Drag around the text. Tap to clear.",Toast.LENGTH_SHORT).show();
  }
  void reset(){last=Long.MIN_VALUE;changed=0;if(pending!=null)pending.recycle();pending=null;layer.removeAllViews();}
  void controls(){
    if(menu!=null){closeMenu();return;}
    menu=new LinearLayout(this);menu.setOrientation(LinearLayout.VERTICAL);menu.setBackgroundColor(Color.WHITE);
    option(paused?"Resume":"Pause",()->{paused=!paused;reset();stop.setText(paused?"▶":"K");});
    option(original?"Show translations":"Show original",()->{original=!original;layer.setVisibility(original?View.GONE:View.VISIBLE);});
    option("Retry",()->{paused=false;reset();});
    option("Select area",this::select);
    option(mode.equals("fast")?"Maximum speed":mode.equals("eco")?"Battery saver":"Adaptive",()->{
      mode=mode.equals("fast")?"eco":mode.equals("eco")?"adaptive":"fast";
      Toast.makeText(this,mode.equals("fast")?"Maximum speed":mode.equals("eco")?"Battery saver":"Adaptive",Toast.LENGTH_SHORT).show();
    });
    option("Stop KrawTIE",this::stopSelf);
    WindowManager.LayoutParams p=new WindowManager.LayoutParams(-2,-2,2038,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
    windows.addView(menu,p);
  }
  void floating(){
    int d=(int)(getResources().getDisplayMetrics().density*Math.max(44,Math.min(76,settings.optInt("diameter",52))));
    WindowManager.LayoutParams p=new WindowManager.LayoutParams(d,d,2038,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
    p.gravity=Gravity.TOP|Gravity.LEFT;
    SharedPreferences pos=getSharedPreferences("position",0);
    p.x=pos.getInt("x",0);p.y=pos.getInt("y",160);
    stop=new Button(this);stop.setText("K");stop.setContentDescription("KrawTIE controls");stop.setTextColor(Color.BLACK);
    android.graphics.drawable.GradientDrawable bg=new android.graphics.drawable.GradientDrawable();bg.setColor(0xffffac88);bg.setShape(1);stop.setBackground(bg);
    float alpha=settings.optInt("opacity",90)/100f;
    int fade=settings.optInt("fade",3);
    Runnable dim=()->stop.setAlpha(alpha*.5f);stop.setAlpha(alpha);
    stop.setOnClickListener(v->controls());
    stop.setOnTouchListener(new View.OnTouchListener(){
      float x,y;int left,top;boolean drag;
      public boolean onTouch(View v,MotionEvent e){
        if(e.getAction()==0){x=e.getRawX();y=e.getRawY();left=p.x;top=p.y;drag=false;ui.removeCallbacks(dim);v.setAlpha(alpha);}
        float dx=e.getRawX()-x,dy=e.getRawY()-y;
        if(Math.abs(dx)+Math.abs(dy)>16)drag=true;
        Rect screen=windows.getCurrentWindowMetrics().getBounds();
        if(drag){p.x=Math.max(0,Math.min(screen.width()-d,left+(int)dx));p.y=Math.max(0,Math.min(screen.height()-d,top+(int)dy));windows.updateViewLayout(v,p);}
        if(e.getAction()==1){if(!drag)v.performClick();else{
          p.x=p.x<screen.width()/2?0:screen.width()-d;windows.updateViewLayout(v,p);
          pos.edit().putInt("x",p.x).putInt("y",p.y).apply();
        }if(fade>0)ui.postDelayed(dim,fade*1000L);}
        return true;
      }
    });
    windows.addView(stop,p);
  }
  FrameLayout layer;
  int w,h,orientation;
  String lang;
  boolean busy,visible=true;
  long last=Long.MIN_VALUE,changed,submitted;
  public IBinder onBind(Intent i){return null;}
  public int onStartCommand(Intent i,int flags,int id){
    if(i==null||"stop".equals(i.getAction())){stopSelf();return START_NOT_STICKY;}
    if(running)return START_NOT_STICKY;
    NotificationManager nm=getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("live","Live reader",NotificationManager.IMPORTANCE_LOW));
    PendingIntent end=PendingIntent.getService(this,1,new Intent(this,Live.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
    startForeground(1,new Notification.Builder(this,"live").setSmallIcon(R.drawable.icon).setContentTitle("KrawTIE is translating your shared screen").setContentText("Tap to stop sharing").setOngoing(true).setContentIntent(end).build());
    try{
      running=true;lang=i.getStringExtra("lang");settings=new JSONObject(lang);mode=settings.optString("speed","adaptive");fontSize=settings.optInt("size",16);
      windows=getSystemService(WindowManager.class);
      projection=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,i.getParcelableExtra("grant"));
      projection.registerCallback(new MediaProjection.Callback(){
        public void onStop(){stopSelf();}
        public void onCapturedContentVisibilityChanged(boolean shown){visible=shown;stop.setVisibility(shown?View.VISIBLE:View.GONE);if(!shown)closeMenu();layer.setVisibility(shown&&!original?View.VISIBLE:View.GONE);if(!shown){layer.removeAllViews();last=Long.MIN_VALUE;}}
      },ui);
      Rect r=windows.getMaximumWindowMetrics().getBounds();
      orientation=getResources().getConfiguration().orientation;
      float k=Math.min(1,1440f/Math.max(r.width(),r.height()));
      w=Math.round(k*r.width());h=Math.round(k*r.height());
      frames=ImageReader.newInstance(w,h,PixelFormat.RGBA_8888,3);
      display=projection.createVirtualDisplay("KrawTIE",w,h,(int)(getResources().getDisplayMetrics().densityDpi*k),DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,frames.getSurface(),null,ui);
      layer=new FrameLayout(this);
      int flagsBase=WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN;
      WindowManager.LayoutParams p=new WindowManager.LayoutParams(-1,-1,2038,flagsBase|WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,PixelFormat.TRANSLUCENT);
      p.alpha=.77f;windows.addView(layer,p);
      floating();
      reader=new Reader(this,new Actions());
      ui.postDelayed(()->{if(last==Long.MIN_VALUE)stopSelf();},60000);
    }catch(Exception e){fail();}
    return START_NOT_STICKY;
  }
  void fail(){Toast.makeText(this,"Live reader stopped. Try sharing a screenshot instead.",Toast.LENGTH_LONG).show();stopSelf();}
  public final class Actions {
    @JavascriptInterface public void ready(){ui.postDelayed(Live.this::poll,600);}
    @JavascriptInterface public void complete(String json){ui.post(()->{
      if(!running||reader==null)return;
      busy=false;reader.image=null;
      try{
        JSONObject data=new JSONObject(json);
        if(data.has("error")){fail();return;}
        lastJob=SystemClock.elapsedRealtime()-started;if(paused||!visible||submitted!=last)return;
        if(data.optBoolean("english")){Toast.makeText(Live.this,"English detected. Translation stopped.",Toast.LENGTH_SHORT).show();stopSelf();return;}
        JSONArray a=data.getJSONArray("blocks");
        layer.removeAllViews();
        float scale=(float)layer.getWidth()/w;
        for(int n=0;n<a.length();n++){
          JSONObject b=a.getJSONObject(n);
          TextView v=new TextView(Live.this);v.setText(b.getString("en"));v.setGravity(Gravity.CENTER);
          boolean dark=b.optBoolean("dark");v.setBackgroundColor(dark?Color.BLACK:Color.WHITE);v.setTextColor(dark?Color.WHITE:Color.BLACK);v.setTextSize(fontSize);String font=settings.optString("font");v.setTypeface(Typeface.create(font.equals("comic")?"casual":font.equals("serif")?"serif":"sans-serif",font.equals("bold")?1:0));v.setPadding(6,3,6,3);
          int width=Math.min(layer.getWidth(),Math.max(160,(int)((b.getDouble("w")+10)*scale)));
          FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(width,-2);
          lp.leftMargin=Math.max(0,Math.min(layer.getWidth()-width,(int)((b.getDouble("x")+b.getDouble("w")/2)*scale)-width/2));
          lp.topMargin=Math.max(0,(int)(b.getDouble("y")*layer.getHeight()/h)-4);
          v.setMinHeight((int)(b.getDouble("h")*scale));layer.addView(v,lp);
        }
      }catch(Exception e){fail();}
    });}
  }
  long started;
  void poll(){
    if(!running||frames==null)return;
    if(!Settings.canDrawOverlays(this)||!getSystemService(PowerManager.class).isInteractive()||orientation!=getResources().getConfiguration().orientation){stopSelf();return;}
    long now=SystemClock.elapsedRealtime();
    if(busy&&now-started>65000){fail();return;}
    PowerManager power=getSystemService(PowerManager.class);
    boolean hot=power.getCurrentThermalStatus()>=PowerManager.THERMAL_STATUS_MODERATE;
    int battery=getSystemService(BatteryManager.class).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
    boolean eco=mode.equals("eco")||hot||power.isPowerSaveMode()||(battery>=0&&battery<16);
    delay=eco?900:mode.equals("fast")?150:Math.min(650,350+lastJob/12);
    ui.postDelayed(this::poll,delay);
    if(!busy&&started>0&&now-started>(eco?20000:mode.equals("fast")?300000:180000)){reader.call("release()");started=0;}
    if(!visible||paused)return;
    try(Image f=frames.acquireLatestImage()){
      if(f!=null){
        Image.Plane p=f.getPlanes()[0];java.nio.ByteBuffer buf=p.getBuffer();int stride=p.getRowStride();
        long hash=17;
        for(int y=h/7;y<h*6/7;y+=39)for(int x=12;x<w;x+=37)hash=31*hash+(buf.getInt(y*stride+x*4)&0xf0f0f0);
        if(hash!=last){reset();last=hash;changed=now;}
        if(pending==null&&changed>0){
          Bitmap padded=Bitmap.createBitmap(stride/4,h,Bitmap.Config.ARGB_8888);
          padded.copyPixelsFromBuffer(buf);pending=Bitmap.createBitmap(padded,0,0,w,h);
          if(pending!=padded)padded.recycle();
        }
      }
      if(!busy&&pending!=null&&now-changed>=delay-10){
        busy=true;submitted=last;started=now;changed=0;
        reader.scan(pending,true,settings.toString());pending.recycle();pending=null;
      }
    }catch(Exception e){fail();}
  }
  Bitmap pending;
  public void onDestroy(){
    running=false;ui.removeCallbacksAndMessages(null);
    closeMenu();if(selector!=null&&selector.isAttachedToWindow())windows.removeView(selector);
    if(display!=null)display.release();if(frames!=null)frames.close();frames=null;
    if(projection!=null)projection.stop();
    if(layer!=null&&layer.isAttachedToWindow())windows.removeView(layer);
    if(stop!=null&&stop.isAttachedToWindow())windows.removeView(stop);
    if(reader!=null)reader.close();reader=null;pending=null;super.onDestroy();
  }
}
