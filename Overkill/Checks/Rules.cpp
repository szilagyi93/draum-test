#include "../Source/Overkill/ArenaRules.h"
#include <cassert>
#include <cstdio>
int main() {
    Night::Loadout gear;
    for (int slot=0;slot<3;slot++) {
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
    puts("OVERKILL_RULES_OK");
}
