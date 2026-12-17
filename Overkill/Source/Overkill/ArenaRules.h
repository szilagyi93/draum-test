#pragma once
#include <algorithm>
#include <cmath>
#include <vector>

namespace Night
{
enum Weapon { Kinetic, Inferno, Breach, Prism, Frag, Hailstorm, Tripwire, Longbow, Arc, Frost, Reaper, Wasp, Blackout, Singularity, Razor, Needle, Cyclone, Hellfire, Trident, Judgement, Sidearm, Count };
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
    {1,8,14500,980,.172f,.004f,56,1.08f,0xFFC677,.65f,95}, // service pistol
};
static_assert(sizeof(Arsenal)/sizeof(Gun)==Count);
inline int Cycle(int index,int step) { return (index+Sidearm+step)%Sidearm; }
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
inline int Sector(double x){ return x<2100?0:x<6500?1:x<9600?2:3; }
struct Injury {
    float health[4]={35,28,35,28};
    bool strike(int index,float damage){
        if(index<0 || index>3 || health[index]<=0) return false;
        health[index]=std::max(0.f,health[index]-damage);
        return health[index]==0;
    }
    int legs() const { return (health[0]>0)+(health[2]>0); }
    int arms() const { return (health[1]>0)+(health[3]>0); }
    bool neutral() const { return !arms() || (!legs() && !health[3]); }
};
struct Armour {
    float hull=1400, tracks=180, turret=260, jam=0;
    bool hit(int region,float amount){
        if(hull<=0) return false;
        if(region==1) tracks=std::max(0.f,tracks-amount);
        if(region==2 && turret>0){
            turret=std::max(0.f,turret-amount);
            if(turret==0) jam=7;
        }
        hull=std::max(0.f,hull-amount*(region==3?2.75f:.65f));
        return hull<=0;
    }
};
inline bool detectable(bool dark,bool flashlight,bool shooting,double distance){
    return !dark || flashlight || shooting || distance<365;
}
inline float bladeDamage(float base,float tag){ return tag>0 ? base*2.6f : base; }
inline int glowCell(double cm){ return int(std::floor(cm/54.)); }
struct Rhythm {
    int streak=0;
    float window=0, surge=0;
    void tick(float dt){
        window=std::max(0.f,window-dt);
        surge=std::max(0.f,surge-dt);
        if(window==0) streak=0;
    }
    bool connect(){
        window=4.25f;
        if(++streak<3) return false;
        streak=0; surge=5; return true;
    }
};
struct Tactics {
    float unseen=20, dodge=0, recovery=0, replan=0, commit=0;
    int side=1;
    void tick(float dt,bool visible){
        unseen=visible?0.f:unseen+dt;
        dodge-=dt; recovery-=dt; replan-=dt; commit-=dt;
    }
    bool evade(bool threatened,bool mobile){
        if(!threatened || !mobile || recovery>0) return false;
        dodge=.32f; recovery=2.25f; side=-side;
        return true;
    }
    bool suppress(bool ranged,bool recentBurst) const {
        return ranged && recentBurst && unseen>0 && unseen<.68f;
    }
    bool searching() const { return unseen>1.3f; }
};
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

