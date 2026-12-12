package io.github.kauie.krawtie;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import java.io.*;
import java.util.*;

// Keep only URI and region metadata. Decode the requested section on WebView's IO thread.
final class Chapter {
  static class Tile {
    final Uri uri;
    final Rect rect;
    final int sample;
    Tile(Uri u, Rect r,int s){uri=u;rect=r;sample=s;}
  }
  final List<Tile> tiles=new ArrayList<>();
  final ContentResolver resolver;
  Chapter(ContentResolver resolver,List<Uri> images)throws IOException{
    this.resolver=resolver;
    for(Uri u:images){
      if(u==null||!"content".equals(u.getScheme()))throw new IOException();
      BitmapFactory.Options info=new BitmapFactory.Options();
      info.inJustDecodeBounds=true;
      try(InputStream in=resolver.openInputStream(u)){BitmapFactory.decodeStream(in,null,info);}
      int width=info.outWidth,height=info.outHeight;
      if(width<=0||height<=0)throw new IOException();
      int sample=1;
      while(width/sample>1800)sample*=2;
      int step=1440*sample;
      for(int top=0;top<height;top+=step){
        if(tiles.size()>=1000)throw new IOException();
        int bottom=Math.min(height,top+1600*sample);
        tiles.add(new Tile(u,new Rect(0,top,width,bottom),sample));
        if(bottom==height)break;
      }
    }
  }
  synchronized InputStream open(int i)throws IOException{
    Tile t=tiles.get(i);
    try(InputStream in=resolver.openInputStream(t.uri)){
      BitmapRegionDecoder decoder=BitmapRegionDecoder.newInstance(in,false);
      try{
        BitmapFactory.Options o=new BitmapFactory.Options();o.inSampleSize=t.sample;
        Bitmap image=decoder.decodeRegion(t.rect,o);
        if(image==null)throw new IOException();
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        image.compress(Bitmap.CompressFormat.JPEG,95,out);
        image.recycle();
        return new ByteArrayInputStream(out.toByteArray());
      }finally{decoder.recycle();}
    }
  }
}
