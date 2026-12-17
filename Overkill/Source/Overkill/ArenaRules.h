#pragma once
#include <algorithm>
#include <cmath>

namespace Night
{
enum Weapon { Kinetic, Inferno, Breach, Prism, Frag, Hailstorm, Tripwire, Longbow, Arc, Frost, Reaper, Wasp, Blackout, Singularity, Razor, Needle, Cyclone, Hellfire, Trident, Judgement, Count };
struct Gun { int pellets, capacity; float speed, gravity, interval, spread, damage, reload; int color; float kick, pitch; };
inline constexpr Gun Arsenal[] = {
    {1,36,4800,710,0.089f,0.009f,36,1.1f,0x19EFF5,0.37f,173}, // Kinetic
    {1,90,1610,-280,0.052f,0.09f,13,1,0xFF7419,0.12f,117}, // Inferno
    {12,2,5900,540,0.34f,0.092f,21,1.28f,0xFF3355,1,73}, // Breach
    {1,80,0,0,0.058f,0,19,1,0xFF164D,0.07f,920}, // Prism
    {1,4,1320,1050,0.57f,0.01f,190,1.5f,0xFFBF27,0.48f,125}, // Frag
    {1,3,1790,1470,0.88f,0.005f,310,1.7f,0xFF4922,1,57}, // Hailstorm
    {1,5,1680,740,0.38f,0,235,1.45f,0xFEDD31,0.24f,372}, // Tripwire
    {1,4,0,0,0.82f,0,210,1.55f,0x91EFFF,0.84f,218}, // Longbow
    {1,12,0,0,0.36f,0,57,1.3f,0x9655FF,0.29f,540}, // Arc
    {1,24,3500,100,0.16f,0.017f,17,1.18f,0x57BCFE,0.22f,391}, // Frost
    {1,10,3800,290,0.31f,0.008f,50,1.3f,0xFA206A,0.46f,136}, // Reaper
    {1,5,2080,0,0.58f,0.018f,164,1.8f,0xFF8A28,0.69f,91}, // Wasp
    {1,3,2560,550,0.56f,0,31,1.35f,0x22FFAF,0.35f,358}, // Blackout
    {1,3,1900,60,0.85f,0,66,1.65f,0xB814FF,0.61f,64}, // Singularity
    {1,9,4440,0,0.24f,0.012f,72,1.1f,0xCAFF24,0.33f,306}, // Razor
    {1,8,0,0,0.43f,0,65,1.03f,0x74FFBE,0.31f,402}, // Needle
    {1,130,6200,310,0.045f,0.045f,27,2.2f,0xF7B54C,0.21f,108}, // Cyclone
    {8,6,3550,490,0.48f,0.123f,17,1.45f,0xFF4B0D,0.8f,84}, // Hellfire
    {3,18,5650,130,0.23f,0,42,1.27f,0x23AAFF,0.39f,259}, // Trident
    {1,1,3100,195,1,0.002f,530,2.35f,0xFF2244,1.25f,44}, // Judgement
};
static_assert(sizeof(Arsenal)/sizeof(Gun)==Count);
inline int Cycle(int index,int step) { return (index+Count+step)%Count; }
inline float LeanInput(bool left,bool right){ return float(right)-float(left); }
inline float PitchInput(float y,float scale,bool invert){ return y*scale*(invert?-1.f:1.f); }
inline float Radius(int w){
    switch(w){
        case Frag: return 490;
        case Hailstorm: return 675;
        case Tripwire: return 430;
        case Wasp: return 345;
        case Blackout: return 810;
        case Singularity: return 920;
        case Judgement: return 840;
        default: return 0;
    }
}
inline float Splash(int w,float distance){
    float radius=Radius(w);
    return radius>0 ? Arsenal[w].damage*std::clamp(1-distance/radius,0.f,1.f) : 0;
}
inline int Limb(int id) {
    if(id==17) return 3;
    if(id<4 || id>15) return -1;
    return (id-4)/3;
}
struct Loadout
{
    int slot=0;
    int rounds[Count]{};
    Loadout(){ for(int i=0;i<Count;i++) rounds[i]=Arsenal[i].capacity; }
    float wait=0, reload=0;
    void Select(int index) { if (index>=0 && index<Count && index!=slot) { slot=index; reload=0; } }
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
