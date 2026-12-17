#pragma once
#include <algorithm>
#include <cmath>

namespace Night
{
struct Gun { int pellets, capacity; float speed, gravity, interval, spread, damage, reload; };
inline constexpr Gun Arsenal[] = {
    {1,36,4800,710,.096f,.009f,31,1.15f},
    {1,90,1450,-280,.055f,.065f,8,.95f},
    {12,2,5900,540,.36f,.092f,19,1.38f}
};
struct Loadout
{
    int slot=0;
    int rounds[3]={36,90,2};
    float wait=0, reload=0;
    void Select(int index) { if (index!=slot) { slot=index; reload=0; } }
    void Fill() { if (reload<=0 && rounds[slot]<Arsenal[slot].capacity) reload=Arsenal[slot].reload; }
    void Step(float dt) {
        wait=std::max(0.f,wait-dt);
        if (reload>0 && (reload-=dt)<=0) { reload=0; rounds[slot]=Arsenal[slot].capacity; }
    }
    int Fire() {
        if (wait>0 || reload>0) return 0;
        if (rounds[slot]==0) { Fill(); return 0; }
        --rounds[slot]; wait=Arsenal[slot].interval;
        return Arsenal[slot].pellets;
    }
};
struct Heat
{
    float life=100, burn=0;
    bool Hit(float amount,bool flame) {
        if (life<=0) return false;
        if (flame) burn=2.8f;
        life=std::max(0.f,life-amount);
        return life<=0;
    }
    bool Step(float dt) {
        float elapsed=std::min(dt,burn);
        burn-=elapsed;
        return Hit(elapsed*13,false);
    }
};
inline float Fall(float velocity,float gravity,float dt) { return velocity*dt-gravity*dt*dt*.5f; }
inline float Blast(float cm) { return 185.f*std::clamp(1-cm/560.f,0.f,1.f); }
inline int WaveSize(int wave) { return wave==3?5:3+wave; }
}
