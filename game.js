(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const mapCanvas = document.getElementById('minimap');
  const mapCtx = mapCanvas.getContext('2d');
  const ui = {
    speed: document.getElementById('speedNum'), fuel: document.getElementById('fuelBar'),
    missionTitle: document.getElementById('missionTitle'), missionDesc: document.getElementById('missionDesc'),
    missionCount: document.getElementById('missionCount'), destination: document.getElementById('destinationName'),
    distance: document.getElementById('distanceText'), progress: document.getElementById('progressBar'),
    toast: document.getElementById('toast'), hint: document.getElementById('controlsHint'),
    action: document.getElementById('mobileAction'), status: document.getElementById('statusText')
  };
  const W = 2200, H = 1800, CELL = 420, ROAD = 112;
  const roadX = [170, 590, 1010, 1430, 1850, 2270];
  const roadY = [160, 580, 1000, 1420, 1840];
  const missions = [
    { title:'Meet the city', desc:'Cruise to the waterfront plaza and take in the lights.', name:'WATERFRONT PLAZA', x:1010, y:790, radius:88, progress:'33%' },
    { title:'A friendly visit', desc:'Stop by the Neon Bay police station. The officers are on duty.', name:'POLICE STATION', x:1430, y:405, radius:86, progress:'66%' },
    { title:'Chase the horizon', desc:'Finish your night at the pier lookout, with the whole bay in view.', name:'PIER LOOKOUT', x:1850, y:1300, radius:95, progress:'100%' }
  ];
  let dpr=1, vw=innerWidth, vh=innerHeight, last=0, toastTimer=0, completed=0, started=false, soundOn=true;
  const keys = new Set();
  const camera = {x:1010,y:1000};
  const player = {x:1010,y:980,angle:-Math.PI/2,inCar:false,walkSpeed:190};
  const car = {x:1010,y:1000,angle:-Math.PI/2,speed:0,boost:100};
  const buildings=[], people=[];
  const rand = (seed => () => { seed=(seed*1664525+1013904223)>>>0; return seed/4294967296; })(18473);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const mod=(n,m)=>((n%m)+m)%m;

  function resize(){
    dpr=Math.min(devicePixelRatio||1,2); vw=innerWidth; vh=innerHeight;
    canvas.width=Math.round(vw*dpr);canvas.height=Math.round(vh*dpr);
    canvas.style.width=vw+'px';canvas.style.height=vh+'px';ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  addEventListener('resize',resize);resize();

  // A hand-laid neighbourhood grid; every property is an independent collision-free block.
  for(let ix=0;ix<5;ix++) for(let iy=0;iy<4;iy++){
    const x=roadX[ix]+ROAD/2+20, y=roadY[iy]+ROAD/2+20, bw=CELL-ROAD-40, bh=CELL-ROAD-40;
    if(ix===2&&iy===1){ buildings.push({kind:'plaza',x,y,w:bw,h:bh});continue; }
    if(ix===3&&iy===0){ buildings.push({kind:'station',x,y,w:bw,h:bh});continue; }
    if(ix===4&&iy===2){ buildings.push({kind:'pier',x,y,w:bw,h:bh});continue; }
    if(ix===0&&iy===2){ buildings.push({kind:'garage',x,y,w:bw,h:bh});continue; }
    const style=rand();
    if(style>.45){
      const pad=12+rand()*17, split=rand()>.52;
      if(split){const gap=12;buildings.push({kind:'block',x:x+pad,y:y+pad,w:bw*.48-pad,h:bh-2*pad,tone:rand()},{kind:'block',x:x+bw*.52+gap/2,y:y+pad,w:bw*.48-pad-gap/2,h:bh-2*pad,tone:rand()});}
      else buildings.push({kind:'block',x:x+pad,y:y+pad,w:bw-2*pad,h:bh-2*pad,tone:rand()});
    } else buildings.push({kind:'park',x,y,w:bw,h:bh});
  }
  for(let i=0;i<30;i++){
    const x=roadX[1]+ROAD/2+35+rand()*220, y=roadY[2]+ROAD/2+35+rand()*220;
    if(i<8) people.push({x:roadX[2]+(rand()-.5)*70,y:roadY[1]+(rand()-.5)*70,angle:rand()*6.28,speed:10+rand()*14,officer:i<2,shirt:['#edac83','#78b4a0','#d77f88','#e1bd71','#a9a3d2'][i%5]});
    else people.push({x:roadX[Math.floor(rand()*4)+1]+(rand()-.5)*55,y:roadY[Math.floor(rand()*3)+1]+(rand()-.5)*55,angle:rand()*6.28,speed:9+rand()*15,officer:false,shirt:['#edac83','#78b4a0','#d77f88','#e1bd71','#a9a3d2','#d8e0db'][i%6]});
  }

  function showToast(text){ui.toast.textContent=text;ui.toast.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>ui.toast.classList.remove('visible'),2300);}
  function updateMissionUI(){
    const m=missions[Math.min(completed,missions.length-1)];
    ui.missionCount.textContent=`${String(Math.min(completed+1,3)).padStart(2,'0')} / 03`;
    ui.missionTitle.textContent=completed===3?'Night well spent':m.title;
    ui.missionDesc.textContent=completed===3?'Neon Bay is yours to explore. Take a slow lap or head back to your M4.':m.desc;
    ui.destination.textContent=completed===3?'FREE ROAM':m.name;
    ui.progress.style.width=completed===3?'100%':missions[completed].progress;
    ui.status.textContent=completed===3?'FREE ROAM · ENJOY THE CITY':'CITY IS ALIVE';
  }
  function interact(){
    if(!started)return;
    if(player.inCar){player.inCar=false;player.x=car.x+Math.cos(car.angle+Math.PI/2)*31;player.y=car.y+Math.sin(car.angle+Math.PI/2)*31;player.angle=car.angle;car.speed=0;showToast('You stepped out. Enjoy the fresh night air.');}
    else if(distance(player,car)<64){player.inCar=true;player.x=car.x;player.y=car.y;showToast('M4 ready. The streets are yours.');}
    else showToast('Get closer to your M4 to hop in.');
    updateAction();
  }
  function updateAction(){
    if(ui.action)ui.action.textContent=player.inCar?'GET OUT':'GET IN';
    if(ui.hint)ui.hint.innerHTML=player.inCar?'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>DRIVE</span><i></i><kbd>E</kbd><span>EXIT</span><i></i><kbd>SHIFT</kbd><span>BOOST</span>':'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>MOVE</span><i></i><kbd>E</kbd><span>ENTER CAR</span>';
  }
  function tryMission(){if(completed>=3)return;const m=missions[completed], p=player.inCar?car:player;if(distance(p,m)<m.radius){completed++;updateMissionUI();showToast(completed===3?'CITY TOUR COMPLETE · FREE ROAM UNLOCKED':`${missions[completed-1].name} · CHECKED IN`);}}

  function blocked(x,y,r=14){
    if(x<30||y<30||x>W-30||y>H-30)return true;
    for(const b of buildings){if(['park','plaza','pier'].includes(b.kind))continue;
      const pad=b.kind==='station'?5:0;
      if(x+r>b.x+pad&&x-r<b.x+b.w-pad&&y+r>b.y+pad&&y-r<b.y+b.h-pad)return true;
    }
    return false;
  }

  function update(dt){
    const up=keys.has('w')||keys.has('arrowup'),down=keys.has('s')||keys.has('arrowdown'),left=keys.has('a')||keys.has('arrowleft'),right=keys.has('d')||keys.has('arrowright');
    if(player.inCar){
      const boost=keys.has('Shift')&&car.boost>0;
      const max=boost?510:370;
      if(up)car.speed=Math.min(max,car.speed+470*dt);else if(down)car.speed=Math.max(-125,car.speed-520*dt);else car.speed*=Math.pow(.985,dt*60);
      if(boost&&up)car.boost=Math.max(0,car.boost-33*dt);else car.boost=Math.min(100,car.boost+10*dt);
      const turn=(left?-1:0)+(right?1:0);
      if(Math.abs(car.speed)>3)car.angle+=turn*2.55*dt*Math.sign(car.speed)*clamp(Math.abs(car.speed)/90,.3,1);
      const nx=car.x+Math.cos(car.angle)*car.speed*dt, ny=car.y+Math.sin(car.angle)*car.speed*dt;
      if(!blocked(nx,ny,22)){car.x=nx;car.y=ny;}else car.speed*=-.22;
      player.x=car.x;player.y=car.y;player.angle=car.angle;
    }else{
      const vx=(right?1:0)-(left?1:0),vy=(down?1:0)-(up?1:0),len=Math.hypot(vx,vy)||1;
      const nx=player.x+vx/len*player.walkSpeed*dt,ny=player.y+vy/len*player.walkSpeed*dt;
      if(!blocked(nx,player.y,9))player.x=nx;if(!blocked(player.x,ny,9))player.y=ny;
      if(vx||vy)player.angle=Math.atan2(vy,vx);
      car.speed*=Math.pow(.92,dt*60);
    }
    for(const p of people){
      p.angle+=(rand()-.5)*dt*.8;const nx=p.x+Math.cos(p.angle)*p.speed*dt,ny=p.y+Math.sin(p.angle)*p.speed*dt;
      if(blocked(nx,ny,4)){p.angle+=Math.PI*(.5+rand());}else{p.x=nx;p.y=ny;}
      if(p.x<35||p.x>W-35||p.y<35||p.y>H-35)p.angle+=Math.PI;
    }
    const follow=player.inCar?car:player;camera.x+=(follow.x-camera.x)*Math.min(1,dt*5);camera.y+=(follow.y-camera.y)*Math.min(1,dt*5);
    camera.x=clamp(camera.x,vw/2,W-vw/2);camera.y=clamp(camera.y,vh/2,H-vh/2);
    tryMission();
    ui.speed.textContent=String(Math.round(Math.abs(car.speed)*.32)).padStart(3,'0');
    ui.fuel.style.width=`${Math.max(12,car.boost)}%`;
    const m=missions[Math.min(completed,2)],pos=player.inCar?car:player;
    ui.distance.textContent=completed===3?'FREE':`${Math.round(distance(pos,m)/10)} m`;
  }

  function roundedRect(c,x,y,w,h,r,fill,stroke){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.stroke()}}
  function world(){ctx.save();ctx.translate(vw/2-camera.x,vh/2-camera.y);}
  function drawGround(){
    ctx.fillStyle='#263731';ctx.fillRect(0,0,W,H);
    for(let i=0;i<85;i++){const x=(i*317)%W,y=(i*593)%H;ctx.fillStyle=i%3?'#ffffff08':'#88b69a0b';ctx.fillRect(x,y,42+(i%4)*13,2);}
    for(const x of roadX){ctx.fillStyle='#a9aaa0';ctx.fillRect(x-ROAD/2-10,0,ROAD+20,H);ctx.fillStyle='#343a3c';ctx.fillRect(x-ROAD/2,0,ROAD,H);ctx.fillStyle='#e0d4a7';ctx.fillRect(x-ROAD/2+7,0,2,H);ctx.fillRect(x+ROAD/2-9,0,2,H);ctx.setLineDash([20,22]);ctx.strokeStyle='#c8c7b4';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();ctx.setLineDash([]);}
    for(const y of roadY){ctx.fillStyle='#a9aaa0';ctx.fillRect(0,y-ROAD/2-10,W,ROAD+20);ctx.fillStyle='#343a3c';ctx.fillRect(0,y-ROAD/2,W,ROAD);ctx.fillStyle='#e0d4a7';ctx.fillRect(0,y-ROAD/2+7,W,2);ctx.fillRect(0,y+ROAD/2-9,W,2);ctx.setLineDash([20,22]);ctx.strokeStyle='#c8c7b4';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();ctx.setLineDash([]);}
    for(const x of roadX)for(const y of roadY){if(x===roadX[0]||y===roadY[0])continue;ctx.fillStyle='#d9d7c7b8';for(let k=-4;k<=4;k++){ctx.fillRect(x-ROAD/2+8+k*9,y-ROAD/2-13,5,14);ctx.fillRect(x-ROAD/2+8+k*9,y+ROAD/2,5,14);}}
  }

  function drawPark(b){
    ctx.fillStyle='#315544';ctx.fillRect(b.x,b.y,b.w,b.h);ctx.strokeStyle='#73917a';ctx.lineWidth=4;ctx.strokeRect(b.x+8,b.y+8,b.w-16,b.h-16);
    ctx.strokeStyle='#b6b698';ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(b.x+20,b.y+b.h*.52);ctx.lineTo(b.x+b.w-20,b.y+b.h*.52);ctx.moveTo(b.x+b.w*.5,b.y+20);ctx.lineTo(b.x+b.w*.5,b.y+b.h-20);ctx.stroke();
    for(let i=0;i<15;i++){const x=b.x+22+(i*67)%(b.w-44),y=b.y+25+(i*93)%(b.h-50);tree(x,y,8+(i%4));}
    ctx.fillStyle='#cfe3c6';ctx.font='700 11px sans-serif';ctx.textAlign='center';ctx.fillText('GARDEN SQUARE',b.x+b.w/2,b.y+18);
  }
  function tree(x,y,r){ctx.fillStyle='#172c2588';ctx.beginPath();ctx.ellipse(x+3,y+6,r+2,r*.75,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#49744e';ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.fillStyle='#75a866';ctx.beginPath();ctx.arc(x-r*.22,y-r*.25,r*.52,0,Math.PI*2);ctx.fill();}
  function drawBuildings(){
    for(const b of buildings){
      if(b.kind==='park'){drawPark(b);continue;}
      if(b.kind==='plaza'){drawPlaza(b);continue;}
      if(b.kind==='pier'){drawPier(b);continue;}
      if(b.kind==='station'){drawStation(b);continue;}
      if(b.kind==='garage'){drawGarage(b);continue;}
      const tone=['#4b5350','#59605b','#50585d','#625c53'][Math.floor(b.tone*4)];
      ctx.fillStyle='#17201e77';ctx.fillRect(b.x+10,b.y+12,b.w,b.h);ctx.fillStyle='#a8a99e';ctx.fillRect(b.x-5,b.y-5,b.w+10,b.h+10);ctx.fillStyle=tone;ctx.fillRect(b.x,b.y,b.w,b.h);
      ctx.fillStyle='#747c76';ctx.fillRect(b.x+7,b.y+7,b.w-14,5);ctx.fillStyle='#262f30';
      for(let wx=b.x+17;wx<b.x+b.w-12;wx+=25)for(let wy=b.y+18;wy<b.y+b.h-12;wy+=27){ctx.fillRect(wx,wy,10,9);ctx.fillStyle='#d9bd7c33';ctx.fillRect(wx+1,wy+1,8,6);ctx.fillStyle='#262f30';}
      ctx.fillStyle='#ccc6a9';ctx.font='600 8px sans-serif';ctx.textAlign='center';ctx.fillText(['LOFTS','MARKET','HOTEL','STUDIOS','CAFE'][Math.floor(b.tone*5)],b.x+b.w/2,b.y+b.h-8);
    }
  }
  function drawPlaza(b){
    ctx.fillStyle='#a7a798';ctx.fillRect(b.x-7,b.y-7,b.w+14,b.h+14);ctx.fillStyle='#656d68';ctx.fillRect(b.x,b.y,b.w,b.h);
    for(let x=b.x+8;x<b.x+b.w;x+=24){ctx.strokeStyle='#9da39a38';ctx.beginPath();ctx.moveTo(x,b.y);ctx.lineTo(x,b.y+b.h);ctx.stroke();}
    for(let y=b.y+8;y<b.y+b.h;y+=24){ctx.strokeStyle='#9da39a38';ctx.beginPath();ctx.moveTo(b.x,y);ctx.lineTo(b.x+b.w,y);ctx.stroke();}
    ctx.fillStyle='#588274';ctx.fillRect(b.x+17,b.y+20,b.w-34,68);ctx.fillStyle='#8ac7b4';ctx.fillRect(b.x+24,b.y+27,b.w-48,54);ctx.fillStyle='#d9ece1';ctx.fillRect(b.x+28,b.y+32,b.w-56,4);
    for(let i=0;i<7;i++){tree(b.x+30+i*37,b.y+125+(i%2)*68,9);}
    ctx.fillStyle='#e7e5d7';ctx.font='800 15px sans-serif';ctx.textAlign='center';ctx.fillText('WATERFRONT PLAZA',b.x+b.w/2,b.y+b.h-27);
    ctx.fillStyle='#63e4d4';ctx.font='600 8px sans-serif';ctx.fillText('NEON BAY · EST. 1984',b.x+b.w/2,b.y+b.h-13);
  }
  function drawStation(b){
    ctx.fillStyle='#161e2077';ctx.fillRect(b.x+10,b.y+12,b.w,b.h);ctx.fillStyle='#b7b8ae';ctx.fillRect(b.x-7,b.y-7,b.w+14,b.h+14);ctx.fillStyle='#626d70';ctx.fillRect(b.x,b.y,b.w,b.h);
    ctx.fillStyle='#829092';ctx.fillRect(b.x+12,b.y+12,b.w-24,41);ctx.fillStyle='#d8ded5';ctx.font='800 16px sans-serif';ctx.textAlign='center';ctx.fillText('POLICE',b.x+b.w/2,b.y+39);
    ctx.fillStyle='#182225';ctx.fillRect(b.x+15,b.y+65,b.w-30,62);ctx.fillStyle='#87a5a0';ctx.fillRect(b.x+21,b.y+71,b.w-42,51);
    ctx.fillStyle='#404b4c';ctx.fillRect(b.x+32,b.y+145,42,52);ctx.fillRect(b.x+b.w-74,b.y+145,42,52);
    ctx.fillStyle='#d7c89c';ctx.fillRect(b.x+b.w/2-15,b.y+b.h-37,30,37);ctx.fillStyle='#d9e6dc';ctx.font='700 8px sans-serif';ctx.fillText('NEON BAY · POLICE DEPT.',b.x+b.w/2,b.y+b.h-17);
    ctx.fillStyle='#7f9190';for(let i=0;i<6;i++)ctx.fillRect(b.x+25+i*34,b.y+b.h+7,19,3);
  }
  function drawGarage(b){
    ctx.fillStyle='#151e1c77';ctx.fillRect(b.x+10,b.y+12,b.w,b.h);ctx.fillStyle='#a4a89f';ctx.fillRect(b.x-7,b.y-7,b.w+14,b.h+14);ctx.fillStyle='#394a49';ctx.fillRect(b.x,b.y,b.w,b.h);
    ctx.fillStyle='#70e6d3';ctx.font='800 16px sans-serif';ctx.textAlign='center';ctx.fillText('TUNER DISTRICT',b.x+b.w/2,b.y+35);
    ctx.fillStyle='#1a2627';ctx.fillRect(b.x+24,b.y+55,b.w-48,b.h-90);ctx.strokeStyle='#9cd8c8';ctx.lineWidth=3;ctx.strokeRect(b.x+24,b.y+55,b.w-48,b.h-90);
    for(let i=0;i<3;i++){ctx.fillStyle=['#cb735a','#e3bf74','#7f9da0'][i];ctx.fillRect(b.x+42+i*60,b.y+75,36,45);ctx.fillStyle='#edf1db';ctx.fillRect(b.x+49+i*60,b.y+84,22,11);}
    ctx.fillStyle='#e4e1d1';ctx.font='700 9px sans-serif';ctx.fillText('CUSTOM · TUNE · REPEAT',b.x+b.w/2,b.y+b.h-19);
  }
  function drawPier(b){
    ctx.fillStyle='#9b9d90';ctx.fillRect(b.x-8,b.y-8,b.w+16,b.h+16);ctx.fillStyle='#355f5e';ctx.fillRect(b.x,b.y,b.w,b.h);
    ctx.fillStyle='#284549';ctx.fillRect(b.x+15,b.y+10,b.w-30,b.h-20);ctx.fillStyle='#bcb5a0';ctx.fillRect(b.x+25,b.y+15,b.w-50,b.h-30);
    for(let x=b.x+38;x<b.x+b.w-25;x+=24){ctx.fillStyle='#837f72';ctx.fillRect(x,b.y+25,3,b.h-50);}
    ctx.fillStyle='#71d8cc';ctx.font='700 10px sans-serif';ctx.textAlign='center';ctx.fillText('PIER LOOKOUT',b.x+b.w/2,b.y+50);
    for(let i=0;i<5;i++){const x=b.x+35+i*47;ctx.fillStyle='#f1d18b';ctx.shadowColor='#f1d18b';ctx.shadowBlur=12;ctx.beginPath();ctx.arc(x,b.y+31,3,0,7);ctx.fill();ctx.shadowBlur=0;}
  }

  function drawPeople(){
    for(const p of people){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle);
      ctx.fillStyle='#12191888';ctx.beginPath();ctx.ellipse(1,5,6,3,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=p.officer?'#334e5d':p.shirt;ctx.beginPath();ctx.roundRect(-4,-5,8,10,2);ctx.fill();
      ctx.fillStyle='#d9a989';ctx.beginPath();ctx.arc(0,-7,3.4,0,Math.PI*2);ctx.fill();
      if(p.officer){ctx.fillStyle='#253c4a';ctx.fillRect(-4,-11,8,3);ctx.fillStyle='#d4bb72';ctx.fillRect(-1,-3,2,2);}
      ctx.restore();
    }
  }
  function drawCar(){
    ctx.save();ctx.translate(car.x,car.y);ctx.rotate(car.angle);
    ctx.fillStyle='#11191899';ctx.beginPath();ctx.ellipse(-1,5,27,14,0,0,Math.PI*2);ctx.fill();
    // wide forged wheels, low stance and dark aero kit
    ctx.fillStyle='#080a0b';ctx.fillRect(-15,-15,10,5);ctx.fillRect(8,-15,10,5);ctx.fillRect(-15,10,10,5);ctx.fillRect(8,10,10,5);
    ctx.fillStyle='#090c0d';ctx.beginPath();ctx.moveTo(-24,-10);ctx.lineTo(-19,-14);ctx.lineTo(18,-14);ctx.lineTo(25,-9);ctx.lineTo(27,-5);ctx.lineTo(27,5);ctx.lineTo(23,11);ctx.lineTo(17,14);ctx.lineTo(-19,14);ctx.lineTo(-25,9);ctx.lineTo(-27,4);ctx.lineTo(-27,-5);ctx.closePath();ctx.fill();
    const body=ctx.createLinearGradient(0,-13,0,13);body.addColorStop(0,'#323c3d');body.addColorStop(.35,'#111719');body.addColorStop(.7,'#080b0c');body.addColorStop(1,'#384345');ctx.fillStyle=body;
    ctx.beginPath();ctx.moveTo(-21,-8);ctx.lineTo(-16,-11);ctx.lineTo(15,-11);ctx.lineTo(22,-7);ctx.lineTo(24,-4);ctx.lineTo(24,4);ctx.lineTo(20,8);ctx.lineTo(15,11);ctx.lineTo(-16,11);ctx.lineTo(-22,7);ctx.closePath();ctx.fill();
    ctx.fillStyle='#192b30';ctx.beginPath();ctx.moveTo(-11,-9);ctx.lineTo(10,-9);ctx.lineTo(15,-6);ctx.lineTo(14,6);ctx.lineTo(10,9);ctx.lineTo(-11,9);ctx.lineTo(-15,6);ctx.lineTo(-15,-6);ctx.closePath();ctx.fill();
    ctx.fillStyle='#719092';ctx.globalAlpha=.7;ctx.fillRect(-9,-8,7,16);ctx.fillRect(2,-8,9,16);ctx.globalAlpha=1;
    ctx.strokeStyle='#68dfd0';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(16,-9);ctx.lineTo(16,9);ctx.stroke();
    ctx.fillStyle='#e9f8e7';ctx.shadowColor='#e9f8e7';ctx.shadowBlur=7;ctx.fillRect(20,-7,4,4);ctx.fillRect(20,3,4,4);ctx.shadowBlur=0;
    ctx.fillStyle='#ec6572';ctx.fillRect(-23,-7,3,4);ctx.fillRect(-23,3,3,4);
    // prominent track spoiler + cyan underglow
    ctx.fillStyle='#090c0d';ctx.fillRect(-19,-16,3,5);ctx.fillRect(13,-16,3,5);ctx.fillRect(-22,-18,20,3);
    ctx.fillStyle='#67e9dc';ctx.globalAlpha=.28;ctx.fillRect(-12,-14,23,28);ctx.globalAlpha=1;
    ctx.fillStyle='#b9c8c4';ctx.font='4px sans-serif';ctx.textAlign='center';ctx.fillText('M',-4,1);
    ctx.restore();
  }
  function drawWalker(){
    if(player.inCar)return;
    ctx.save();ctx.translate(player.x,player.y);ctx.rotate(player.angle);
    ctx.fillStyle='#10171688';ctx.beginPath();ctx.ellipse(0,4,8,5,0,0,7);ctx.fill();
    ctx.fillStyle='#d3a079';ctx.beginPath();ctx.arc(0,-5,4,0,7);ctx.fill();
    ctx.fillStyle='#de6b4e';ctx.beginPath();ctx.roundRect(-4,-2,8,12,2);ctx.fill();
    ctx.fillStyle='#172326';ctx.fillRect(-4,8,3,6);ctx.fillRect(1,8,3,6);ctx.restore();
  }
  function drawTarget(){
    if(completed>=3)return;const m=missions[completed],pulse=(Math.sin(performance.now()/300)+1)/2;
    ctx.save();ctx.translate(m.x,m.y);ctx.strokeStyle=`rgba(246,203,113,${.55+pulse*.35})`;ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,18+pulse*5,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#f2cb71';ctx.beginPath();ctx.arc(0,0,4,0,Math.PI*2);ctx.fill();ctx.font='800 10px sans-serif';ctx.textAlign='center';ctx.fillText('★',0,-25-pulse*2);ctx.restore();
  }
  function drawLamp(x,y){ctx.fillStyle='#252d2b';ctx.fillRect(x-1,y-1,3,21);ctx.fillStyle='#ffd992';ctx.shadowColor='#ffd992';ctx.shadowBlur=17;ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.fill();ctx.shadowBlur=0;}
  function drawMinimap(){
    const c=mapCtx,w=mapCanvas.width,h=mapCanvas.height;c.clearRect(0,0,w,h);c.fillStyle='#263731';c.fillRect(0,0,w,h);
    for(const x of roadX){c.fillStyle='#48504d';c.fillRect((x-ROAD/2)/W*w,0,ROAD/W*w,h);}
    for(const y of roadY){c.fillStyle='#48504d';c.fillRect(0,(y-ROAD/2)/H*h,w,ROAD/H*h);}
    for(const b of buildings){c.fillStyle=b.kind==='plaza'?'#668b70':b.kind==='station'?'#87979a':b.kind==='pier'?'#8e927d':b.kind==='park'?'#476d50':'#59635f';c.fillRect(b.x/W*w,b.y/H*h,b.w/W*w,b.h/H*h);}
    const m=missions[Math.min(completed,2)];if(completed<3){c.fillStyle='#f2c86f';c.beginPath();c.arc(m.x/W*w,m.y/H*h,4,0,7);c.fill();c.strokeStyle='#f2c86f88';c.beginPath();c.arc(m.x/W*w,m.y/H*h,7,0,7);c.stroke();}
    const p=player.inCar?car:player;c.fillStyle='#fff';c.beginPath();c.arc(p.x/W*w,p.y/H*h,4,0,7);c.fill();c.strokeStyle='#85e8dc';c.lineWidth=1.5;c.beginPath();c.moveTo(p.x/W*w,p.y/H*h);c.lineTo((p.x+Math.cos(player.angle)*24)/W*w,(p.y+Math.sin(player.angle)*24)/H*h);c.stroke();
  }

  function render(){
    ctx.clearRect(0,0,vw,vh);world();drawGround();drawBuildings();
    // streetlights at every block edge lend depth without hiding the streets
    for(const x of roadX)for(const y of roadY){drawLamp(x-ROAD/2-7,y-ROAD/2-8);drawLamp(x+ROAD/2+7,y+ROAD/2+8);}
    drawTarget();drawPeople();drawCar();drawWalker();ctx.restore();
    drawMinimap();
  }

  let audio=null;
  function chirp(freq=620){
    if(!soundOn)return;
    try{audio ||= new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();
      const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.setValueAtTime(freq,audio.currentTime);osc.frequency.exponentialRampToValueAtTime(freq*1.42,audio.currentTime+.12);gain.gain.setValueAtTime(.0001,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.055,audio.currentTime+.018);gain.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.2);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+.21);
    }catch(_){/* Audio is optional; gameplay stays available when blocked. */}
  }
  function pressKey(key,down){if(down)keys.add(key);else keys.delete(key);}
  addEventListener('keydown',e=>{
    const k=e.key.toLowerCase();
    if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();
    if(e.repeat)return;
    if(k==='e'){interact();chirp(player.inCar?430:540);}
    if(k===' '&&player.inCar)car.speed*=.92;
    pressKey(k,true);
  });
  addEventListener('keyup',e=>pressKey(e.key.toLowerCase(),false));
  addEventListener('blur',()=>keys.clear());
  document.getElementById('startBtn').addEventListener('click',()=>{
    started=true;document.getElementById('startScreen').classList.add('hidden');audio ||= (window.AudioContext||window.webkitAudioContext)?new (window.AudioContext||window.webkitAudioContext)():null;if(audio&&audio.state==='suspended')audio.resume();chirp(520);showToast('Welcome to Neon Bay. Your M4 is just behind you.');
  });
  document.getElementById('soundBtn').addEventListener('click',e=>{soundOn=!soundOn;e.currentTarget.innerHTML=soundOn?'♫ <span>SOUND</span>':'♫ <span>MUTED</span>';if(soundOn)chirp(650);});
  if(ui.action)ui.action.addEventListener('click',()=>{interact();chirp(520);});
  document.querySelectorAll('.dpad button,.boost-button').forEach(button=>{
    const key=button.dataset.key;
    const down=e=>{e.preventDefault();pressKey(key.toLowerCase(),true);};
    const up=e=>{e.preventDefault();pressKey(key.toLowerCase(),false);};
    button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('pointerleave',up);
  });
  updateMissionUI();updateAction();
  function loop(now){const dt=Math.min((now-last)/1000||0,0.04);last=now;update(dt);render();requestAnimationFrame(loop);}
  requestAnimationFrame(loop);
})();
