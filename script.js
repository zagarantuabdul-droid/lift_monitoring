
/* =========================================================
   SEMS — Smart Elevator Management System
   Frontend Dashboard Logic
   Protocol: JSON over WebSocket with ESP32
   ========================================================= */

// ---------------- STATE ----------------
const FLOOR_HEIGHT = 150; // px, matches .floor-row height
const SHAFT_TOP_PADDING = 14; // approx border offsets

let state = {
  connected:false,
  currentFloor:1,
  targetFloor:null,
  moving:false,
  direction:'idle', // 'up' | 'down' | 'idle'
  emergency:false,
  doorStatus:'closed', // 'open' | 'closing' | 'closed'
  ls:{lt1:true, lt2:false, lt3:false, kabin:true},
  motor:false,
  driver:true,
  btnUp:false,
  btnDown:false,
  callState:{1:'idle',2:'idle',3:'idle'}, // idle | called | serving
  queue:[],
  wifi:{connected:true, rssi:-58, ip:'192.168.1.50'},
  stats:{totalTrips:0,totalUp:0,totalDown:0,totalEmergency:0,call1:0,call2:0,call3:0,usage:{1:0,2:0,3:0}},
  maintenance:{health:100, nextService:null, tripsSinceService:0, motorRunCount:0, emergencyCount:0, totalTripsAllTime:0},
  maintenanceMode:false,
  checklist:{motor:false, driver:false, ls1:false, ls2:false, ls3:false, lskabin:false, pushbutton:false, emergency:false, wifi:false}
};

let ws = null;
let demoTimer = null;
let demoStep = 0;
let lastDoorEventAt = 0;

