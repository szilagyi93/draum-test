#pragma once
#include <cmath>
#include <initializer_list>
#include <vector>

// District Zero model source. Local +X faces forward, dimensions in cm.
// Each closed shell follows authored, offset elliptical cross sections.
namespace ZeroArt {
struct Ring { double z, rx, ry, x=0, y=0; };
struct Point { double x,y,z; };
struct Face { Point a,b,c; };
struct Shell {
    int surface;
    std::vector<Face> faces;
};
using Model=std::vector<Shell>;
inline void form(Model& model,int surface,std::initializer_list<Ring> rings,int sides=12){
    auto at=[sides](Ring r,int i){
        double t=(i+.5)*6.283185307179586/sides;
        return Point{r.x+r.rx*std::cos(t),r.y+r.ry*std::sin(t),r.z};
    };
    Shell skin{surface,{}};
    Ring base=*rings.begin(), top=*(rings.end()-1);
    for(int i=0;i<sides;i++){
        skin.faces.push_back({{base.x,base.y,base.z},at(base,i+1),at(base,i)});
        skin.faces.push_back({{top.x,top.y,top.z},at(top,i),at(top,i+1)});
        for(auto p=rings.begin()+1;p!=rings.end();++p){
            Point a=at(p[-1],i), b=at(p[-1],i+1), c=at(*p,i+1), d=at(*p,i);
            skin.faces.push_back({a,b,c});
            skin.faces.push_back({a,c,d});
        }
    }
    model.push_back(skin);
}
// 0 fabric, 1 graphite, 2 alloy, 3 running lights, 4 skin, 5 hair.
inline Model sculpt(int part,int variant){
    Model m;
    auto add=[&](int mat,std::initializer_list<Ring> rings,int n=12){form(m,mat,rings,n);};
    bool civilian=variant>=3;
    int limb=part>=4 && part<16?(part-4)%6:-1;
    if(part==0){
        add(0,{{-32,15,21},{-23,14,18},{-8,15,20},{11,19,26,2},{24,15,28},{32,12,16},{34,9,10}});
        add(1,{{-31,16,22},{-24,16,21}});
        add(1,{{23,14,17,-2},{36,17,20,-4},{40,14,17,-5}});
        add(4,{{30,8,8},{44,7,8}});
        add(3,{{-19,2,1.3,14},{14,2,1.3,20},{25,1,1,15}},6);
        if(!civilian){
            add(1,{{-11,4,10,14},{4,7,21,15},{18,6,23,14},{23,4,17,13}},8);
            add(3,{{9,1,13,22},{12,1,15,22}},8);
            add(2,{{-14,6,12,-16},{18,9,17,-17},{27,5,11,-16}},8);
        }else if(variant%2) add(0,{{-51,21,29,-4},{-30,17,22,-1},{-19,15,19}});
    }else if(part==1){
        add(4,{{-16,6,6,5},{-12,11,10,2},{-4,14,13},{6,14,13,-1},{13,11,10,-2},{16,5,6,-2}},16);
        add(4,{{-6,2,2,14},{-4,3,2,14},{2,1,1,13}},6);
        add(1,{{-10,.6,3,13},{-9,.7,3,13}},8);
        add(5,{{-5,10,14,-6},{7,15,15,-3},{14,14,13,-2},{19,8,9,variant%2?4.0:-6.0},{20,3,4,5}},14);
        if(variant%2) add(5,{{-23,4,5,-18},{-5,7,9,-14},{12,6,10,-11}});
        for(int s:{-1,1}){
            add(1,{{-1,1,3,12,s*5.5},{1,1.5,4,12,s*5.5}},8);
            add(2,{{-6,4,2,-1,s*13.},{4,4,3,-2,s*13.}},8);
        }
        if(!civilian){
            add(1,{{-4,10,15,6},{5,11,16,5},{7,8,14,4}});
            add(3,{{-1,3,13,14},{2,3,14,14}});
            if(variant==2) add(2,{{-17,7,9,7},{-6,8,14,9},{-4,5,9,10}},8);
        }
    }else if(part==3) add(1,{{-14,12,20},{1,17,23},{11,16,20}});
    else if(limb==0){
        add(1,{{-22,9,9,1},{-8,12,11},{12,14,12},{24,13,11}});
        add(0,{{-9,6,9,8},{7,7,10,9},{13,5,9,9}},8);
    }else if(limb==1){
        add(1,{{-21,8,8},{-8,9,9,-2},{10,12,11,-2},{21,9,9}});
        add(2,{{-11,3,5,8},{13,6,10,8},{21,4,8,7}},8);
    }else if(limb==2){
        add(1,{{-9,19,10,3},{-4,20,11,3},{3,17,10,1},{10,10,9,-5}});
        add(0,{{-8,20,11,3},{-6,21,11,3}});
    }else if(limb==3) add(0,{{-22,8,8},{-4,10,10},{15,12,11},{22,8,8}});
    else if(limb==4){
        add(1,{{-20,6,6},{-9,8,8},{9,10,9},{18,8,8}});
        add(2,{{-14,8,8},{-7,9,9}});
        add(civilian?4:1,{{-30,5,5,1},{-24,7,7},{-17,6,6}});
    }else if(limb==5){
        add(civilian?0:2,{{-10,13,11},{1,15,14},{10,12,11},{14,6,6}});
        if(!civilian) add(3,{{0,16,15},{3,16,15}});
    }else if(part==18){
        // Commuter hydrofoil, swept canopy and side engine nacelles.
        add(0,{{-34,121,45,-14},{-16,191,74},{6,207,69,12},{24,156,56,-17}},20);
        add(1,{{19,125,54,-8},{51,83,42,-25},{63,52,29,-40}},18);
        for(int s:{-1,1}){
            add(2,{{-32,65,16,-75,s*70.},{-4,115,23,-60,s*71.},{13,88,17,-77,s*73.}});
            add(3,{{-14,104,4,-66,s*93.},{-8,103,4,-66,s*93.}});
            add(3,{{-15,12,12,165,s*31.},{0,16,13,170,s*31.}});
        }
    }else if(part==19){
        add(0,{{-35,12,12},{-25,24,24},{-9,30,30},{10,30,30},{25,22,22},{35,12,12}},16);
        for(int k=-3;k<=3;k++){
            double r=31-k*k*.96;
            add(k%3?1:3,{{k*8.-1,r,r},{k*8.+1,r,r}},16);
        }
    }
    return m;
}
}
