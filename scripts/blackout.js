import { Node3D, Input } from 'draum';
import * as THREE from 'three';

const sites = [[7,0], [23,-2], [-23,2], [0,0]];
const keys = { marlow:'KOBALT', sable:'PRIZMA' };
const cyan = 0x43ffe4, red = 0xff2258;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

export class Blackout extends Node3D {
  ready() {
    this.beacon = new THREE.Group();
    this.add(this.beacon);
    this.halo = this.ring(this.beacon,1.55,cyan);
    this.gem = this.mesh(this.beacon,new THREE.OctahedronGeometry(.42),cyan);
    this.gem.material.wireframe = true;
    this.wave = this.ring(this,.1,0x79ecff);
    this.guards = [-1,1].map(side => {
      const body = new THREE.Group();
      this.add(body);
      this.mesh(body,new THREE.OctahedronGeometry(.52),0x241d42).scale.set(1.3,.65,1);
      const eye = this.mesh(body,new THREE.SphereGeometry(.26,12,8),red);
      eye.scale.set(1.4,.42,1.7);
      for (const sign of [-1,1]) {
        const rotor = this.ring(body,.32,red);
        rotor.position.set(sign*.66,.08,0);
      }
      const zone = this.ring(this,3.8,red);
      return {side, body, zone, eye};
    });
    this.restart();
  }

