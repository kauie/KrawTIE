package io.github.kauie.krawtie;

import java.nio.ByteBuffer;
import java.util.Arrays;

// Compare sparse RGB samples against the last clean frame. Never OCR a frame
// that may contain our translated bubbles.
final class FrameGate {
  static final int SAME=0, WAIT=1, CLEAR=2, CAPTURE=3;
  private int[] reference=new int[0];
  private boolean valid,waiting;
  private long changed;
  int generation;
  boolean blank;

  static long interval(String mode, boolean limited, long job){
    if(limited || "eco".equals(mode))return 900;
    return "fast".equals(mode)?150:Math.min(650,350+job/12);
  }
  void reset(){
    valid=waiting=false;
    Arrays.fill(reference,0);
    generation++;
  }
  boolean ready(long now,long interval){return waiting && now-changed>=interval-10;}
  void submitted(){waiting=false;}

  // Bounds and masks are in capture pixels. Masks are flattened left/top/right/bottom tuples.
  int inspect(ByteBuffer buffer,int stride,int pixel,int[] bounds,int[] masks,
              boolean covered,long now){
    int left=bounds[0],top=bounds[1],right=bounds[2],bottom=bounds[3];
    int step=Math.max(3,Math.min(16,Math.min(right-left,bottom-top)/12));
    int size=((right-left+step-1)/step)*((bottom-top+step-1)/step);
    if(reference.length!=size){reference=new int[size];valid=false;}
    int i=0,differences=0,seen=0,bright=0;
    for(int y=top;y<bottom;y+=step){
      columns: for(int x=left;x<right;x+=step){
        int index=i++;
        for(int m=0;m<masks.length;m+=4){
          if(x>=masks[m]&&y>=masks[m+1]&&x<masks[m+2]&&y<masks[m+3])continue columns;
        }
        int pos=y*stride+x*pixel;
        int r=buffer.get(pos)&255,g=buffer.get(pos+1)&255,b=buffer.get(pos+2)&255;
        int rgb=(r<<16)|(g<<8)|b;
        int prev=reference[index];
        seen++;
        if(r+g+b>36)bright++;
        if(Math.abs(r-(prev>>16))+Math.abs(g-((prev>>8)&255))+Math.abs(b-(prev&255))>75)
          differences++;
        if(!covered)reference[index]=rgb;
      }
    }
    if(valid && differences<Math.max(2,seen/500))return SAME;
    if(covered){reset();return CLEAR;}
    blank=bright==0;
    valid=true;
    generation++;
    changed=now;
    waiting=!blank;
    return blank?WAIT:CAPTURE;
  }
}
