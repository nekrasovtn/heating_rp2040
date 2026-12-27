// Copyright (c) 2026 nekrasovtn. See LICENSE and NOTICE.
#pragma once
#include <algorithm>
#include <array>
#include <cstdint>
#include <mutex>

// Monotonic microseconds. The render loop is the only producer. A GUI timer
// reads a small snapshot instead of queuing a JS handler for every swap.
class FrameTime {
public:
    using Time = std::int64_t;
    using Parts = std::array<Time,6>;
    struct Sample {
        int fps = 0, scrollFps = 0;
        Time gap = 0, scrollGap = 0;
        Parts longest{},mean{};
        int intervals=0, gapSwaps=0;
        Time slowOutput=0, meanOutput=0;
        bool averaged=false;
        bool complete = false, windowOnly = false;
    };

    // A fresh physical press separates swipes even during the idle timeout.
    void press() {
        std::lock_guard<std::mutex> guard(lock);
        if (moved) finish();
    }

    // Includes intervening window frames where the document did not move.
    void swap(Time sync, Time enter, Time leave, Time pass, Time rendered, Time now, int y) {
        std::lock_guard<std::mutex> guard(lock);
        if (!last || now-last>1600000) {
            start=now;
            peak=count=0;
            sample.fps=sample.gap=0;
        } else {
            peak=std::max(peak,now-last);
            ++count;
            if (now-start>=1000000) {
                sample.fps=rate(count,now-start);
                sample.gap=peak;
                start=now;
                peak=count=0;
            }
        }
        if (moved && now-moved>800000) finish();
        // Retain a short, in-memory history of timings only, without positions.
        // Software backends can omit the render pass signal.
        const bool ok=last && last<=sync && sync<=enter && enter<=leave && leave<=pass && pass<=rendered && rendered<=now;
        const Parts parts{sync-last,enter-sync,leave-enter,pass-leave,rendered-pass,now-rendered};
        history[cursor]={now,parts,ok};
        cursor=(cursor+1)%history.size();
        if (moved) {
            ++spanSwaps;
            spanOutput=std::max(spanOutput,parts[5]);
            valid=valid && ok;
            for (unsigned i=0;i<span.size();++i) span[i]+=parts[i];
        }
        if (last && y!=position) {
            if (!moved) first=now;
            else {
                ++moves;
                swaps+=spanSwaps;
                if (valid) accumulate(total,span);
                else allValid=false;
                if (now-moved>worst) {
                    worst=now-moved;
                    longest=span;
                    gapSwaps=spanSwaps;
                    slowOutput=spanOutput;
                    complete=valid;
                }
            }
            moved=now;
            span={};
            spanSwaps=0;
            spanOutput=0;
            valid=true;
        }
        position=y;
        last=now;
    }

    // Compositor-only scrolls can leave Qt's scrollPosition at zero.
    // Approximate the gesture interval from two page timestamps. Count only
    // window swaps in this interval, never present these as document frames.
    void windowGesture(Time from, Time until) {
        std::lock_guard<std::mutex> guard(lock);
        if (until-from<180000 || lastSwipe>=from || moved>=from) return;
        Time firstSwap=0,previous=0,maxGap=0;
        int intervals=0;
        Entry slowest{};
        Parts sum{};
        bool all=true;
        for (auto i=cursor;;) {
            const auto &entry=history[i];
            if (entry.at && entry.at>=from && entry.at<=until) {
                if (!previous) firstSwap=entry.at;
                else {
                    ++intervals;
                    if (entry.ok) accumulate(sum,entry.parts);
                    else all=false;
                    if (entry.at-previous>maxGap) {
                        maxGap=entry.at-previous;
                        slowest=entry;
                    }
                }
                previous=entry.at;
            }
            i=(i+1)%history.size();
            if (i==cursor) break;
        }
        if (intervals<2 || previous<=firstSwap) return;
        lastSwipe=until;
        sample.windowOnly=true;
        sample.scrollFps=rate(intervals,previous-firstSwap);
        sample.scrollGap=maxGap;
        sample.complete=slowest.ok;
        sample.longest=slowest.parts;
        sample.gapSwaps=1;
        sample.slowOutput=slowest.parts[5];
        sample.meanOutput=sum[5]/intervals;
        average(sum,intervals,all);
    }

    Sample read(Time now) {
        std::lock_guard<std::mutex> guard(lock);
        if (moved && now-moved>800000) finish();
        if (now-last>1600000) sample.fps=sample.gap=0;
        return sample;
    }
private:
    static int rate(int n, Time elapsed) {return int((1000000LL*n+elapsed/2)/elapsed);}
    static void accumulate(Parts &sum, const Parts &parts) {
        for (unsigned i=0;i<sum.size();++i) sum[i]+=parts[i];
    }
    void average(const Parts &sum, int n, bool ok) {
        sample.intervals=n;
        sample.averaged=ok;
        if (ok) for (unsigned i=0;i<sum.size();++i) sample.mean[i]=sum[i]/n;
    }
    void finish() {
        if (moves>=2 && moved-first>=180000 && moved>lastSwipe) {
            lastSwipe=moved;
            sample.windowOnly=false;
            sample.scrollFps=rate(moves,moved-first);
            sample.scrollGap=worst;
            sample.longest=longest;
            sample.gapSwaps=gapSwaps;
            sample.slowOutput=slowOutput;
            sample.meanOutput=total[5]/swaps;
            average(total,moves,allValid);
            sample.complete=complete;
        }
        total={};
        allValid=true;
        moved=first=worst=moves=swaps=0;
    }
    struct Entry { Time at; Parts parts; bool ok; };
    std::array<Entry,768> history{};
    std::size_t cursor=0;
    Time lastSwipe=0;
    std::mutex lock;
    Sample sample;
    Time last=0,start=0,peak=0,first=0,moved=0,worst=0;
    int count=0,moves=0,position=0;
    int swaps=0,spanSwaps=0,gapSwaps=0;
    Time spanOutput=0,slowOutput=0;
    Parts span{},longest{},total{};
    bool valid=true,complete=false,allValid=true;
};