// Centimetres. Each lane includes both ends of a ramp and the floor beneath it.
struct District {
    static constexpr int width=144, depth=57, plane=width*depth, cells=3*plane;
    static constexpr int missing=-2000;
    struct Tile { int z=missing, distance=-1, next=-1; bool occupied=false; };
    std::vector<Tile> tiles=std::vector<Tile>(cells);
    std::vector<int> queue=std::vector<int>(cells);
    static int x(int i){ return (i%width-19)*100; }
    static int y(int i){ return ((i%plane)/width-28)*100; }
    static int ground(int a,int b,int tier){
        int side=std::abs(b);
        if(a<=6500 && side>1400) return missing;
        if(a>6400){
            if(tier==0){
                if(side>=2100 && side<=2600 && a>=7400 && a<8100) return missing;
                return 0;
            }
            if(tier==1){
                if(side>=2200 && side<=2500 && a>=7400 && a<8600) return (a-7400)/3;
                if((side>=2100 && a>=8600 && a<=12100) || (a>=11600 && a<=12100)) return 400;
            }
            return missing;
        }
        if(tier==0){
            if(side>=1000 && side<=1400 && a>=-1700 && a<-1000) return missing;
            return 0;
        }
        if(tier==1){
            if(side>=1000 && side<=1300 && a>=-1600 && a<=-600) return (a+1600)*2/5;
            if((side>=900 && a>=-500 && a<=3100) || (a>=1600 && a<=1900)) return 400;
            return missing;
        }
        if(side>=1000 && side<=1300 && a>=3100 && a<4300) return 400+(a-3100)/3;
        if(a>=4300 && a<=6300 && (side>=900 || a>=5700)) return 800;
        return missing;
    }
    District(){
        for(int i=0;i<cells;i++) tiles[i].z=ground(x(i),y(i),i/plane);
    }
    int nearest(float px,float py,float pz,bool reachable=false) const {
        int result=-1;
        float best=1.e10f;
        int cx=std::clamp(int(std::round(px/100))+19,0,width-1);
        int cy=std::clamp(int(std::round(py/100))+28,0,depth-1);
        for(int j=std::max(0,cy-4);j<=std::min(depth-1,cy+4);j++)
        for(int k=std::max(0,cx-4);k<=std::min(width-1,cx+4);k++)
        for(int i=j*width+k;i<cells;i+=plane){
            const auto& t=tiles[i];
            if(t.z==missing || t.occupied || (reachable && t.distance<0)) continue;
            float dx=x(i)-px,dy=y(i)-py,dz=t.z-pz;
            float cost=dx*dx+dy*dy+dz*dz*2;
            if(cost<best){ best=cost; result=i; }
        }
        return result;
    }
    void route(int goal){
        for(auto& t:tiles){ t.distance=-1; t.next=-1; }
        if(goal<0 || goal>=cells || tiles[goal].occupied || tiles[goal].z==missing) return;
        int head=0,tail=0;
        queue[tail++]=goal;
        tiles[goal].distance=0;
        while(head<tail){
            int i=queue[head++];
            for(int step:{-1,1,-width,width}){
                int column=i%plane+step;
                if(column<0 || column>=plane || std::abs(x(i)-x(column))>100) continue;
                for(int n=column;n<cells;n+=plane){
                    auto& t=tiles[n];
                    if(t.occupied || t.distance>=0 || std::abs(t.z-tiles[i].z)>50) continue;
                    t.distance=tiles[i].distance+1; t.next=i;
                    queue[tail++]=n;
                }
            }
        }
    }
};
inline constexpr int Waves=5;
inline int WaveSize(int wave) { return 4+wave; }
inline int Pigment(int remaining){
    constexpr int dyes[]={0x1BFCF1,0xFF218D,0xCCFF15,0xFF8F12};
    return dyes[(remaining/3)%4];
}
inline int MenuHit(float x,float y){
    int column=x>=.51f && x<.89f?1:x>=.10f && x<.48f?0:-1;
    if(column<0 || y<.173f || y>=.823f) return -1;
    return column*10+int((y-.173f)/.065f);
}
inline float Slider(int row,float x){
    float t=std::clamp((x-.30f)/.16f,0.f,1.f);
    return std::round((.1f+t*(row?1.4f:3.9f))*100.f)/100.f;
}
inline float InitialSensitivity(float saved,bool migrated){
    return !migrated && std::abs(saved-1.f)<.001f?1.8f:std::clamp(saved,.1f,4.f);
}

struct Turf {
    int ally=-1;
    float radio=0, heat[3]={}, betrayal=0;
    void tick(float dt){
        radio=std::max(0.f,radio-dt);
        betrayal=std::max(0.f,betrayal-dt);
        for(float& h:heat) h=std::max(0.f,h-dt);
    }
    bool tune(){
        if(radio>0) return false;
        ally=ally==1?-1:ally+1;
        if(ally>=0) heat[ally]=0;
        radio=8;
        return true;
    }
    void provoke(int gang){
        if(ally==gang){ ally=-1; radio=12; betrayal=3; }
        heat[gang]=12;
    }
    bool hunts(int gang,double distance) const {
        return ally!=gang && distance<(heat[gang]>0?3200:ally>=0?2300:900);
    }
    int arrivals(int active) const { return active<=10?2:0; }
};
struct Mortar {
    float rest=5, fuse=0, exposed=0;
    bool tick(float dt,bool seen){
        rest=std::max(0.f,rest-dt);
        exposed=seen?exposed+dt:0;
        if(fuse<=0) return false;
        fuse=std::max(0.f,fuse-dt);
        return fuse==0;
    }
    bool lock(){
        if(rest>0 || exposed<2) return false;
        fuse=1.65f; rest=9; exposed=0;
        return true;
    }
};

struct Windup {
    float remaining=0, rest=0;
    bool step(float dt,bool ready,bool charge){
        rest=std::max(0.f,rest-dt);
        if(!ready){
            if(remaining>0) rest=.85f;
            remaining=0;
            return false;
        }
        if(rest>0) return false;
        if(remaining<=0){ remaining=charge?.47f:1.04f; return false; }
        remaining=std::max(0.f,remaining-dt);
        if(remaining>0) return false;
        rest=charge?3.2f:2.8f;
        return true;
    }
};
struct Courier {
    float downtime=0;
    int armour=2;
    bool hit(float damage){
        if(downtime>0 || damage<=0) return false;
        armour-=damage>=65?2:1;
        if(armour>0) return false;
        downtime=18;
        return true;
    }
    void tick(float dt){
        if(downtime<=0) return;
        downtime=std::max(0.f,downtime-dt);
        if(downtime==0) armour=2;
    }
};

struct Watch {
    float alarm=0, response=0, quiet=0;
    bool called=false;
    void report(){
        if(quiet<=0 && !called){ response=4; called=true; }
        alarm=12;
    }
    bool step(float dt){
        alarm=std::max(0.f,alarm-dt);
        quiet=std::max(0.f,quiet-dt);
        if(!called) return false;
        response=std::max(0.f,response-dt);
        if(response>0) return false;
        called=false; quiet=24;
        return true;
    }
};
}
