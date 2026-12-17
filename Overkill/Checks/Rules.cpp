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
    assert(Night::WaveSize(1)+Night::WaveSize(2)+Night::WaveSize(3)==14);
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
    puts("OVERKILL_RULES_OK");
}
