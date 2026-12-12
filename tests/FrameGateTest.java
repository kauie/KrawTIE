package io.github.kauie.krawtie;

import java.nio.ByteBuffer;

public final class FrameGateTest {
  static void check(boolean result){if(!result)throw new AssertionError();}
  public static void main(String[] args){
    FrameGate g=new FrameGate();
    int[] area={0,0,240,240},empty={},mask={0,0,120,120};
    int stride=1024;
    ByteBuffer frame=ByteBuffer.allocate(stride*240);
    check(g.inspect(frame,stride,4,area,empty,false,0)==FrameGate.WAIT);
    check(!g.ready(500,150));
    for(int y=0;y<240;y++)for(int x=0;x<240;x++)frame.putInt(y*stride+x*4,-1);
    check(g.inspect(frame,stride,4,area,empty,false,100)==FrameGate.CAPTURE);
    check(!g.ready(200,150));
    int before=g.generation;
    for(int y=120;y<240;y++)for(int x=0;x<240;x++)frame.putInt(y*stride+x*4,0);
    check(g.inspect(frame,stride,4,area,empty,false,210)==FrameGate.CAPTURE);
    check(before!=g.generation && !g.ready(300,150) && g.ready(360,150));
    g.submitted();
    check(!g.ready(900,150));
    check(g.inspect(frame,stride,4,area,empty,false,400)==FrameGate.SAME);
    for(int y=0;y<120;y++)for(int x=0;x<120;x++)frame.putInt(y*stride+x*4,0);
    check(g.inspect(frame,stride,4,area,mask,true,500)==FrameGate.SAME);
    for(int y=120;y<240;y++)for(int x=120;x<240;x++)frame.putInt(y*stride+x*4,-1);
    check(g.inspect(frame,stride,4,area,mask,true,600)==FrameGate.CLEAR);
    check(!g.ready(900,150));
    check(g.inspect(frame,stride,4,area,empty,false,950)==FrameGate.CAPTURE);
    g.reset();
    int[] crop={120,120,240,240};
    check(g.inspect(frame,stride,4,crop,empty,false,1000)==FrameGate.CAPTURE);
    frame.putInt(0,-1);
    check(g.inspect(frame,stride,4,crop,empty,false,1200)==FrameGate.SAME);
    check(FrameGate.interval("fast",false,0)==150);
    check(FrameGate.interval("fast",true,0)==900);
    check(FrameGate.interval("adaptive",false,5000)==650);
    check(FrameGate.interval("eco",false,0)==900);
    System.out.println("Frame selection, scroll debounce, invalidation, masking, crop and throttling passed");
  }
}
