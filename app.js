/* Wayframe prototype 0.1
   GPS points are stored locally. Map matching uses the public OSRM demo endpoint
   for driving routes only; this is a prototype service, not a production SLA. */
(() => {
  const $ = (id) => document.getElementById(id);
  const map = L.map('map', { zoomControl: true }).setView([54.9783, -1.6178], 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);

  let rawPoints = [];
  let matchedPoints = [];
  let routeLine = null;
  let replayLine = null;
  let userMarker = null;
  let watchId = null;
  let recording = false;
  let paused = false;
  let startedAt = null;
  let elapsedBeforePause = 0;
  let timerHandle = null;
  let replayHandle = null;
  let currentJourney = null;
  let replayMarker = null;
  let lastSavedAt = 0;

  const storageKey = 'wayframe_journey_v1';
  const toast = (message) => {
    const el = $('toast'); el.textContent = message; el.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 3200);
  };
  const setStatus = (message) => $('appStatus').textContent = message;
  const haversine = (a,b) => {
    const R=6371, rad=x=>x*Math.PI/180;
    const dLat=rad(b.lat-a.lat), dLon=rad(b.lng-a.lng);
    const x=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
    return 2*R*Math.asin(Math.sqrt(x));
  };
  const distanceKm = (pts) => pts.slice(1).reduce((sum,p,i)=>sum+haversine(pts[i],p),0);
  const fmtTime = (seconds) => {
    const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=Math.floor(seconds%60);
    return h ? `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  };
  const setRecordState = (label, active=false) => {
    $('recordState').innerHTML = `<i></i> ${label}`;
    $('recordState').classList.toggle('active', active);
    $('mapMode').textContent = active ? 'RECORDING GPS' : 'MAP PREVIEW';
  };
  const updateStats = () => {
    $('distance').innerHTML = `${distanceKm(rawPoints).toFixed(1)} <small>km</small>`;
    $('pointCount').textContent = rawPoints.length;
    const elapsed = recording && !paused ? elapsedBeforePause + (Date.now()-startedAt)/1000 : elapsedBeforePause;
    $('elapsed').textContent = fmtTime(elapsed);
  };
  const drawRoute = (points, fit=true) => {
    if (routeLine) map.removeLayer(routeLine);
    if (replayLine) map.removeLayer(replayLine);
    if (replayMarker) map.removeLayer(replayMarker);
    if (!points || points.length < 2) return;
    routeLine = L.polyline(points.map(p=>[p.lat,p.lng]), {color:'#304d40',weight:5,opacity:.85,lineCap:'round',lineJoin:'round'}).addTo(map);
    const first=points[0], last=points[points.length-1];
    L.circleMarker([first.lat,first.lng],{radius:7,color:'#15242b',weight:2,fillColor:'#d9f36a',fillOpacity:1}).addTo(map);
    L.circleMarker([last.lat,last.lng],{radius:7,color:'#fff',weight:2,fillColor:'#e46d55',fillOpacity:1}).addTo(map);
    if (fit) map.fitBounds(routeLine.getBounds(),{padding:[35,35]});
    $('mapHint').textContent = `${distanceKm(points).toFixed(1)} km · ${points.length} route points`;
  };
  const saveLocal = () => {
    try {
      const data={name:$('journeyName').value,mode:$('transport').value,points:rawPoints,matched:matchedPoints,startedAt,elapsed:elapsedBeforePause,updatedAt:Date.now()};
      localStorage.setItem(storageKey,JSON.stringify(data));
    } catch(e) { toast('Could not save locally. Your browser storage may be full.'); }
  };
  const setJourneyReady = (name, points, matched=[]) => {
    currentJourney={name,points,matched};
    matchedPoints=matched;
    $('replayName').textContent=name || 'Your journey';
    $('replayDescription').textContent=`${distanceKm(matched.length>1?matched:points).toFixed(1)} km · ${points.length} GPS snapshots · Route ready to replay.`;
    $('replayDuration').textContent=`${distanceKm(matched.length>1?matched:points).toFixed(1)} KM`;
    $('replayStart').textContent=`START ${points[0] ? new Date(points[0].time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '—'}`;
    $('replayEnd').textContent=`FINISH ${points.length ? new Date(points[points.length-1].time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '—'}`;
    $('playBtn').disabled=points.length<2;
    $('exportBtn').disabled=points.length<2;
    $('downloadGpxBtn').disabled=points.length<2;
    $('progressBar').style.width='0%';
    drawRoute(matched.length>1?matched:points);
    saveLocal();
  };
  const addPoint = (position) => {
    const p={lat:position.coords.latitude,lng:position.coords.longitude,time:Date.now(),accuracy:position.coords.accuracy};
    if (!Number.isFinite(p.lat)||!Number.isFinite(p.lng)) return;
    const previous=rawPoints[rawPoints.length-1];
    if (previous) {
      const gap=haversine(previous,p);
      // Ignore near-identical drift while stationary, and implausible GPS jumps.
      if (gap < 0.008 && Date.now()-previous.time < 60000) return;
      const seconds=(p.time-previous.time)/1000;
      if (seconds>0 && gap/(seconds/3600)>220) { toast('Ignored an inaccurate GPS jump.'); return; }
    }
    rawPoints.push(p);
    if (userMarker) map.removeLayer(userMarker);
    userMarker=L.circleMarker([p.lat,p.lng],{radius:6,color:'#fff',weight:2,fillColor:'#e46d55',fillOpacity:1}).addTo(map);
    map.panTo([p.lat,p.lng],{animate:true,duration:.4});
    drawRoute(rawPoints,false); updateStats(); saveLocal();
    $('mapHint').textContent=`GPS accuracy ±${Math.round(p.accuracy||0)} m`;
  };
  const startRecording = () => {
    if (!('geolocation' in navigator)) return toast('This browser does not support location services.');
    if (!window.isSecureContext) return toast('Location recording requires HTTPS. Deploy to GitHub Pages first.');
    if (recording && paused) {
      paused=false; startedAt=Date.now(); recording=true;
      watchId=navigator.geolocation.watchPosition(addPoint,geoError,{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
      $('pauseBtn').textContent='Pause'; $('finishBtn').disabled=false;
      setRecordState('RECORDING',true); setStatus('Journey recording in progress'); startTimer(); toast('Recording resumed.'); return;
    }
    if (recording) return;
    rawPoints=[]; matchedPoints=[]; elapsedBeforePause=0; startedAt=Date.now(); recording=true; paused=false;
    $('journeyName').value=$('journeyName').value.trim()||'My journey';
    $('sessionTitle').textContent=$('journeyName').value;
    watchId=navigator.geolocation.watchPosition(addPoint,geoError,{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
    $('startBtn').disabled=true; $('pauseBtn').disabled=false; $('finishBtn').disabled=false;
    $('pauseBtn').textContent='Pause'; setRecordState('RECORDING',true); setStatus('Journey recording in progress');
    startTimer(); toast('Journey started. Keep Wayframe open or return to it regularly.');
  };
  const geoError = (err) => {
    const messages={1:'Location permission was denied. Allow location access in Safari settings.',2:'Your current location is unavailable. Try moving somewhere with a clearer GPS signal.',3:'Location request timed out. Waiting for another GPS update.'};
    toast(messages[err.code]||'Unable to read GPS location.');
  };
  const startTimer = () => {
    clearInterval(timerHandle); timerHandle=setInterval(updateStats,1000);
  };
  const pauseRecording = () => {
    if (!recording||paused) return;
    paused=true; elapsedBeforePause+=(Date.now()-startedAt)/1000;
    if (watchId!==null) navigator.geolocation.clearWatch(watchId);
    watchId=null; clearInterval(timerHandle); updateStats();
    $('pauseBtn').textContent='Resume'; setRecordState('PAUSED'); setStatus('Journey paused'); saveLocal();
  };
  const finishRecording = async () => {
    if (!recording) return;
    if (!paused) elapsedBeforePause+=(Date.now()-startedAt)/1000;
    if (watchId!==null) navigator.geolocation.clearWatch(watchId);
    watchId=null; recording=false; paused=false; clearInterval(timerHandle); updateStats();
    $('startBtn').disabled=false; $('pauseBtn').disabled=true; $('finishBtn').disabled=true;
    setRecordState('FINISHED'); setStatus('Journey saved on this device');
    if (rawPoints.length<2) { toast('Not enough GPS points yet. Keep recording for longer next time.'); saveLocal(); return; }
    toast('Journey saved. Reconstructing the route…');
    const reconstructed=await mapMatch(rawPoints,$('transport').value);
    setJourneyReady($('journeyName').value,rawPoints,reconstructed);
    toast(reconstructed.length>1?'Route reconstructed against mapped roads.':'Journey saved. Showing the recorded GPS trace.');
  };
  // Douglas-Peucker simplification keeps the route shape while reducing points.
  const perpendicularDistance=(p,a,b)=>{
    const x=p.lng,y=p.lat,dx=b.lng-a.lng,dy=b.lat-a.lat;
    if(dx===0&&dy===0)return Math.hypot(x-a.lng,y-a.lat);
    const t=Math.max(0,Math.min(1,((x-a.lng)*dx+(y-a.lat)*dy)/(dx*dx+dy*dy)));
    return Math.hypot(x-(a.lng+t*dx),y-(a.lat+t*dy));
  };
  const simplify=(points,tolerance=0.00015)=>{
    if(points.length<=2)return points;
    const keep=new Uint8Array(points.length);keep[0]=1;keep[points.length-1]=1;
    const stack=[[0,points.length-1]];
    while(stack.length){const [first,last]=stack.pop();let max=tolerance,index=-1;
      for(let i=first+1;i<last;i++){const d=perpendicularDistance(points[i],points[first],points[last]);if(d>max){max=d;index=i;}}
      if(index!==-1){keep[index]=1;stack.push([first,index],[index,last]);}
    }
    return points.filter((_,i)=>keep[i]);
  };
  const mapMatch = async (points, mode) => {
    // OSRM demo endpoint is driving-only. For other activities, preserve the GPS
    // trace and simplify it; do not snap walking, cycling or boat tracks to roads.
    if(mode!=='driving'&&mode!=='motorcycle') return simplify(points);
    if(points.length<2||points.length>100) return simplify(points);
    try{
      const coords=points.map(p=>`${p.lng},${p.lat}`).join(';');
      const url=`https://router.project-osrm.org/match/v1/driving/${coords}?geometries=geojson&overview=full&steps=false&tidy=true&gaps=ignore`;
      const response=await fetch(url);
      if(!response.ok)throw new Error('Match service unavailable');
      const result=await response.json();
      if(result.code!=='Ok'||!result.matchings?.length)throw new Error('No matching route');
      const coordsOut=result.matchings.flatMap(m=>m.geometry.coordinates).map(([lng,lat])=>({lat,lng}));
      return simplify(coordsOut,0.00008);
    }catch(e){console.warn('Map matching unavailable; retaining simplified GPS trace.',e);return simplify(points);}
  };
  const playReplay = () => {
    const pts=currentJourney?.matched?.length>1?currentJourney.matched:currentJourney?.points;
    if(!pts||pts.length<2)return;
    if(replayHandle)cancelAnimationFrame(replayHandle);
    if(replayLine)map.removeLayer(replayLine);
    if(replayMarker)map.removeLayer(replayMarker);
    const latlngs=pts.map(p=>[p.lat,p.lng]);
    replayLine=L.polyline([],{color:'#d9f36a',weight:6,opacity:1,lineCap:'round'}).addTo(map);
    const icon=L.divIcon({className:'',html:'<div class="route-pin"></div>',iconSize:[12,12],iconAnchor:[6,6]});
    replayMarker=L.marker(latlngs[0],{icon}).addTo(map);
    const duration=7000,start=performance.now();
    const step=(now)=>{
      const t=Math.min(1,(now-start)/duration),position=t*(latlngs.length-1),index=Math.floor(position),fraction=position-index;
      const partial=latlngs.slice(0,index+1);
      if(index<latlngs.length-1){const a=latlngs[index],b=latlngs[index+1];partial.push([a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction]);}
      replayLine.setLatLngs(partial);
      if(partial.length)replayMarker.setLatLng(partial[partial.length-1]);
      $('progressBar').style.width=`${t*100}%`;
      if(t<1)replayHandle=requestAnimationFrame(step);
    };
    replayHandle=requestAnimationFrame(step);
  };
  const exportVideo = async () => {
    const pts=currentJourney?.matched?.length>1?currentJourney.matched:currentJourney?.points;
    if(!pts||pts.length<2)return;
    if(!HTMLCanvasElement.prototype.captureStream||!window.MediaRecorder)return toast('Video export is not supported by this browser. Try desktop Chrome.');
    const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
    const ctx=canvas.getContext('2d');const stream=canvas.captureStream(30);
    let mime='video/webm;codecs=vp9';if(!MediaRecorder.isTypeSupported(mime))mime='video/webm';
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
    const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onstop=()=>{
      const blob=new Blob(chunks,{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=`${(currentJourney.name||'wayframe-journey').replace(/[^a-z0-9-_]/gi,'-')}.webm`;a.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);toast('Your journey video has been exported.');
      $('exportBtn').disabled=false;$('exportBtn').textContent='Export video';
    };
    $('exportBtn').disabled=true;$('exportBtn').textContent='Rendering…';
    recorder.start();
    const lats=pts.map(p=>p.lat),lngs=pts.map(p=>p.lng),minLat=Math.min(...lats),maxLat=Math.max(...lats),minLng=Math.min(...lngs),maxLng=Math.max(...lngs);
    const pad=100,scale=Math.min((canvas.width-pad*2)/Math.max(maxLng-minLng,.001),(canvas.height-pad*2)/Math.max(maxLat-minLat,.001));
    const xy=p=>[pad+(p.lng-minLng)*scale,canvas.height-pad-(p.lat-minLat)*scale];
    const duration=7000,start=performance.now();
    const draw=(now)=>{
      const t=Math.min(1,(now-start)/duration),count=Math.max(2,Math.floor(t*(pts.length-1))+1);
      ctx.fillStyle='#14232d';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#a7b6ad';ctx.font='500 22px sans-serif';ctx.fillText('WAYFRAME  /  JOURNEY REPLAY',70,65);
      ctx.fillStyle='#fff';ctx.font='700 42px sans-serif';ctx.fillText((currentJourney.name||'My journey').slice(0,35),70,125);
      ctx.strokeStyle='#d9f36a';ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();
      for(let i=0;i<count;i++){const [x,y]=xy(pts[i]);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
      if(count<pts.length){const [x1,y1]=xy(pts[count-1]),[x2,y2]=xy(pts[count]);const f=t*(pts.length-1)-(count-1);ctx.lineTo(x1+(x2-x1)*f,y1+(y2-y1)*f);}
      ctx.stroke();
      const [x,y]=xy(pts[Math.min(count-1,pts.length-1)]);ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#a7b6ad';ctx.font='20px sans-serif';ctx.fillText(`${distanceKm(pts).toFixed(1)} km`,70,canvas.height-55);
      if(t<1)requestAnimationFrame(draw);else setTimeout(()=>recorder.stop(),500);
    };
    requestAnimationFrame(draw);
  };
  const downloadGpx = () => {
    const pts=currentJourney?.points;if(!pts?.length)return;
    const esc=s=>String(s).replace(/[<>&'"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));
    const trk=pts.map(p=>`<trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.time).toISOString()}</time></trkpt>`).join('');
    const xml=`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Wayframe" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(currentJourney.name)}</name><trkseg>${trk}</trkseg></trk></gpx>`;
    downloadBlob(new Blob([xml],{type:'application/gpx+xml'}),`${currentJourney.name.replace(/[^a-z0-9-_]/gi,'-')}.gpx`);
  };
  const downloadBlob=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);};
  const importGpx = async (file) => {
    try{
      const text=await file.text(),doc=new DOMParser().parseFromString(text,'application/xml');
      if(doc.querySelector('parsererror'))throw new Error('Invalid GPX');
      const points=[...doc.querySelectorAll('trkpt, rtept, wpt')].map(el=>({lat:Number(el.getAttribute('lat')),lng:Number(el.getAttribute('lon')),time:Date.parse(el.querySelector('time')?.textContent||'')||Date.now(),accuracy:0})).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng));
      if(points.length<2)throw new Error('The GPX file needs at least two track points.');
      rawPoints=simplify(points,0.00003);$('journeyName').value=file.name.replace(/\.gpx$/i,'');$('sessionTitle').textContent=$('journeyName').value;
      toast('GPX imported. Matching route…');
      const matched=await mapMatch(rawPoints,$('transport').value);
      setJourneyReady($('journeyName').value,rawPoints,matched);setRecordState('IMPORTED');setStatus('Imported journey ready');
    }catch(e){toast(e.message||'Could not read that GPX file.');}
    $('gpxInput').value='';
  };
  const sampleJourney = async () => {
    // Illustrative route in the North York Moors; real road matching is attempted.
    rawPoints=[
      {lat:54.4782,lng:-0.6148,time:Date.now()-7200000,accuracy:12},
      {lat:54.4438,lng:-0.7150,time:Date.now()-6300000,accuracy:15},
      {lat:54.3980,lng:-0.7860,time:Date.now()-5400000,accuracy:10},
      {lat:54.3650,lng:-0.8620,time:Date.now()-4500000,accuracy:18},
      {lat:54.3340,lng:-0.9540,time:Date.now()-3600000,accuracy:14},
      {lat:54.3020,lng:-1.0200,time:Date.now()-2700000,accuracy:13}
    ];
    $('journeyName').value='North York Moors escape';$('transport').value='driving';$('sessionTitle').textContent=$('journeyName').value;
    const matched=await mapMatch(rawPoints,'driving');setJourneyReady($('journeyName').value,rawPoints,matched);
    setRecordState('SAMPLE');setStatus('Sample journey loaded');toast('Sample journey loaded. Press Play replay.');
  };
  const restore = () => {
    try{
      const data=JSON.parse(localStorage.getItem(storageKey)||'null');
      if(!data?.points?.length)return;
      rawPoints=data.points;matchedPoints=data.matched||[];$('journeyName').value=data.name||'My journey';$('transport').value=data.mode||'driving';
      $('sessionTitle').textContent=$('journeyName').value;
      setJourneyReady($('journeyName').value,rawPoints,matchedPoints);setRecordState('SAVED');setStatus('Previous journey restored from this device');
      updateStats();
    }catch(e){console.warn('Could not restore saved journey',e);}
  };
  $('startBtn').addEventListener('click',startRecording);
  $('pauseBtn').addEventListener('click',()=>paused?startRecording():pauseRecording());
  $('finishBtn').addEventListener('click',finishRecording);
  $('sampleBtn').addEventListener('click',sampleJourney);
  $('playBtn').addEventListener('click',playReplay);
  $('exportBtn').addEventListener('click',exportVideo);
  $('downloadGpxBtn').addEventListener('click',downloadGpx);
  $('gpxInput').addEventListener('change',e=>{if(e.target.files[0])importGpx(e.target.files[0]);});
  $('journeyName').addEventListener('input',()=>{$('sessionTitle').textContent=$('journeyName').value||'New journey';});
  $('locateBtn').addEventListener('click',()=>{
    if(!navigator.geolocation)return toast('Location is unavailable.');
    navigator.geolocation.getCurrentPosition(pos=>map.setView([pos.coords.latitude,pos.coords.longitude],14),geoError,{enableHighAccuracy:true,timeout:10000});
  });
  window.addEventListener('beforeunload',()=>{if(watchId!==null)navigator.geolocation.clearWatch(watchId);});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
  restore();
  setTimeout(()=>map.invalidateSize(),250);
})();
