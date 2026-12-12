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
  ImageButton stop;
  JSONObject settings;
  LinearLayout menu;
  View selector;
  boolean paused,original;
  long lastJob,delay=350;
  String mode;
  int fontSize;
  void closeMenu(){if(menu!=null&&menu.isAttachedToWindow()){windows.removeView(menu);reset();}menu=null;}
  void updateBubble(){
    stop.setImageResource(paused?R.drawable.resume:R.drawable.icon);
    stop.setContentDescription(paused?"KrawTIE paused. Open controls":"KrawTIE controls");
  }
  int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
  android.graphics.drawable.GradientDrawable panel(int color,int radius){
    android.graphics.drawable.GradientDrawable box=new android.graphics.drawable.GradientDrawable();
    box.setColor(color);box.setCornerRadius(dp(radius));return box;
  }
  void option(String label,Runnable action){
    Button b=new Button(this);b.setAllCaps(false);b.setText(label);
    boolean dark=settings.optBoolean("darkTheme"),end=label.equals("Stop KrawTIE");
    b.setTextColor(end?0xff202330:dark?0xfffaf7f2:0xff202330);
    b.setTextSize(16);b.setTypeface(Typeface.DEFAULT_BOLD);
    b.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);b.setPadding(dp(16),0,dp(16),0);
    b.setBackground(new android.graphics.drawable.RippleDrawable(
      android.content.res.ColorStateList.valueOf(0x33838da0),
      panel(end?0xffffb28b:dark?0xff232835:0xfffffcf7,12),null));
    b.setOnClickListener(v->{closeMenu();action.run();});menu.addView(b,-1,dp(48));
  }
  void select(){
    if(selector!=null)return;
    paused=true;reset();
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
        windows.removeView(v);selector=null;paused=false;updateBubble();reset();
      }return true;
    });
    windows.addView(target,new WindowManager.LayoutParams(-1,-1,2038,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,PixelFormat.TRANSLUCENT));
    Toast.makeText(this,"Drag around the text. Tap to clear.",Toast.LENGTH_SHORT).show();
  }
  void controls(){
    if(menu!=null){closeMenu();return;}
    menu=new LinearLayout(this);menu.setOrientation(LinearLayout.VERTICAL);menu.setBackground(panel(settings.optBoolean("darkTheme")?0xff232835:0xfffffcf7,20));
    menu.setPadding(dp(8),dp(8),dp(8),dp(8));
    menu.setElevation(dp(6));
    option(paused?"Resume":"Pause",()->{paused=!paused;reset();updateBubble();});
    option(original?"Show translations":"Show original",()->{original=!original;layer.setVisibility(original?View.GONE:View.VISIBLE);});
    option("Retry",()->{paused=false;updateBubble();retry=true;reset();});
    option("Select area",this::select);
    option(mode.equals("fast")?"Maximum speed":mode.equals("eco")?"Battery saver":"Adaptive",()->{
      mode=mode.equals("fast")?"eco":mode.equals("eco")?"adaptive":"fast";
      Toast.makeText(this,mode.equals("fast")?"Maximum speed":mode.equals("eco")?"Battery saver":"Adaptive",Toast.LENGTH_SHORT).show();
    });
    option("Stop KrawTIE",this::stopSelf);
    WindowManager.LayoutParams p=new WindowManager.LayoutParams(Math.min(dp(244),bounds.width()-dp(32)),-2,2038,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
    windows.addView(menu,p);
  }
  void floating(){
    int d=(int)(getResources().getDisplayMetrics().density*Math.max(44,Math.min(76,settings.optInt("diameter",52))));
    WindowManager.LayoutParams p=new WindowManager.LayoutParams(d,d,2038,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
    p.gravity=Gravity.TOP|Gravity.LEFT;
    SharedPreferences pos=getSharedPreferences("position",0);
    p.x=pos.getInt("x",0);p.y=pos.getInt("y",160);
    stop=new ImageButton(this);
    stop.setPadding(0,0,0,0);
    stop.setBackground(null);
    stop.setScaleType(ImageView.ScaleType.FIT_CENTER);
    updateBubble();
    float alpha=settings.optInt("opacity",90)/100f;
    int fade=settings.optInt("fade",3);
    Runnable dim=()->stop.setAlpha(alpha*.5f);stop.setAlpha(alpha);
    stop.setOnClickListener(v->controls());
    stop.setOnTouchListener(new View.OnTouchListener(){
      float x,y;int left,top;boolean drag;
      public boolean onTouch(View v,MotionEvent e){
        if(e.getAction()==0){moving=true;x=e.getRawX();y=e.getRawY();left=p.x;top=p.y;drag=false;ui.removeCallbacks(dim);v.setAlpha(alpha);}
        float dx=e.getRawX()-x,dy=e.getRawY()-y;
        if(Math.abs(dx)+Math.abs(dy)>16)drag=true;
        Rect screen=bounds;
        if(drag){p.x=Math.max(0,Math.min(screen.width()-d,left+(int)dx));p.y=Math.max(0,Math.min(screen.height()-d,top+(int)dy));windows.updateViewLayout(v,p);}
        if(e.getAction()==1||e.getAction()==3){moving=false;if(!drag&&e.getAction()==1)v.performClick();else{reset();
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
  int submitted;
  boolean retry,moving,ready,blocked,registered;
  Rect bounds;
  final FrameGate gate=new FrameGate();
  final BroadcastReceiver screenOff=new BroadcastReceiver(){
    public void onReceive(Context c,Intent i){stopSelf();}
  };
  Rect screenBounds(){
    if(Build.VERSION.SDK_INT>=30)return windows.getMaximumWindowMetrics().getBounds();
    Point size=new Point();
    windows.getDefaultDisplay().getRealSize(size);
    return new Rect(0,0,size.x,size.y);
  }
  public IBinder onBind(Intent i){return null;}
  public int onStartCommand(Intent i,int flags,int id){
    if(i==null||"stop".equals(i.getAction())){stopSelf();return START_NOT_STICKY;}
    if(running)return START_NOT_STICKY;
    NotificationManager nm=getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("live","Live reader",NotificationManager.IMPORTANCE_LOW));
    PendingIntent end=PendingIntent.getService(this,1,new Intent(this,Live.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
    startForeground(1,new Notification.Builder(this,"live").setSmallIcon(R.drawable.notice).setContentTitle("KrawTIE is translating your shared screen").setContentText("Tap to stop sharing").setOngoing(true).setContentIntent(end).build());
    try{
      running=true;
      registerReceiver(screenOff,new IntentFilter(Intent.ACTION_SCREEN_OFF));
      registered=true;
      lang=i.getStringExtra("lang");settings=new JSONObject(lang);mode=settings.optString("speed","adaptive");fontSize=settings.optInt("size",16);
      windows=getSystemService(WindowManager.class);
      projection=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,i.getParcelableExtra("grant"));
      projection.registerCallback(new MediaProjection.Callback(){
        public void onStop(){stopSelf();}
        public void onCapturedContentVisibilityChanged(boolean shown){if(!running||stop==null)return;visible=shown;stop.setVisibility(shown?View.VISIBLE:View.GONE);if(!shown)closeMenu();layer.setVisibility(shown&&!original?View.VISIBLE:View.GONE);reset();}
      },ui);
      Rect r=bounds=screenBounds();
      orientation=getResources().getConfiguration().orientation;
      float k=Math.min(1,1440f/Math.max(r.width(),r.height()));
      w=Math.round(k*r.width());h=Math.round(k*r.height());
      frames=ImageReader.newInstance(w,h,PixelFormat.RGBA_8888,4);
      display=projection.createVirtualDisplay("KrawTIE",w,h,(int)(getResources().getDisplayMetrics().densityDpi*k),DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,frames.getSurface(),null,ui);
      layer=new FrameLayout(this);
      int flagsBase=WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN;
      WindowManager.LayoutParams p=new WindowManager.LayoutParams(-1,-1,2038,flagsBase|WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,PixelFormat.TRANSLUCENT);
      p.alpha=.77f;windows.addView(layer,p);
      floating();
      reader=new Reader(this,new Actions());
      ui.postDelayed(()->{if(!ready)fail();},60000);
    }catch(Exception e){fail();}
    return START_NOT_STICKY;
  }
  void fail(){Toast.makeText(this,"Live translation stopped. Check screen sharing and update Android System WebView.",Toast.LENGTH_LONG).show();stopSelf();}
  public final class Actions {
    @JavascriptInterface public void ready(){ui.post(()->{if(!running||ready)return;ready=true;ui.postDelayed(Live.this::poll,600);});}
    @JavascriptInterface public void complete(String json){ui.post(()->{
      if(!running||reader==null)return;
      try{
        JSONObject data=new JSONObject(json);
        if(data.optInt("serial")!=reader.serial)return;
        busy=false;reader.image=null;
        lastJob=SystemClock.elapsedRealtime()-started;if(paused||!visible||Main.foreground||menu!=null||submitted!=gate.generation)return;
        if(data.has("error")){fail();return;}
        if(data.optBoolean("english")){Toast.makeText(Live.this,"English detected. Translation stopped.",Toast.LENGTH_SHORT).show();stopSelf();return;}
        JSONArray a=data.getJSONArray("blocks");
        layer.removeAllViews();
        int[] origin=new int[2];layer.getLocationOnScreen(origin);
        float scale=(float)bounds.width()/w;
        for(int n=0;n<a.length();n++){
          JSONObject b=a.getJSONObject(n);
          TextView v=new TextView(Live.this);v.setText(b.getString("en"));v.setGravity(Gravity.CENTER);
          boolean dark=b.optBoolean("dark");v.setBackgroundColor(dark?Color.BLACK:Color.WHITE);v.setTextColor(dark?Color.WHITE:Color.BLACK);v.setTextSize(fontSize);String font=settings.optString("font");v.setTypeface(Typeface.create(font.equals("comic")?"casual":font.equals("serif")?"serif":"sans-serif",font.equals("bold")?1:0));v.setPadding(6,3,6,3);
          int width=Math.min(layer.getWidth(),Math.max(160,(int)((b.getDouble("w")+10)*scale)));
          FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(width,-2);
          lp.leftMargin=Math.max(0,Math.min(layer.getWidth()-width,(int)((b.getDouble("x")+b.getDouble("w")/2)*scale)-width/2-origin[0]));
          lp.topMargin=Math.max(0,(int)(b.getDouble("y")*bounds.height()/h)-4-origin[1]);
          v.setMinHeight((int)(b.getDouble("h")*scale));layer.addView(v,lp);
        }
      }catch(Exception e){fail();}
    });}
  }
  final java.util.concurrent.ExecutorService encoder=java.util.concurrent.Executors.newSingleThreadExecutor();
  long started,settleUntil;
  Image pending;
  void discard(){
    if(pending!=null)pending.close();
    pending=null;
  }
  void reset(){
    gate.reset();
    discard();
    if(layer!=null)layer.removeAllViews();
    settleUntil=SystemClock.elapsedRealtime()+100;
  }
  int[] region(){
    JSONObject a=settings.optJSONObject("crop");
    if(a==null)return new int[]{0,h/24,w,h-h/25};
    int left=Math.max(0,Math.min(w-1,(int)(w*a.optDouble("x",0))));
    int top=Math.max(0,Math.min(h-1,(int)(h*a.optDouble("y",0))));
    return new int[]{left,top,Math.max(left+1,Math.min(w,left+(int)(w*a.optDouble("w",1)))),
        Math.max(top+1,Math.min(h,top+(int)(h*a.optDouble("h",1))))};
  }
  void mask(View v,int[] boxes,int index){
    int[] xy=new int[2];v.getLocationOnScreen(xy);
    int padding=8;
    boxes[index]=xy[0]*w/bounds.width()-padding;
    boxes[index+1]=xy[1]*h/bounds.height()-padding;
    boxes[index+2]=(xy[0]+v.getWidth())*w/bounds.width()+padding;
    boxes[index+3]=(xy[1]+v.getHeight())*h/bounds.height()+padding;
  }
  void submit(long now)throws Exception{
    Image.Plane plane=pending.getPlanes()[0];
    java.nio.ByteBuffer pixels=plane.getBuffer();
    int stride=plane.getRowStride();
    Bitmap image=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
    boolean queued=false;
    try{
      // Some devices omit padding after the last row.
      if(stride==w*4)image.copyPixelsFromBuffer(pixels);
      else{
        java.nio.ByteBuffer packed=java.nio.ByteBuffer.allocate(w*h*4);
        for(int row=0;row<h;row++){
          pixels.limit(row*stride+w*4);pixels.position(row*stride);
          packed.put(pixels);
        }
        packed.flip();image.copyPixelsFromBuffer(packed);
      }
      discard();
      int[] button=new int[4];mask(stop,button,0);
      Canvas c=new Canvas(image);Paint p=new Paint();p.setColor(Color.WHITE);
      c.drawRect(button[0],button[1],button[2],button[3],p);
      busy=true;submitted=gate.generation;started=now;gate.submitted();
      settings.put("retry",retry);retry=false;
      final String options=settings.toString();
      final int ticket=submitted;
      encoder.execute(()->{
        try{
          java.io.ByteArrayOutputStream output=new java.io.ByteArrayOutputStream();
          if(!image.compress(Bitmap.CompressFormat.JPEG,95,output))throw new IllegalStateException();
          byte[] jpeg=output.toByteArray();
          ui.post(()->{
            if(reader==null)return;
            if(ticket!=gate.generation||paused||!visible||Main.foreground||menu!=null){
              busy=false;reset();return;
            }
            reader.scan(jpeg,options);
          });
        }catch(RuntimeException e){ui.post(()->{if(reader!=null)fail();});}
        finally{image.recycle();}
      });
      queued=true;
    }finally{if(!queued)image.recycle();discard();}
  }
  void poll(){
    if(!running||frames==null)return;
    PowerManager power=getSystemService(PowerManager.class);
    if(!Settings.canDrawOverlays(this)||!power.isInteractive()||
        getSystemService(KeyguardManager.class).isKeyguardLocked()||
        orientation!=getResources().getConfiguration().orientation){stopSelf();return;}
    long now=SystemClock.elapsedRealtime();
    if(busy&&now-started>65000){fail();return;}
    boolean hot=power.getCurrentThermalStatus()>=PowerManager.THERMAL_STATUS_MODERATE;
    int battery=getSystemService(BatteryManager.class).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
    delay=FrameGate.interval(mode,hot||power.isPowerSaveMode()||(battery>=0&&battery<16),lastJob);
    boolean idle=!visible||paused||Main.foreground||menu!=null||moving;
    ui.postDelayed(this::poll,idle?500:delay);
    if(!busy&&started>0&&now-started>(delay==900?20000:mode.equals("fast")?300000:180000)){
      reader.call("release()");started=0;
    }
    if(idle){
      if(!blocked){reset();blocked=true;}
      return;
    }
    blocked=false;
    if(now<settleUntil||layer.getWidth()==0)return;
    try{
      Image frame=frames.acquireLatestImage();
      if(frame!=null){
        try{
          Image.Plane plane=frame.getPlanes()[0];
          if(plane.getPixelStride()!=4){fail();return;}
          int count=original?0:layer.getChildCount();
          int[] masks=new int[(count+1)*4];
          mask(stop,masks,0);
          for(int i=0;i<count;i++)mask(layer.getChildAt(i),masks,4*(i+1));
          int action=gate.inspect(plane.getBuffer(),plane.getRowStride(),4,region(),masks,count>0,now);
          if(action==FrameGate.CLEAR){
            // The triggering frame includes our old overlay. Wait for a new
            // composition before retaining any pixels for recognition.
            reset();return;
          }
          if(action!=FrameGate.SAME){
            discard();
            if(action==FrameGate.CAPTURE){pending=frame;frame=null;}
            else layer.removeAllViews();
          }
        }finally{if(frame!=null)frame.close();}
      }
      if(!busy&&pending!=null&&gate.ready(now,delay))submit(now);
    }catch(Exception e){fail();}
  }
  public void onDestroy(){
    running=false;encoder.shutdown();if(registered)unregisterReceiver(screenOff);ui.removeCallbacksAndMessages(null);
    closeMenu();if(selector!=null&&selector.isAttachedToWindow())windows.removeView(selector);
    discard();gate.reset();if(display!=null)display.release();if(frames!=null)frames.close();frames=null;
    if(projection!=null)projection.stop();
    if(layer!=null&&layer.isAttachedToWindow())windows.removeView(layer);
    if(stop!=null&&stop.isAttachedToWindow())windows.removeView(stop);
    if(reader!=null)reader.close();reader=null;pending=null;super.onDestroy();
  }
}
