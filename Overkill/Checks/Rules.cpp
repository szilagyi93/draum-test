#include "../Source/Overkill/ArenaRules.h"
#include "../Source/Overkill/ZeroModels.h"
#include <cassert>
#include <cstdio>
int main() {
    Night::Loadout gear;
    for (int slot=0;slot<Night::Count;slot++) {
        gear.Select(slot);
        auto def=Night::Arsenal[slot];
        for (int i=0;i<def.capacity;i++) {
            assert(gear.Fire()==def.pellets);
            assert(!gear.Fire());
            gear.Step(def.interval+.001f);
        }
        assert(!gear.Fire() && gear.reload>0);
        gear.Step(def.reload+.01f);
        assert(gear.rounds[slot]==def.capacity);
    }
    Night::Heat tank{60};
    assert(!tank.Hit(32,true));
    assert(!tank.Step(1));
    assert(tank.Step(1.4f));
    assert(!tank.Hit(50,false));
    assert(Night::Blast(100)>100 && Night::Blast(570)==0);
    assert(Night::Fall(0,710,.5f)<-88 && Night::Fall(0,-280,.5f)>0);
    gear.Select(2);
    assert(gear.Fire()==12);
    gear.Fill();
    gear.Select(0);
    gear.Step(2);
    assert(gear.rounds[2]==1 && gear.reload==0);
    Night::Heat target{100};
    target.Hit(8,true);
    target.Step(10);
    assert(std::abs(target.life-55.6f)<0.001f);
    int total=0;
    for(int w=1;w<=Night::Waves;w++) total+=Night::WaveSize(w);
    assert(total==35);
    Night::District map;
    int start=map.nearest(-1700,0,0), top=map.nearest(6000,0,800);
    assert(start>=0 && top>=0 && map.tiles[top].z==800);
    int basin=map.nearest(11800,0,400);
    assert(basin>=0 && map.tiles[basin].z==400);
    map.route(basin);
    assert(map.tiles[start].distance>130 && map.tiles[top].distance>0);
    map.route(start);
    assert(map.tiles[basin].distance>130);
    for(int pass=0;pass<2;pass++){
        map.route(top);
        int i=start;
        assert(map.tiles[i].distance>75);
        int steps=0;
        while(i!=top){
            int n=map.tiles[i].next;
            assert(n>=0 && std::abs(map.tiles[i].z-map.tiles[n].z)<=50);
            assert(map.tiles[n].distance+1==map.tiles[i].distance);
            i=n;
            assert(++steps<Night::District::cells);
        }
        std::swap(start,top);
    }
    for(int i=0;i<Night::District::cells;i++)
        if(map.x(i)==3500 && map.tiles[i].z>0 && map.y(i)<0) map.tiles[i].occupied=true;
    map.route(top);
    assert(map.tiles[start].distance>0);
    for(auto& cell:map.tiles) if(cell.z>500 && cell.z<600) cell.occupied=true;
    map.route(top);
    assert(map.tiles[start].distance==-1);
    assert(Night::MenuHit(.32f,.18f)==0 && Night::MenuHit(.55f,.78f)==19);
    assert(Night::MenuHit(.491f,.18f)==-1 && Night::MenuHit(.32f,.86f)==-1);
    assert(Night::Slider(0,.3f)==.1f && Night::Slider(0,.47f)==4.f);
    assert(Night::InitialSensitivity(1,false)==1.8f && Night::InitialSensitivity(1,true)==1);
    assert(Night::InitialSensitivity(.74f,false)==.74f);
    assert(Night::Count==21 && Night::Cycle(19,1)==0 && Night::Cycle(0,-1)==19);
    assert(Night::PitchInput(2,.5f,false)==1 && Night::PitchInput(2,.5f,true)==-1);
    assert(Night::Limb(17)==3 && Night::Limb(5)==0 && Night::Limb(9)==1 && Night::Limb(16)==-1);
    for(int w=0;w<Night::Count;w++){
        assert(Night::Arsenal[w].damage>0);
        if(Night::Radius(w)>0) {
            assert(Night::Splash(w,0)==Night::Arsenal[w].damage);
            assert(Night::Splash(w,Night::Radius(w))==0);
        }
    }
    assert(Night::LeanInput(true,false)==-1 && Night::LeanInput(false,true)==1);
    assert(Night::LeanInput(false,false)==0 && Night::LeanInput(true,true)==0);
    assert(Night::Pigment(35)==Night::Pigment(33) && Night::Pigment(33)!=Night::Pigment(32));
    Night::Heat body{70};
    Night::Injury injuries;
    assert(injuries.strike(0,56) && injuries.legs()==1);
    assert(!injuries.strike(0,99));
    assert(injuries.strike(2,56) && injuries.legs()==0 && !injuries.neutral());
    assert(injuries.strike(1,56) && injuries.arms()==1);
    assert(injuries.strike(3,56) && injuries.neutral() && !injuries.arms());
    assert(body.life==70 && !body.Step(3));
    assert(Night::Sector(2099)==0 && Night::Sector(2200)==1 && Night::Sector(6600)==2 && Night::Sector(12100)==3);
    assert(!Night::detectable(true,false,false,560));
    assert(Night::detectable(true,true,false,750) && Night::detectable(true,false,true,670));
    Night::Armour tankBoss;
    assert(!tankBoss.hit(1,180) && !tankBoss.tracks);
    assert(!tankBoss.hit(2,265) && tankBoss.jam==7);
    assert(tankBoss.hit(3,530) && !tankBoss.hit(0,1));
    assert(Night::glowCell(-1)==-1 && Night::glowCell(53)==0 && Night::glowCell(54)==1);
    assert(Night::bladeDamage(43,0)==43 && Night::bladeDamage(43,.5f)>110);
    Night::Rhythm chain;
    assert(!chain.connect());
    chain.tick(5);
    assert(chain.streak==0 && !chain.connect());
    chain.tick(3);
    assert(!chain.connect());
    chain.tick(4);
    assert(chain.connect() && chain.surge==5);
    chain.tick(5.1f);
    assert(chain.surge==0);
    Night::Tactics guard;
    guard.tick(.02f,true);
    assert(!guard.searching() && !guard.evade(true,false));
    assert(guard.evade(true,true) && !guard.evade(true,true));
    guard.tick(.25f,false);
    assert(guard.suppress(true,true) && !guard.suppress(false,true));
    guard.tick(1.2f,false);
    assert(!guard.suppress(true,true) && guard.searching() && !guard.evade(true,true));
    guard.tick(1,true);
    assert(!guard.searching() && guard.evade(true,true));
    Night::Turf turf;
    assert(!turf.hunts(0,1000) && turf.hunts(1,850));
    assert(turf.tune() && !turf.tune() && !turf.hunts(0,10) && turf.hunts(1,1900));
    turf.provoke(0);
    assert(turf.ally==-1 && turf.hunts(0,2900) && !turf.tune());
    turf.tick(12);
    assert(!turf.hunts(0,1000) && turf.tune());
    turf.tick(8);
    assert(turf.tune() && turf.ally==1);
    turf.tick(8);
    assert(turf.tune() && turf.ally==-1);
    for(int active=0;active<=12;active++) assert(active+turf.arrivals(active)<=12);
    Night::Mortar mortar;
    mortar.tick(6,false);
    mortar.tick(1,true);
    assert(!mortar.lock());
    mortar.tick(1,true);
    assert(mortar.lock() && !mortar.lock());
    assert(!mortar.tick(1,false) && mortar.tick(.7f,false));
    assert(!mortar.tick(3,true) && !mortar.lock());
    Night::Windup scope, rush;
    assert(!scope.step(.01f,true,false));
    assert(!scope.step(.8f,true,false) && !scope.step(.3f,false,false));
    assert(scope.remaining==0 && scope.rest>0);
    assert(!scope.step(1,true,false) && scope.step(1.05f,true,false));
    assert(!scope.step(.5f,true,false) && scope.remaining==0);
    assert(!rush.step(.01f,true,true) && rush.step(.48f,true,true));
    Night::Courier drone;
    assert(!drone.hit(36) && drone.hit(36) && !drone.hit(100));
    drone.tick(17);
    assert(!drone.hit(100));
    drone.tick(1);
    assert(drone.armour==2 && drone.hit(65));
    Night::Watch dispatch;
    dispatch.report();
    assert(!dispatch.step(3));
    dispatch.report();
    assert(dispatch.step(1) && !dispatch.called);
    dispatch.report();
    assert(!dispatch.called && !dispatch.step(25));
    dispatch.report();
    assert(dispatch.called && dispatch.step(4));
    turf.provoke(2);
    assert(turf.heat[2]==12 && turf.hunts(2,3000));
    for(int variant=0;variant<6;variant++){
        int triangles=0;
        for(int part=0;part<=19;part++){
            if(part==2 || part==16 || part==17) continue;
            auto model=ZeroArt::sculpt(part,variant);
            assert(!model.empty());
            for(const auto& shell:model){
                assert(shell.surface>=0 && shell.surface<6);
                double volume=0;
                for(auto face:shell.faces){
                    auto a=face.a,b=face.b,c=face.c;
                    double x=(b.y-a.y)*(c.z-a.z)-(b.z-a.z)*(c.y-a.y);
                    double y=(b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z);
                    double z=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
                    assert(x*x+y*y+z*z>1e-10);
                    volume+=a.x*x+a.y*y+a.z*z;
                    ++triangles;
                }
                assert(volume>0 && std::isfinite(volume));
            }
        }
        assert(triangles>1800 && triangles<15000);
    }
    puts("OVERKILL_RULES_OK");
}
