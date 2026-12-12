package io.github.kauie.krawtie;
import android.content.Context;
import android.webkit.*;
import android.graphics.Bitmap;
import android.net.Uri;
import java.io.*;
import java.util.*;

final class Reader extends WebView {
  static final String ORIGIN="https://appassets.androidplatform.net";
  volatile byte[] image; volatile Chapter chapter;
  int serial;
  Reader(Context c, Object actions){
    super(c);
    getSettings().setJavaScriptEnabled(true);
    getSettings().setDomStorageEnabled(true);
    getSettings().setAllowFileAccess(false);
    getSettings().setAllowContentAccess(false);
    getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
    setWebViewClient(new WebViewClient(){
      public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){return true;}
      public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
        Uri uri=req.getUrl();
        String path=uri.getPath();
        try{
          if(!"https".equals(uri.getScheme())||!"appassets.androidplatform.net".equals(uri.getAuthority())||path==null||path.contains(".."))throw new IOException();
          String p=path.substring(1);
          String type=p.endsWith(".js")||p.endsWith(".mjs")?"application/javascript":p.endsWith(".wasm")?"application/wasm":p.endsWith(".css")?"text/css":p.endsWith(".html")?"text/html":p.endsWith(".jpg")?"image/jpeg":p.endsWith(".svg")?"image/svg+xml":"application/octet-stream";
          byte[] bytes=image;
          InputStream in=p.startsWith("tile/")?chapter.open(Integer.parseInt(p.substring(5,p.length()-4))):p.startsWith("shot/")&&bytes!=null?new ByteArrayInputStream(bytes):c.getAssets().open(p);
          return new WebResourceResponse(type,null,200,"OK",Collections.singletonMap("Cache-Control","no-store"),in);
        }catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,new ByteArrayInputStream(new byte[0]));}
      }
    });
    addJavascriptInterface(actions,"NativeReader");
    loadUrl(ORIGIN+"/index.html");
  }
  void call(String js){evaluateJavascript("window.Kraw && Kraw."+js,null);}
  void scan(Bitmap b, boolean live, String lang){
    ByteArrayOutputStream out=new ByteArrayOutputStream();
    b.compress(Bitmap.CompressFormat.JPEG,95,out);image=out.toByteArray();
    call("scan("+(++serial)+","+live+","+org.json.JSONObject.quote(lang)+")");
  }
  void close(){image=null;removeJavascriptInterface("NativeReader");destroy();}
}