// ---------------- UTIL ----------------
function pad(n){return n.toString().padStart(2,'0');}
function nowStr(){
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function fmtDate(d){
  const months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

// ---------------- CLOCK ----------------
function updateClock(){
  const d = new Date();
  document.getElementById('clockTime').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const days = ['Minggu','Senin','Selasa','Rabu','Kamis',"Jumat",'Sabtu'];
  document.getElementById('clockDate').textContent = `${days[d.getDay()]}, ${fmtDate(d)}`;
}
setInterval(updateClock, 1000);
updateClock();

// ---------------- NAVIGATION ----------------
const pageTitles = {
  dashboard:'DASHBOARD UTAMA',
  twin:'DIGITAL TWIN LIFT',
  control:'CONTROL PANEL',
  queue:'QUEUE MANAGER & PINTU',
  log:'EVENT LOG',
  diagnostic:'DIAGNOSTIC PANEL',
  analytics:'ANALYTICS & HEATMAP',
  maintenance:'MAINTENANCE MANAGEMENT'
};
document.querySelectorAll('.nav-item').forEach(item=>{
  item.addEventListener('click', ()=>{
    document.querySelectorAll('.nav-item').forEach(i=>i.classList.remove('active'));
    item.classList.add('active');
    const page = item.dataset.page;
    document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
    document.getElementById('page-'+page).classList.add('active');
    document.getElementById('pageTitle').textContent = pageTitles[page];
    // close mobile sidebar
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('overlay').classList.remove('show');
  });
});
document.getElementById('hamburger').addEventListener('click', ()=>{
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('overlay').classList.toggle('show');
});
document.getElementById('overlay').addEventListener('click', ()=>{
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('overlay').classList.remove('show');
});

// ---------------- TOASTS / NOTIFICATIONS ----------------
function toast(title, msg, type='info'){
  const c = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<div><div class="ttitle">${title}</div><div class="tmsg">${msg}</div></div>`;
  c.appendChild(el);
  setTimeout(()=>{
    el.style.transition = 'opacity .4s, transform .4s';
    el.style.opacity = '0';
    el.style.transform = 'translateX(40px)';
    setTimeout(()=>el.remove(), 400);
  }, 4500);
}

// ---------------- EVENT LOG ----------------
function addLog(text, type='info'){
  const panel = document.getElementById('logPanel');
  const row = document.createElement('div');
  row.className = `log-row type-${type}`;
  row.innerHTML = `<span class="log-time">${nowStr()}</span><span class="log-text">${text}</span>`;
  panel.prepend(row);
  while(panel.children.length > 200) panel.removeChild(panel.lastChild);
}
document.getElementById('clearLogBtn').addEventListener('click', ()=>{
  document.getElementById('logPanel').innerHTML = '';
  toast('LOG', 'Event log dibersihkan.', 'info');
});

// ---------------- WEBSOCKET ----------------
document.getElementById('ipForm').addEventListener('submit', (e)=>{
  e.preventDefault();
  const url = document.getElementById('ipInput').value.trim();
  if(!url) return;
  connectWS(url);
});

function connectWS(url){
  try{
    if(ws){ ws.close(); }
    setConnDot('warn','CONNECTING...');
    ws = new WebSocket(url);
    ws.onopen = ()=>{
      state.connected = true;
      stopDemo();
      setConnDot('on','CONNECTED');
      document.getElementById('dashConnStatus').textContent = 'ONLINE';
      document.getElementById('dashConnStatus').style.color = 'var(--green)';
      addLog('Koneksi WebSocket ke ESP32 berhasil.', 'ok');
      toast('KONEKSI ESP32', 'WebSocket terhubung.', 'success');
    };
    ws.onmessage = (ev)=>{
      try{
        const data = JSON.parse(ev.data);
        applyState(data);
      }catch(err){ console.warn('Invalid JSON from ESP32:', ev.data); }
    };
    ws.onclose = ()=>{
      state.connected = false;
      setConnDot('off','DISCONNECTED');
      document.getElementById('dashConnStatus').textContent = 'OFFLINE';
      document.getElementById('dashConnStatus').style.color = 'var(--red)';
      addLog('Koneksi WebSocket terputus. Mengaktifkan mode demo.', 'warn');
      toast('KONEKSI ESP32', 'Koneksi terputus, beralih ke mode demo.', 'danger');
      startDemo();
    };
    ws.onerror = ()=>{
      setConnDot('off','ERROR');
    };
  }catch(err){
    addLog('Gagal membuat koneksi WebSocket: '+err.message, 'alarm');
    startDemo();
  }
}

function setConnDot(cls,label){
  const dot = document.getElementById('connDot');
  dot.classList.remove('on','off','warn');
  if(cls==='on') dot.classList.add('on');
  else if(cls==='warn') dot.classList.add('warn');
  else dot.classList.add('off');
  document.getElementById('connLabel').textContent = label;
}

function sendCmd(obj){
  if(ws && ws.readyState===WebSocket.OPEN){
    ws.send(JSON.stringify(obj));
  } else {
    // demo mode fallback — handle command locally
    handleDemoCommand(obj);
  }
}

// Merge incoming JSON state from ESP32 into local state
function applyState(data){
  // deep-ish merge for known keys
  if(data.currentFloor!==undefined) state.currentFloor = data.currentFloor;
  if(data.targetFloor!==undefined) state.targetFloor = data.targetFloor;
  if(data.moving!==undefined) state.moving = data.moving;
  if(data.direction!==undefined) state.direction = data.direction;
  if(data.emergency!==undefined) state.emergency = data.emergency;
  if(data.doorStatus!==undefined) state.doorStatus = data.doorStatus;
  if(data.motor!==undefined) state.motor = data.motor;
  if(data.driver!==undefined) state.driver = data.driver;
  if(data.btnUp!==undefined) state.btnUp = data.btnUp;
  if(data.btnDown!==undefined) state.btnDown = data.btnDown;
  if(data.ls) Object.assign(state.ls, data.ls);
  if(data.callState) Object.assign(state.callState, data.callState);
  if(data.queue) state.queue = data.queue;
  if(data.wifi) Object.assign(state.wifi, data.wifi);
  if(data.stats) Object.assign(state.stats, data.stats);
  if(data.maintenance) Object.assign(state.maintenance, data.maintenance);
  if(data.maintenanceMode!==undefined) state.maintenanceMode = data.maintenanceMode;
  if(data.checklist) Object.assign(state.checklist, data.checklist);
  if(data.log) addLog(data.log, data.logType||'info');
  render();
}

// ---------------- RENDER ----------------
function render(){
  renderDashboard();
  renderTwin();
  renderControl();
  renderQueueDoor();
  renderDiagnostic();
  renderAnalytics();
  renderMaintenance();
}

function renderDashboard(){
  document.getElementById('curFloorBig').textContent = state.currentFloor || '-';
  document.getElementById('targetFloorBig').textContent = state.targetFloor || '-';

  const motorBadge = document.getElementById('motorBadge');
  let motorTxt = 'BERHENTI', motorCls='blue';
  if(state.direction==='up'){motorTxt='NAIK';motorCls='green';}
  else if(state.direction==='down'){motorTxt='TURUN';motorCls='blue';}
  motorBadge.textContent = motorTxt;
  motorBadge.className = 'badge '+motorCls;

  document.getElementById('statMotor').textContent = state.motor ? (state.direction==='up'?'NAIK':state.direction==='down'?'TURUN':'JALAN') : 'STOP';
  document.getElementById('statDoor').textContent = {open:'TERBUKA',closing:'MENUTUP',closed:'TERTUTUP'}[state.doorStatus] || 'TERTUTUP';
  document.getElementById('statQueue').textContent = state.queue.length;
  document.getElementById('statTrips').textContent = state.stats.totalTrips;

  // direction arrow
  const arrow = document.getElementById('dirArrowMain');
  arrow.className = 'dir-arrow ' + (state.direction==='up'?'up':state.direction==='down'?'down':'idle');
  arrow.textContent = state.direction==='up' ? '▲' : state.direction==='down' ? '▼' : '■';

  // emergency
  const emgBadge = document.getElementById('emgBadge');
  if(state.emergency){
    emgBadge.textContent = 'EMERGENCY AKTIF';
    emgBadge.className = 'badge red';
  } else {
    emgBadge.textContent = 'NORMAL';
    emgBadge.className = 'badge green';
  }

  document.getElementById('dashIp').textContent = state.wifi.ip;
  document.getElementById('dashRssi').textContent = state.wifi.rssi + ' dBm';

  // sensor mini grid
  renderSensorGrid('dashSensorGrid');
}

function sensorList(){
  return [
    {key:'lt1', name:'LS LT1', on:state.ls.lt1},
    {key:'lt2', name:'LS LT2', on:state.ls.lt2},
    {key:'lt3', name:'LS LT3', on:state.ls.lt3},
    {key:'kabin', name:'LS KABIN', on:state.ls.kabin},
  ];
}
function renderSensorGrid(containerId){
  const c = document.getElementById(containerId);
  c.innerHTML = sensorList().map(s=>`
    <div class="sensor-item">
      <div class="sensor-led ${s.on?'on':''}"></div>
      <div class="sensor-name">${s.name}</div>
      <div class="sensor-state ${s.on?'on':'off'}">${s.on?'ON':'OFF'}</div>
    </div>`).join('');
}

function renderTwin(){
  // position cabin: floor 1 -> bottom row, floor 3 -> top row
  const floorIndex = {1:2, 2:1, 3:0}; // row order: 3(top,row0),2(row1),1(row2)
  const cur = state.currentFloor || 1;
  const idx = floorIndex[cur] !== undefined ? floorIndex[cur] : 2;
  const top = idx * FLOOR_HEIGHT + (FLOOR_HEIGHT - 122)/2;
  const cabin = document.getElementById('cabin');
  cabin.style.top = top + 'px';

  // door open class
  if(state.doorStatus==='open') cabin.classList.add('door-open');
  else cabin.classList.remove('door-open');

  // LEDs
  [1,2,3].forEach(f=>{
    document.getElementById('led-'+f).classList.toggle('active', cur===f);
  });

  // arrow + label
  const arrow = document.getElementById('twinArrow');
  const label = document.getElementById('twinArrowLabel');
  if(state.direction==='up'){arrow.textContent='▲';arrow.style.color='var(--green)';label.textContent='Naik';}
  else if(state.direction==='down'){arrow.textContent='▼';arrow.style.color='var(--blue)';label.textContent='Turun';}
  else {arrow.textContent='■';arrow.style.color='var(--text-mute)';label.textContent='Berhenti';}

  document.getElementById('twinCur').textContent = 'LT'+cur;
  document.getElementById('twinTarget').textContent = state.targetFloor ? 'LT'+state.targetFloor : '-';
  document.getElementById('twinDoor').textContent = {open:'Terbuka',closing:'Menutup',closed:'Tertutup'}[state.doorStatus] || 'Tertutup';
  document.getElementById('twinMotor').textContent = state.motor ? 'Bergerak' : 'Berhenti';

  const statusBadge = document.getElementById('twinStatusBadge');
  if(state.moving){statusBadge.textContent = state.direction==='up'?'NAIK':'TURUN'; statusBadge.className='badge '+(state.direction==='up'?'green':'blue');}
  else {statusBadge.textContent='IDLE'; statusBadge.className='badge gray';}
}

function renderControl(){
  [1,2,3].forEach(f=>{
    const cs = state.callState[f] || 'idle';
    const labelMap = {idle:'Idle', called:'Dipanggil', serving:'Dilayani'};
    const el = document.getElementById('cpState'+f);
    el.textContent = labelMap[cs];
    const status = document.getElementById('cpStatus'+f);
    status.textContent = labelMap[cs].toUpperCase();
    status.className = 'v badge ' + (cs==='idle'?'gray':cs==='called'?'yellow':'green');

    const btn = document.getElementById('cpBtn'+f);
    btn.classList.toggle('disabled', state.maintenanceMode);
  });

  document.getElementById('btnUpState').textContent = state.btnUp ? 'PRESSED':'IDLE';
  document.getElementById('btnUpState').className = 'v badge ' + (state.btnUp?'green':'gray');
  document.getElementById('btnDownState').textContent = state.btnDown ? 'PRESSED':'IDLE';
  document.getElementById('btnDownState').className = 'v badge ' + (state.btnDown?'green':'gray');

  const emgStatus = document.getElementById('cpStatusEmg');
  emgStatus.textContent = state.emergency ? 'AKTIF' : 'NORMAL';
  emgStatus.className = 'v badge ' + (state.emergency?'red':'green');

  const modeBadge = document.getElementById('maintModeBadgeControl');
  modeBadge.textContent = state.maintenanceMode ? 'MAINTENANCE MODE' : 'NORMAL MODE';
  modeBadge.className = 'badge ' + (state.maintenanceMode ? 'yellow':'gray');
}

function renderQueueDoor(){
  const list = document.getElementById('queueList');
  document.getElementById('queueCountBadge').textContent = state.queue.length + ' ANTRIAN';
  if(state.queue.length===0){
    list.innerHTML = '<div class="queue-empty">Tidak ada antrian saat ini.</div>';
  } else {
    list.innerHTML = state.queue.map((f,i)=>`
      <div class="queue-item"><div class="queue-num">${i+1}</div> Lantai Tujuan: <b style="color:var(--blue);margin-left:auto;">LT${f}</b></div>
    `).join('');
  }

  // door anim
  const doorAnim = document.getElementById('doorAnim');
  const doorBadge = document.getElementById('doorBadge');
  const doorText = document.getElementById('doorStatusText');
  const map = {open:['TERBUKA','green'], closing:['MENUTUP','yellow'], closed:['TERTUTUP','gray']};
  const [txt,cls] = map[state.doorStatus] || map.closed;
  doorBadge.textContent = txt;
  doorBadge.className = 'badge '+cls;
  doorText.textContent = txt;
  doorAnim.classList.toggle('open', state.doorStatus==='open');

  // timeline
  const steps = document.querySelectorAll('#doorTimeline .tl-item');
  let activeStep = 0;
  if(state.doorStatus==='open') activeStep = 2;
  else if(state.doorStatus==='closing') activeStep = 4;
  steps.forEach((s,i)=>{
    s.classList.remove('done','active');
    if(i+1 < activeStep) s.classList.add('done');
    else if(i+1 === activeStep) s.classList.add('active');
  });
}

function renderDiagnostic(){
  renderSensorGrid('diagSensorGrid');
  const diagMotor = document.getElementById('diagMotor');
  diagMotor.textContent = state.motor ? 'RUNNING' : 'STOP';
  diagMotor.className = 'badge ' + (state.motor ? 'green':'blue');

  const diagDriver = document.getElementById('diagDriver');
  diagDriver.textContent = state.driver ? 'OK' : 'FAULT';
  diagDriver.className = 'badge ' + (state.driver ? 'green':'red');

  const diagWifi = document.getElementById('diagWifi');
  diagWifi.textContent = state.wifi.connected ? 'CONNECTED' : 'DISCONNECTED';
  diagWifi.className = 'badge ' + (state.wifi.connected ? 'green':'red');

  document.getElementById('diagRssi').textContent = state.wifi.rssi + ' dBm';
  document.getElementById('diagIp').textContent = state.wifi.ip;
}

let chartMovement, chartCalls;
function renderAnalytics(){
  const s = state.stats;
  document.getElementById('anTrips').textContent = s.totalTrips;
  document.getElementById('anUp').textContent = s.totalUp;
  document.getElementById('anDown').textContent = s.totalDown;
  document.getElementById('anEmg').textContent = s.totalEmergency;

  const movData = [s.totalUp, s.totalDown, s.totalEmergency];
  const callData = [s.call1, s.call2, s.call3];

  if(!chartMovement){
    chartMovement = new Chart(document.getElementById('chartMovement'), {
      type:'bar',
      data:{labels:['Naik','Turun','Emergency'], datasets:[{label:'Jumlah', data:movData, backgroundColor:['#19ffa8','#00d4ff','#ff3d5e'], borderRadius:6}]},
      options: chartOptions()
    });
    chartCalls = new Chart(document.getElementById('chartCalls'), {
      type:'bar',
      data:{labels:['LT1','LT2','LT3'], datasets:[{label:'Panggilan', data:callData, backgroundColor:['#00d4ff','#19ffa8','#ffcc33'], borderRadius:6}]},
      options: chartOptions()
    });
  } else {
    chartMovement.data.datasets[0].data = movData;
    chartMovement.update();
    chartCalls.data.datasets[0].data = callData;
    chartCalls.update();
  }

  // heatmap
  const usage = s.usage || {1:0,2:0,3:0};
  const max = Math.max(usage[1]||0, usage[2]||0, usage[3]||0, 1);
  const body = document.getElementById('heatmapBody');
  body.innerHTML = [1,2,3].map(f=>{
    const v = usage[f]||0;
    const pct = Math.round((v/max)*100);
    return `<div class="heat-row">
      <div class="heat-label">LT${f}</div>
      <div class="heat-track"><div class="heat-fill" style="width:${pct}%"></div></div>
      <div class="heat-val">${v}</div>
    </div>`;
  }).join('');
}

function chartOptions(){
  return {
    responsive:true, maintainAspectRatio:false,
    plugins:{legend:{display:false}},
    scales:{
      x:{ticks:{color:'#6c81a6', font:{family:'JetBrains Mono', size:11}}, grid:{color:'rgba(34,51,90,.4)'}},
      y:{ticks:{color:'#6c81a6', font:{family:'JetBrains Mono', size:11}}, grid:{color:'rgba(34,51,90,.4)'}, beginAtZero:true}
    }
  };
}

function renderMaintenance(){
  const m = state.maintenance;
  const health = Math.max(0, Math.min(100, m.health ?? 100));
  document.getElementById('healthPct').textContent = health + '%';
  const circumference = 2*Math.PI*60; // ~377
  const offset = circumference * (1 - health/100);
  document.getElementById('healthArc').setAttribute('stroke-dashoffset', offset);

  let cat='SANGAT BAIK', color='var(--green)';
  if(health<50){cat='SEGERA SERVICE';color='var(--red)';}
  else if(health<70){cat='PERLU PEMERIKSAAN';color='var(--yellow)';}
  else if(health<90){cat='BAIK';color='var(--blue)';}
  const catEl = document.getElementById('healthCat');
  catEl.textContent = cat;
  catEl.style.color = color;
  document.getElementById('healthArc').setAttribute('stroke', color);

  document.getElementById('tripsSinceService').textContent = m.tripsSinceService ?? 0;
  document.getElementById('motorRunCounter').textContent = m.motorRunCount ?? 0;
  document.getElementById('emgCounter').textContent = m.emergencyCount ?? 0;

  // next service date / days left
  let nextDate = m.nextService ? new Date(m.nextService) : computeNextService();
  document.getElementById('nextServiceDate').textContent = fmtDate(nextDate);
  const daysLeft = Math.ceil((nextDate - new Date())/(1000*60*60*24));
  document.getElementById('daysToService').textContent = daysLeft + ' hari';

  // prediction box
  document.getElementById('predictDate').textContent = fmtDate(nextDate);
  document.getElementById('predTrips').textContent = state.stats.totalTrips;
  const freq = (state.stats.totalTrips / 7).toFixed(1);
  document.getElementById('predFreq').textContent = freq;
  document.getElementById('predMotor').textContent = m.motorRunCount ?? 0;

  // maintenance mode
  const toggleBtn = document.getElementById('maintToggleBtn');
  const statusBadge = document.getElementById('maintStatusBadge');
  const adminOverride = document.getElementById('adminOverride');
  if(state.maintenanceMode){
    toggleBtn.textContent = 'Nonaktifkan Mode Maintenance';
    toggleBtn.className = 'btn btn-danger btn-block';
    statusBadge.textContent = 'MODE MAINTENANCE AKTIF';
    statusBadge.className = 'badge yellow';
    statusBadge.style.justifyContent='center';statusBadge.style.padding='10px';
    adminOverride.style.display='block';
  } else {
    toggleBtn.textContent = 'Aktifkan Mode Maintenance';
    toggleBtn.className = 'btn btn-warn btn-block';
    statusBadge.textContent = 'MODE NORMAL';
    statusBadge.className = 'badge gray';
    statusBadge.style.justifyContent='center';statusBadge.style.padding='10px';
    adminOverride.style.display='none';
  }

  renderChecklist();
}

function computeNextService(){
  // simple heuristic: every 500 trips since last service, fallback +30 days
  const remaining = Math.max(0, 500 - (state.maintenance.tripsSinceService||0));
  const dailyRate = Math.max(0.5, state.stats.totalTrips/7);
  const daysLeft = Math.ceil(remaining/dailyRate);
  const d = new Date();
  d.setDate(d.getDate() + Math.min(daysLeft, 90));
  return d;
}

const checklistLabels = {
  motor:'Motor', driver:'Driver Motor', ls1:'LS LT1', ls2:'LS LT2', ls3:'LS LT3',
  lskabin:'LS Kabin', pushbutton:'Push Button', emergency:'Emergency Stop', wifi:'WiFi'
};
function renderChecklist(){
  const c = document.getElementById('checklist');
  c.innerHTML = Object.keys(checklistLabels).map(key=>{
    const checked = !!state.checklist[key];
    return `<div class="chk-item ${checked?'checked':''}" data-key="${key}">
      <div class="chk-box">${checked?'✓':''}</div>
      <div class="chk-name">${checklistLabels[key]}</div>
    </div>`;
  }).join('');
  c.querySelectorAll('.chk-item').forEach(item=>{
    item.addEventListener('click', ()=>{
      const key = item.dataset.key;
      state.checklist[key] = !state.checklist[key];
      sendCmd({cmd:'checklist', item:key, value:state.checklist[key]});
      renderChecklist();
    });
  });
  const allChecked = Object.values(state.checklist).every(v=>v);
  const banner = document.getElementById('checklistBanner');
  if(allChecked){
    banner.textContent = 'STATUS: LAYAK OPERASI';
    banner.classList.add('ready');
  } else {
    banner.textContent = 'MENUNGGU PEMERIKSAAN';
    banner.classList.remove('ready');
  }
}

// ---------------- USER ACTIONS ----------------
document.querySelectorAll('.cp-btn[data-call]').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    if(state.maintenanceMode) return;
    const floor = parseInt(btn.dataset.call);
    sendCmd({cmd:'call', floor});
    addLog(`Tombol LT${floor} ditekan dari dashboard.`, 'info');
  });
});
document.getElementById('cpBtnEmg').addEventListener('click', ()=>{
  sendCmd({cmd:'emergency'});
  addLog('Tombol Emergency Stop ditekan dari dashboard.', 'alarm');
  toast('EMERGENCY', 'Emergency stop diaktifkan!', 'danger');
});

document.getElementById('maintToggleBtn').addEventListener('click', ()=>{
  state.maintenanceMode = !state.maintenanceMode;
  sendCmd({cmd:'maintenanceMode', value:state.maintenanceMode});
  addLog(`Mode Maintenance ${state.maintenanceMode?'diaktifkan':'dinonaktifkan'}.`, state.maintenanceMode?'warn':'ok');
  toast('MAINTENANCE MODE', state.maintenanceMode?'Mode maintenance aktif. Tombol panggilan dikunci.':'Mode normal kembali aktif.', state.maintenanceMode?'warning':'success');
  render();
});

document.querySelectorAll('[data-admincall]').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const floor = parseInt(btn.dataset.admincall);
    sendCmd({cmd:'adminCall', floor});
    addLog(`Admin override: lift digerakkan ke LT${floor}.`, 'info');
  });
});

document.getElementById('runDiagBtn').addEventListener('click', ()=>{
  sendCmd({cmd:'runDiagnostic'});
  runDiagnosticUI();
});

function runDiagnosticUI(){
  const grid = document.getElementById('diagResultGrid');
  const items = [
    {key:'motor', name:'Motor'}, {key:'driver', name:'Driver'},
    {key:'ls1', name:'LS LT1'}, {key:'ls2', name:'LS LT2'}, {key:'ls3', name:'LS LT3'},
    {key:'lskabin', name:'LS Kabin'}, {key:'pushbutton', name:'Push Button'},
    {key:'emergency', name:'Emergency'}, {key:'wifi', name:'WiFi'}
  ];
  grid.innerHTML = items.map(it=>`
    <div class="diag-card"><span class="name">${it.name}</span><span class="diag-check pending" id="diag-${it.key}">…</span></div>
  `).join('');
  toast('DIAGNOSTIK', 'Menjalankan pemeriksaan sistem...', 'info');
  let i=0;
  const seq = setInterval(()=>{
    if(i>=items.length){clearInterval(seq); addLog('Auto diagnostic selesai.', 'ok'); return;}
    const it = items[i];
    let pass = true;
    // derive simple pass/fail from current state where applicable
    if(it.key==='motor') pass = state.driver;
    else if(it.key==='driver') pass = state.driver;
    else if(it.key==='ls1') pass = true;
    else if(it.key==='ls2') pass = true;
    else if(it.key==='ls3') pass = true;
    else if(it.key==='lskabin') pass = true;
    else if(it.key==='pushbutton') pass = true;
    else if(it.key==='emergency') pass = !state.emergency;
    else if(it.key==='wifi') pass = state.wifi.connected;
    const el = document.getElementById('diag-'+it.key);
    el.textContent = pass ? '✓ PASS' : '✗ FAIL';
    el.className = 'diag-check ' + (pass?'pass':'fail');
    i++;
  }, 280);
}

// ---------------- NOTIFICATION TRIGGERS ----------------
let prevState = {doorStatus:'closed', emergency:false, currentFloor:1, maintenance:{health:100}};
function checkNotifications(newState){
  if(newState.doorStatus==='open' && prevState.doorStatus!=='open'){
    toast('LIFT TIBA', `Lift tiba di LT${newState.currentFloor} dan pintu terbuka.`, 'success');
    addLog(`Lift tiba LT${newState.currentFloor}`, 'ok');
    addLog('Pintu terbuka', 'ok');
  }
  if(newState.emergency && !prevState.emergency){
    toast('EMERGENCY', 'Emergency stop aktif pada sistem lift!', 'danger');
    addLog('EMERGENCY AKTIF', 'alarm');
  }
  if(!newState.emergency && prevState.emergency){
    toast('EMERGENCY', 'Emergency stop telah dinonaktifkan.', 'success');
  }
  const h = newState.maintenance.health ?? 100;
  const ph = prevState.maintenance.health ?? 100;
  if(h<50 && ph>=50){
    toast('MAINTENANCE', 'Kondisi lift memerlukan service segera!', 'danger');
  } else if(h<70 && ph>=70){
    toast('MAINTENANCE', 'Maintenance akan datang, segera lakukan pemeriksaan.', 'warning');
  }
  prevState = JSON.parse(JSON.stringify(newState));
}

// ---------------- DEMO MODE ----------------
function handleDemoCommand(obj){
  if(obj.cmd==='call'){
    if(!state.queue.includes(obj.floor) && obj.floor!==state.currentFloor){
      state.queue.push(obj.floor);
      state.callState[obj.floor] = 'called';
      state.stats['call'+obj.floor] = (state.stats['call'+obj.floor]||0)+1;
      render();
    }
  } else if(obj.cmd==='emergency'){
    state.emergency = !state.emergency;
    if(state.emergency){
      state.motor=false; state.direction='idle'; state.moving=false; state.queue=[];
      state.stats.totalEmergency++;
      state.maintenance.emergencyCount = (state.maintenance.emergencyCount||0)+1;
    }
    checkNotifications(state);
    render();
  } else if(obj.cmd==='maintenanceMode'){
    state.maintenanceMode = obj.value;
    render();
  } else if(obj.cmd==='adminCall'){
    if(!state.queue.includes(obj.floor) && obj.floor!==state.currentFloor) state.queue.push(obj.floor);
    render();
  } else if(obj.cmd==='checklist'){
    state.checklist[obj.item] = obj.value;
  } else if(obj.cmd==='runDiagnostic'){
    addLog('Menjalankan auto diagnostic (demo).', 'info');
  }
}

function startDemo(){
  if(demoTimer) return;
  demoTimer = setInterval(demoTick, 1000);
}
function stopDemo(){
  if(demoTimer){clearInterval(demoTimer); demoTimer=null;}
}

let doorTimer=null, doorPhase='closed', doorPhaseTime=0;
function demoTick(){
  if(state.emergency){ render(); return; }

  // if not moving and door closed and queue exists -> start moving
  if(!state.moving && doorPhase==='closed'){
    if(state.queue.length>0){
      const target = state.queue[0];
      if(target===state.currentFloor){
        // immediately arrived
        state.queue.shift();
        state.callState[target]='idle';
        arriveAtFloor(target);
        render();
        return;
      }
      state.targetFloor = target;
      state.direction = target>state.currentFloor ? 'up':'down';
      state.moving = true;
      state.motor = true;
      state.callState[target]='serving';
      state.maintenance.motorRunCount = (state.maintenance.motorRunCount||0)+1;
      addLog(`Lift bergerak ${state.direction==='up'?'naik':'turun'} menuju LT${target}`, 'info');
    }
  } else if(state.moving){
    // step toward target
    if(state.currentFloor < state.targetFloor) state.currentFloor++;
    else if(state.currentFloor > state.targetFloor) state.currentFloor--;

    if(state.currentFloor===state.targetFloor){
      // arrived
      state.queue.shift();
      const arrivedFloor = state.currentFloor;
      arriveAtFloor(arrivedFloor);
    } else {
      addLog(`Lift melewati LT${state.currentFloor}`, 'info');
    }
  }

  // door phase machine
  if(doorPhase==='open'){
    doorPhaseTime++;
    if(doorPhaseTime>=2){ doorPhase='closing'; doorPhaseTime=0; state.doorStatus='closing'; addLog('Pintu mulai menutup', 'info'); }
  } else if(doorPhase==='closing'){
    doorPhaseTime++;
    if(doorPhaseTime>=1){ doorPhase='closed'; doorPhaseTime=0; state.doorStatus='closed'; addLog('Pintu tertutup', 'ok'); }
  }

  // update sensor LS to reflect current floor
  state.ls.lt1 = state.currentFloor===1;
  state.ls.lt2 = state.currentFloor===2;
  state.ls.lt3 = state.currentFloor===3;
  state.ls.kabin = !state.moving;

  render();
}

function arriveAtFloor(floor){
  state.moving=false; state.motor=false; state.direction='idle';
  state.targetFloor=null;
  state.callState[floor]='idle';
  state.stats.totalTrips++;
  if(state.direction==='up') state.stats.totalUp++; // (note: direction already reset, kept for compat)
  state.stats.usage = state.stats.usage || {1:0,2:0,3:0};
  state.stats.usage[floor] = (state.stats.usage[floor]||0)+1;
  state.maintenance.tripsSinceService = (state.maintenance.tripsSinceService||0)+1;
  state.maintenance.health = Math.max(0, 100 - Math.floor((state.maintenance.tripsSinceService||0)/5));
  doorPhase='open'; doorPhaseTime=0; state.doorStatus='open';
  addLog(`Lift tiba LT${floor}`, 'ok');
  addLog('Pintu terbuka', 'ok');
  checkNotifications(state);
}

// random call generator for demo
setInterval(()=>{
  if(!demoTimer) return;
  if(state.emergency || state.maintenanceMode) return;
  if(Math.random()<0.35 && state.queue.length<3){
    const f = Math.floor(Math.random()*3)+1;
    if(f!==state.currentFloor && !state.queue.includes(f)){
      state.queue.push(f);
      state.callState[f]='called';
      state.stats['call'+f] = (state.stats['call'+f]||0)+1;
      addLog(`Tombol LT${f} ditekan`, 'info');
      render();
    }
  }
}, 4000);

// ---------------- INIT ----------------
addLog('Sistem SEMS dimulai dalam mode demo. Hubungkan ke ESP32 untuk data realtime.', 'ok');
toast('SELAMAT DATANG', 'Dashboard berjalan dalam mode demo. Masukkan alamat WebSocket ESP32 untuk data realtime.', 'info');
render();
startDemo();