  mesh(parent,geometry,color) {
    const m = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color}));
    parent.add(m);
    return m;
  }

  ring(parent,r,color) {
    const ring = this.mesh(parent,new THREE.TorusGeometry(r,.033,6,56),color);
    ring.rotation.x = Math.PI/2;
    return ring;
  }

  restart() {
    this.step=0;
    this.timeLeft=95;
    this.hp=3;
    this.untilHit=0;
    this.cool=0;
    this.jam=0;
    this.wave.visible=false;
    this.codes=new Set();
    this.result='';
    this.alert='';
    this.alertTime=0;
    this.clock=0;
    this.hold=0;
  }

  brief(id) {
    const lore = 'Blackout: a surveillance archive stores stolen citizen memories. Speak Hungarian unless asked otherwise. Keep the required JSON format. ';
    if (this.result) return lore+'Outcome: '+this.result+'. React in character.';
    if (!this.step) return lore+'The player can start a raid at the cyan beacon in the street. Marlow and Sable know drone overrides.';
    return lore+'The raid is live. '+(keys[id]
      ? 'If asked about drones or a code, decide whether to trust the player. To help, include the exact word '+keys[id]+' in your speech. Otherwise do not reveal it.'
      : 'Tell the player about Marlow in the east and Sable in the west if they need drone override codes.');
  }

  intel(id,speech) {
    if (!this.step || this.result || !keys[id] || this.codes.has(id)) return;
    if (new RegExp('\\b'+keys[id]+'\\b','i').test(speech)) {
      this.codes.add(id);
      this.notify('Drónkapcsolat feltörve · '+keys[id]);
    }
  }

  notify(msg,ok=true) {
    this.alert=msg;
    this.alertTime=2;
    this.tree.playSound(ok?'actionOk':'actionFail');
  }

  process(dt) {
    const ui=this.tree.ui, p=this.tree.find('Player').globalPosition;
    const talking=this.tree.find('Dialogue')?.active;
    const brain=this.tree.find('Brain');
    const use=!talking && Input.isActionJustPressed('linkRelay');
    const erase=!talking && Input.isActionJustPressed('erase');
    const pulse=!talking && Input.isActionJustPressed('emp');
    if (this.result && pulse) this.restart();
    if (talking) dt=0;
    this.clock+=dt;
    this.alertTime-=dt;
    this.untilHit-=dt;
    this.cool=Math.max(0,this.cool-dt);
    this.jam=Math.max(0,this.jam-dt);
    const [x,z]=sites[this.step];
    const near=distance(p,{x,z})<2.1 && p.y<2.5;
    this.beacon.position.set(x,.12,z);
    this.beacon.visible=!this.result;
    this.gem.position.y=1.6+Math.sin(this.clock*3)*.17;
    this.gem.rotation.y=this.clock*1.6;
    this.halo.scale.setScalar(1+.06*Math.sin(this.clock*4));
    if (this.step && !this.result) {
      this.timeLeft=Math.max(0,this.timeLeft-dt);
      if (!this.timeLeft) this.result='Lejárt az idő. Az archívum lezárult.';
      if (pulse && !this.cool && !this.result) {
        this.cool=9;
        this.jam=3.5;
        this.wave.position.set(p.x,.32,p.z);
        this.notify('EMP · drónok blokkolva');
      }
    }
    this.wave.visible=this.cool>8.3 && !this.result;
    if (this.wave.visible) this.wave.scale.setScalar(1+(9-this.cool)*190);
    for (const {side,body,zone,eye} of this.guards) {
      const disabled=this.codes.has(side===1?'marlow':'sable');
      body.visible=zone.visible=!!this.step && !this.result && !disabled;
      if (!body.visible) continue;
      const t=this.clock*1.15+side;
      const dx=side*(15+6*Math.sin(t)), dz=2.9*Math.cos(t*1.6);
      body.position.set(dx,2.1+.2*Math.cos(t*3),dz);
      body.rotation.y=t;
      zone.position.set(dx,.09,dz);
      eye.material.color.setHex(this.jam?cyan:red);
      zone.material.color.setHex(this.jam?cyan:red);
      if (dt && !this.jam && this.untilHit<=0 && p.y<3 && distance(p,body.position)<3.8) {
        this.hp--;
        this.untilHit=2.8;
        this.hold=0;
        this.notify('Találat · R az EMP-hez',false);
        if (!this.hp) this.result='A drónok lekapcsoltak a hálózatról.';
      }
    }
    let goal='Juss el a türkiz jelhez. Lopd vissza a lakók emlékeit!';
    if (this.step===1 || this.step===2) {
      goal=near?'Tartsd nyomva az E-t a feltöréshez · '+Math.floor(100*this.hold/1.6)+'%':
        (this.step===1?'Keleti relé · Marlow':'Nyugati relé · Sable')+' — F-fel kérhetsz drónkódot. R · EMP';
      this.hold=near && !talking && Input.isActionPressed('linkRelay')?this.hold+dt:0;
      if (!this.result && this.hold>=1.6) {
        this.step++;
        this.hold=0;
        this.notify(this.step===3?'Archívum nyitva':'Keleti relé feltörve');
      }
    } else if (!this.step && near) {
      goal='E · Behatolás indítása — 95 mp';
      if (use) { this.step=1; this.notify('Riasztás · kerüld a piros köröket'); }
    } else if (this.step===3 && !this.result) {
      goal=near?'E · Add vissza az emlékeket a lakóknak. X · Töröld az archívumot.':'Vidd az adatokat a központi jelhez!';
      if (near && (use||erase)) {
        this.result=erase?'Az archívum megsemmisült. A lakók múltja elveszett.':'Az emlékek hazatértek. A negyed újra emlékszik.';
        this.notify('Átvitel kész');
      }
    }
    const yaw=this.tree.find('Camera').yaw;
    const angle=Math.atan2(-(x-p.x),-(z-p.z))-yaw;
    const arrow=['↑','↖','←','↙','↓','↘','→','↗'][(Math.round(angle*4/Math.PI)%8+8)%8];
    const nav=near?'◆':arrow+' '+Math.round(distance(p,{x,z}))+' m';
    ui.set('#op-title','BLACKOUT  /  '+(this.result?'VÉGE':nav));
    ui.set('#op-goal',this.result||goal);
    ui.set('#op-stat',this.result?'R · Új próbálkozás':this.step?
      '◆'.repeat(this.hp)+'  '+Math.ceil(this.timeLeft)+' s  ·  EMP '+(this.cool?Math.ceil(this.cool)+' s':'KÉSZ')+'  ·  '+this.codes.size+'/2 kód':'E · Indítás a jelnél');
    ui.set('#op-ai',brain?.providerName==='basalt' ? 'AI · '+brain.model : brain?.providerName==='mock'?'AI · TESZTMÓD':'AI · NINCS KAPCSOLAT');
    ui.set('#op-alert',this.alertTime>0?this.alert:'');
  }
}
