#include "../Source/Overkill/ArenaRules.h"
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
    assert(Night::Count==20 && Night::Cycle(19,1)==0 && Night::Cycle(0,-1)==19);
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
    puts("OVERKILL_RULES_OK");
}
