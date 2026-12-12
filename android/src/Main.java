package io.github.kauie.krawtie;
import android.app.*;import java.util.*;import android.webkit.*;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.media.projection.MediaProjectionManager;
import android.view.*;
import android.widget.Toast;
public final class Main extends Activity {
  Reader view;
  String lang="auto";
  boolean ready;
  static volatile boolean foreground;
  public void onPause(){foreground=false;super.onPause();}
  public void onCreate(Bundle b){
    super.onCreate(b);
    view=new Reader(this,new Actions());
    setContentView(view);
    view.setWebChromeClient(new WebChromeClient(){
      public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
        if(files!=null)files.onReceiveValue(null);files=cb;
        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE),4);return true;
      }
    });
    view.setOnApplyWindowInsetsListener((v,i)->{
      v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;
    });
  }
  void refresh(){if(ready)view.call("liveState("+Build.VERSION.SDK_INT+","+Live.running+")");}
  public void onResume(){super.onResume();foreground=true;refresh();}
  ValueCallback<Uri[]> files;
  int generation;
  void read(List<Uri> images){
    if(images==null||images.isEmpty())return;
    int id=++generation;
    view.call("tell('Opening images…')");
    new Thread(()->{
      try{
        Chapter ch=new Chapter(getContentResolver(),images);
        runOnUiThread(()->{if(id!=generation||isDestroyed())return;view.chapter=ch;view.call("chapter("+ch.tiles.size()+")");});
      }catch(Exception e){runOnUiThread(()->{if(!isDestroyed())view.call("tell('Choose readable images, up to 1,000 sections per chapter.')");});}
    }).start();
  }
  public boolean dispatchKeyEvent(KeyEvent e){
    int code=e.getKeyCode();
    if(view!=null&&view.chapter!=null&&(code==KeyEvent.KEYCODE_VOLUME_UP||code==KeyEvent.KEYCODE_VOLUME_DOWN)&&getPreferences(0).getBoolean("volume",false)){
      if(e.getAction()==KeyEvent.ACTION_DOWN)view.call("move("+(code==KeyEvent.KEYCODE_VOLUME_UP?-1:1)+")");
      return true;
    }return super.dispatchKeyEvent(e);
  }
  public final class Actions {
    @JavascriptInterface public void ready(){runOnUiThread(()->{
      ready=true;refresh();
      if(Intent.ACTION_SEND.equals(getIntent().getAction()))read(Collections.singletonList((Uri)getIntent().getParcelableExtra(Intent.EXTRA_STREAM)));
      if(Intent.ACTION_SEND_MULTIPLE.equals(getIntent().getAction()))read(getIntent().getParcelableArrayListExtra(Intent.EXTRA_STREAM));
    });}
    @JavascriptInterface public void choose(){runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE),1));}
    @JavascriptInterface public void done(){view.chapter=null;}
    @JavascriptInterface public void volume(boolean v){getPreferences(0).edit().putBoolean("volume",v).apply();}
    @JavascriptInterface public void issue(){runOnUiThread(()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/kauie/KrawTIE/issues/new")));}catch(Exception ignored){}});}
    @JavascriptInterface public void profile(){runOnUiThread(()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/kauie")));}catch(Exception ignored){}});}
    @JavascriptInterface public void start(String source){runOnUiThread(()->{
      if(Live.running)return;
      lang=source;
      if(!Settings.canDrawOverlays(Main.this)){
        new AlertDialog.Builder(Main.this).setTitle("Show translations over other apps?")
        .setMessage("Allow KrawTIE to display translated dialogue and the floating K button. Return here to start screen sharing.")
        .setNegativeButton("Cancel",null).setPositiveButton("Open settings",(d,w)->startActivityForResult(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())),2)).show();
      }else project();
    });}
    @JavascriptInterface public void stop(){runOnUiThread(()->{stopService(new Intent(Main.this,Live.class));view.postDelayed(Main.this::refresh,400);});}
  }
  void project(){
    if(Build.VERSION.SDK_INT>=33 && !getPreferences(0).getBoolean("askedNotifications",false)
        && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=0){
      getPreferences(0).edit().putBoolean("askedNotifications",true).apply();
      requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},5);
      return;
    }
    confirmSharing();
  }
  public void onRequestPermissionsResult(int code,String[] names,int[] results){
    super.onRequestPermissionsResult(code,names,results);
    if(code==5)confirmSharing();
  }
  void confirmSharing(){
    if(Build.VERSION.SDK_INT>=34){share();return;}
    new AlertDialog.Builder(this).setTitle("Share your entire screen?")
      .setMessage("Android shares every visible app and notification. KrawTIE reads the screen offline. Stop sharing with the floating K before opening private content. Pausing translation keeps screen sharing active.")
      .setNegativeButton("Cancel",null).setPositiveButton("Continue",(d,w)->share()).show();
  }
  void share(){startActivityForResult(getSystemService(MediaProjectionManager.class).createScreenCaptureIntent(),3);}
  protected void onActivityResult(int code,int result,Intent data){
    super.onActivityResult(code,result,data);
    if(code==2){
      if(Settings.canDrawOverlays(this))project();
      else Toast.makeText(this,"Allow display over other apps to use live translation.",Toast.LENGTH_LONG).show();
      return;
    }
    if(code==4&&files!=null){files.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));files=null;return;}
    if(result!=RESULT_OK||data==null)return;
    if(code==1){
      List<Uri> images=new ArrayList<>();ClipData items=data.getClipData();
      if(items==null)images.add(data.getData());else for(int i=0;i<items.getItemCount();i++)images.add(items.getItemAt(i).getUri());
      read(images);
    }
    if(code==3){
      startForegroundService(new Intent(this,Live.class).putExtra("grant",data).putExtra("lang",lang));
      view.postDelayed(this::refresh,600);
    }
  }
  public void onDestroy(){ready=false;((ViewGroup)view.getParent()).removeView(view);view.close();super.onDestroy();}
}
