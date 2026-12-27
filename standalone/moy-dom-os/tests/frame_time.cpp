#include "../app/frame_time.h"
#include <cassert>

int main() {
    FrameTime frames;
    constexpr auto start=1000000LL;
    for (int i=0;i<=30;++i) {
        const auto now=start+(i*1000000LL+15)/30;
        frames.swap(now-8000,now-7000,now-5000,now-3000,now-1000,now,0);
    }
    const auto normal=frames.read(start+1000000);
    assert(normal.fps==30 && normal.gap==33334 && normal.scrollFps==0);
    // Two window swaps per scroll step. The longest interval must include
    // allocations of time to both frames, not just the final one.
    for (int i=1;i<=8;++i) {
        const auto now=start+1000000+i*50000;
        frames.swap(now-40000,now-38000,now-31000,now-30000,now-20000,now,i/2);
    }
    const auto result=frames.read(start+2400000);
    assert(result.scrollFps==10 && result.scrollGap==100000 && result.complete);
    assert((result.longest==FrameTime::Parts{20000,4000,14000,2000,20000,40000}));
    assert(result.averaged && result.intervals==3 && result.mean==result.longest);
    assert(frames.read(start+3100000).fps==0);
    frames.windowGesture(start+1050000,start+1400000);
    assert(!frames.read(start+3150000).windowOnly);

    // The page can scroll without Qt ever changing scrollPosition.
    FrameTime fixed;
    for(int i=1;i<=950;++i) {
        const auto now=start+i*50000;
        fixed.swap(now-40000,now-38000,now-31000,now-30000,now-20000,now,0);
    }
    fixed.windowGesture(start+940*50000,start+950*50000);
    const auto window=fixed.read(start+951*50000);
    assert(window.windowOnly && window.scrollFps==20 && window.scrollGap==50000);
    assert((window.longest==FrameTime::Parts{10000,2000,7000,1000,10000,20000}));

    assert(window.averaged && window.intervals==10 && window.mean==window.longest);
    FrameTime varied;
    for (int i=0;i<=6;++i) {
        const auto now=start+i*50000;
        const auto web=i==4 ? 30000 : 5000;
        varied.swap(now-44000,now-42000,now-42000+web,now-11000,now-8000,now,i);
    }
    const auto v=varied.read(start+1500000);
    assert(v.averaged && v.intervals==5 && v.mean[2]==10000 && v.mean[1]==2000);

    // A renderer without pass markers must not report invented stage times.
    for(int i=1;i<=4;++i) {
        const auto now=start+3200000+i*100000;
        frames.swap(now-5000,0,0,0,now-1000,now,20+i);
    }
    const auto missing=frames.read(start+4600000);
    assert(!missing.averaged && !missing.complete && missing.scrollFps==10);

    // Switching policies never carries an old result or a delayed gesture
    // over to the next sample. The two submission phases still sum to output.
    FrameTime toggle;
    for (int i=0;i<24;++i) {
        const auto now=start+i*50000;
        toggle.swap(now-44000,now-43000,now-39000,now-35000,now-25000,now,i/2,
                    i>=8 && i<16 ? now-21000 : 0);
        if (i==8 || i==16) {
            toggle.windowGesture(start,now);
            assert(toggle.read(now).scrollFps==0);
        }
        if (i==7 || i==15 || i==23) {
            auto sample=toggle.read(now+900000);
            assert(sample.averaged && sample.early==(i==15) && sample.scrollFps==10);
            assert(sample.mean[5]==50000 && sample.mean[6]==(i==15 ? 8000 : 0));
        }
    }
}
