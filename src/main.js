import * as THREE from 'three';
import { gsap } from 'gsap';

// Initialize core WebGL components
let scene, camera, renderer;
let crystalMesh, crystalWireframe, crystalEdges, crystalGroup;
let leftHoloRing1, leftHoloRing2;
let rightHoloRing1, rightHoloRing2;
let lightShaft, pointLights = [];
let scannerMesh;
let particleSystem, particleGeometry, particles = [];
const PARTICLE_COUNT = 150;

// Canvas graphics for HUD
let oscCanvas, oscCtx, radarCanvas, radarCtx;
let dischargeSpike = 0;

// BTC Telemetry Link
let btcPrice = 0;
let btcChangePercent = 0;
let btcInstability = 0.05;
const btcHistory = [];
const MAX_BTC_HISTORY = 40;
let sparklineCanvas, sparklineCtx;

// Realtime transaction inflow radar states
const tradeBlips = [];
const MAX_TRADE_BLIPS = 60;
let liveFlowRate = 0;
let liveNetBias = 0;
let maxTickVolume = 0;
let lastTenSecTrades = [];

// Materials for crystal swap
let glassMaterial, hologramMaterial;

// Interactive states
let isDragging = false;
let previousMousePosition = { x: 0, y: 0 };
let spinVelocity = 0.005; // Base rotation speed
let targetSpinVelocity = 0.005;
let baseSpeedMultiplier = 1.0;
let cyberScanActive = true;
let wireframeActive = false;
let holoModeActive = false;
let hudGridActive = true;
let glitchActive = true;
let hudGlitching = false;

// Raycasting & cursor trackers
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let holoCursor;

// Dom elements
const tooltip = document.getElementById('cursor-telemetry');
const termLog = document.getElementById('terminal-log');
const clockEl = document.getElementById('hud-clock');
const speedVal = document.getElementById('val-spin');
const ctrlSpeed = document.getElementById('ctrl-speed');
const ctrlSpeedVal = document.getElementById('ctrl-val-speed');
const valStability = document.getElementById('val-stability');
const valDensity = document.getElementById('val-density');
const btnLasers = document.getElementById('btn-lasers');
const btnWireframe = document.getElementById('btn-wireframe');
const btnHolo = document.getElementById('btn-holo');
const btnHud = document.getElementById('btn-hud');
const btnDischarge = document.getElementById('btn-discharge');

// Noise function for procedural organic crystal facets
function crystalNoise(x, y, z) {
  const f1 = Math.sin(x * 1.5 + y * 2.0 + z * 1.8) * 0.18;
  const f2 = Math.cos(x * 3.7 - y * 1.2 + z * 2.5) * 0.08;
  const f3 = Math.sin(x * 8.0 + z * 5.0) * 0.03;
  return f1 + f2 + f3;
}

// Write to the HUD terminal log
function logToTerminal(message, type = '') {
  const logDiv = document.createElement('div');
  logDiv.innerHTML = `&gt; ${message}`;
  if (type) {
    logDiv.className = `terminal-${type}`;
  }
  termLog.appendChild(logDiv);
  termLog.scrollTop = termLog.scrollHeight;
  // Limit log entries
  while (termLog.children.length > 25) {
    termLog.removeChild(termLog.firstChild);
  }
}

// Trigger visual glitch animation on sidebars
function triggerHudGlitch(duration = 250) {
  if (hudGlitching || !glitchActive) return;
  hudGlitching = true;
  
  const leftPanel = document.getElementById('hud-left');
  const rightPanel = document.getElementById('hud-right');
  
  if (leftPanel) leftPanel.classList.add('glitch');
  if (rightPanel) rightPanel.classList.add('glitch');
  
  setTimeout(() => {
    if (leftPanel) leftPanel.classList.remove('glitch');
    if (rightPanel) rightPanel.classList.remove('glitch');
    hudGlitching = false;
  }, duration);
}

// Connect to Binance WebSocket for real-time combined ticker and aggregated trades
function connectBtcWebSocket() {
  logToTerminal("ESTABLISHING REALTIME BTC DATA LINK...");
  
  // Combined stream for ticker (24h stats) and aggTrade (sub-second individual trades)
  const btcStreamUrl = 'wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/btcusdt@aggTrade';
  let socket = new WebSocket(btcStreamUrl);
  
  socket.onopen = () => {
    logToTerminal("BTC WEBSOCKET LINK ESTABLISHED (MULTIPLEX ACTIVE).");
  };
  
  socket.onmessage = (event) => {
    const payload = JSON.parse(event.data);
    const stream = payload.stream;
    const data = payload.data;
    
    if (stream === 'btcusdt@ticker') {
      const price = parseFloat(data.c); // current close price
      const openPrice = parseFloat(data.o); // 24h open price
      const changePercent = ((price - openPrice) / openPrice) * 100;
      updateBtcData(price, changePercent);
    } 
    else if (stream === 'btcusdt@aggTrade') {
      const price = parseFloat(data.p); // trade price
      const qty = parseFloat(data.q);   // trade quantity in BTC
      const isSell = data.m;            // buyer is maker = Sell order
      registerBtcTrade(price, qty, isSell);
    }
  };
  
  socket.onerror = (err) => {
    logToTerminal("WEBSOCKET EXCEPTION. FALLING BACK TO HTTP POLLING...");
    fallbackBtcPoll();
  };
  
  socket.onclose = () => {
    logToTerminal("WEBSOCKET LINK TERMINATED. RE-CONNECTING IN 5S...");
    setTimeout(connectBtcWebSocket, 5000);
  };
}

// Fallback HTTP Polling from Binance API if WebSocket is blocked or fails
function fallbackBtcPoll() {
  const fetchPrice = () => {
    fetch('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT')
      .then(res => res.json())
      .then(data => {
        const price = parseFloat(data.lastPrice);
        const changePercent = parseFloat(data.priceChangePercent);
        updateBtcData(price, changePercent);
        
        // Spawn a dummy trade blip based on polled data to keep the radar visual active
        registerBtcTrade(price, 0.05 + Math.random() * 0.25, Math.random() > 0.5);
      })
      .catch(() => {
        // Double fallback to CoinDesk
        fetch('https://api.coindesk.com/v1/bpi/currentprice.json')
          .then(res => res.json())
          .then(data => {
            const price = data.bpi.USD.rate_float;
            updateBtcData(price, 0);
            registerBtcTrade(price, 0.05 + Math.random() * 0.15, Math.random() > 0.5);
          })
          .catch(() => {
            logToTerminal("DATA POLL RETRY FAILED. CORE NETWORK STANDBY.");
          });
      });
  };
  
  fetchPrice();
  setInterval(fetchPrice, 4000); // poll every 4 seconds
}

// Ingest live transaction ticks to trigger core spikes, light flares, and HUD glitches
function registerBtcTrade(price, qty, isSell) {
  const now = Date.now();
  lastTenSecTrades.push({ qty, isSell, time: now });
  
  // Track largest trade size
  if (qty > maxTickVolume) {
    maxTickVolume = qty;
  }
  
  // Clean up older trades in 10s window
  lastTenSecTrades = lastTenSecTrades.filter(t => now - t.time < 10000);
  
  // Calculate flow rate and buy/sell bias
  liveFlowRate = (lastTenSecTrades.length / 10.0);
  let buys = 0, sells = 0;
  lastTenSecTrades.forEach(t => {
    if (t.isSell) sells += t.qty;
    else buys += t.qty;
  });
  liveNetBias = buys - sells;
  
  // Create a new blip at the outer boundary (normalized radius = 1.0)
  const angle = Math.random() * Math.PI * 2;
  const blip = {
    angle: angle,
    radius: 1.0, // starting normalized radius (1.0 = outer edge, 0.0 = center)
    qty: qty,
    price: price,
    isSell: isSell,
    speed: 0.005 + Math.random() * 0.008,
    scanned: false,
    flashIntensity: 0.0,
    size: Math.min(6.5, 1.8 + Math.sqrt(qty) * 2.2),
    spawnTime: now
  };
  
  tradeBlips.push(blip);
  if (tradeBlips.length > MAX_TRADE_BLIPS) {
    tradeBlips.shift();
  }
  
  // Spike crystal instability relative to transaction size
  const tradeInstability = Math.min(0.35, qty * 0.15);
  btcInstability = Math.min(1.0, btcInstability + tradeInstability);
  
  // Trigger light pulse
  dischargeSpike = Math.min(1.0, dischargeSpike + Math.min(0.25, qty * 0.04));
  
  // Whale Event Alert Trigger!
  if (qty >= 2.0) {
    logToTerminal(`⚠️ WHALE TRANSACTION: BUY ${qty.toFixed(2)} BTC ($${(price * qty).toLocaleString('en-US', {maximumFractionDigits: 0})})`, 'alert');
    triggerHudGlitch(400);
    
    // Flare core lights inside
    for (let i = 0; i < pointLights.length; i++) {
      pointLights[i].intensity *= 2.2;
    }
    
    // Eject glowing energy particles
    triggerDischarge(new THREE.Vector3((Math.random() - 0.5) * 1.5, 0, (Math.random() - 0.5) * 1.5));
  }
}

// Update BTC DOM variables and trigger instabilities
function updateBtcData(price, change) {
  const priceEl = document.getElementById('btc-price');
  const changeEl = document.getElementById('btc-change');
  
  if (!priceEl || !changeEl) return;
  
  const oldPrice = btcPrice;
  btcPrice = price;
  btcChangePercent = change;
  
  // Update DOM price values
  priceEl.innerText = `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  
  // Update DOM percent values
  const sign = change >= 0 ? '+' : '';
  changeEl.innerText = `${sign}${change.toFixed(2)}%`;
  changeEl.className = `btc-change ${change >= 0 ? 'positive' : 'negative'}`;
  
  if (oldPrice > 0 && price !== oldPrice) {
    const delta = price - oldPrice;
    const absDelta = Math.abs(delta);
    
    // Log tick to scroll terminal with dynamic warning types based on fluctuation magnitude
    let logType = '';
    if (absDelta >= 15.0) {
      logType = 'alert';
      triggerHudGlitch(400); // violent glitch for large moves
    } else if (absDelta >= 5.0) {
      logType = 'warning';
      triggerHudGlitch(200); // light glitch
    } else {
      logType = 'success';
    }
    
    const directionPrefix = delta >= 0 ? '▲ COUPLING INCREMENT' : '▼ COUPLING DECREMENT';
    logToTerminal(`${directionPrefix}: $${price.toLocaleString('en-US', { minimumFractionDigits: 2 })} [${delta >= 0 ? '+' : ''}$${delta.toFixed(2)}]`, logType);
    
    // Trigger oscilloscope spike based on tick volatility
    dischargeSpike = Math.min(1.0, dischargeSpike + absDelta / 12);
    
    // Spike crystal instability relative to price jump size
    const tickInstability = Math.min(0.85, absDelta / 4.0);
    btcInstability = Math.min(1.0, btcInstability + tickInstability);
    
    // Pulsate HUD clock green to reflect active link synchronization
    clockEl.style.color = '#00ff66';
    setTimeout(() => { clockEl.style.color = ''; }, 100);
  }
  
  // Push to history array for sparkline rendering
  btcHistory.push(price);
  if (btcHistory.length > MAX_BTC_HISTORY) {
    btcHistory.shift();
  }
}

// Setup Scene
function init() {
  const canvas = document.getElementById('webgl-canvas');
  
  // Initialize HTML HUD canvases
  oscCanvas = document.getElementById('oscilloscope-canvas');
  oscCtx = oscCanvas.getContext('2d');
  radarCanvas = document.getElementById('radar-canvas');
  radarCtx = radarCanvas.getContext('2d');
  sparklineCanvas = document.getElementById('btc-sparkline');
  sparklineCtx = sparklineCanvas.getContext('2d');
  
  // Scene
  scene = new THREE.Scene();

  // Camera
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  // Renderer - alpha: true enables CSS background image to show through
  renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance"
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  // Crystal Parent Group (for rotation & centering)
  crystalGroup = new THREE.Group();
  scene.add(crystalGroup);

  // Lighting
  setupLighting();

  // Crystal Mesh & Materials
  createCrystal();

  // Mechanical Brackets
  createBrackets();

  // Scanner Laser
  createScannerLaser();

  // Holographic Hover Cursor Tracker
  createHoloCursor();

  // Spark Particle System
  createParticles();

  // Interactive Events
  setupEvents();

  // Connect real-time BTC price feed API
  connectBtcWebSocket();

  // Initial logs
  logToTerminal("WebGL CONTEXT INJECTED SUCCESSFULLY.");
  logToTerminal("SURFACE DATA CHANNELS SYNCHRONIZED.");
  
  // Start loop
  animate(0);
}

// Setup Lights
function setupLighting() {
  // Ambient light (dim cold cave glow)
  const ambientLight = new THREE.AmbientLight(0x0c1328, 1.2);
  scene.add(ambientLight);

  // Vertical light shaft spotlight (pointing straight down)
  const spotlight = new THREE.SpotLight(0xffffff, 8, 25, Math.PI / 8, 0.5, 0.8);
  spotlight.position.set(0, 9, 0);
  spotlight.target.position.set(0, 0, 0);
  scene.add(spotlight);
  scene.add(spotlight.target);

  // Inside-crystal lights (fixed in space, so facets rotate past them)
  const colors = [0x00f0ff, 0xffaa00, 0xff007f];
  const positions = [-2.0, 0, 2.0];
  
  for (let i = 0; i < 3; i++) {
    const pLight = new THREE.PointLight(colors[i], 3.0, 5);
    pLight.position.set(positions[i], 0, 0);
    scene.add(pLight);
    pointLights.push(pLight);
  }
}

// Generate the procedural organic crystal
function createCrystal() {
  // Length is 6.5 units, segments along length = 24, radial facets = 8 (octagon)
  const length = 6.5;
  const radialSegments = 8;
  const heightSegments = 24;
  
  const geometry = new THREE.CylinderGeometry(1, 1, length, radialSegments, heightSegments);
  
  // Pre-rotate geometry by Z coordinate once to align the longitudinal axis with global X-axis
  geometry.rotateZ(Math.PI / 2);
  
  const posAttr = geometry.attributes.position;
  const v = new THREE.Vector3();
  const colors = [];
  const tempColor = new THREE.Color();

  // Displace geometry vertices to build a tapered, organic crystal and assign HSL colors
  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i);
    
    // Now length is along the X-axis (from -3.25 to +3.25)
    // Tapering: 0 is left, 1 is right
    const t = (v.x + 3.25) / 6.5; 
    
    // Custom double-taper profile to match the image:
    // Left end is thin (0.28), rises to maximum (0.72) around 70% of the length, then tapers to (0.38) at the right end.
    let r = 0.3;
    if (t < 0.7) {
      r = THREE.MathUtils.lerp(0.28, 0.72, t / 0.7);
    } else {
      r = THREE.MathUtils.lerp(0.72, 0.38, (t - 0.7) / 0.3);
    }
    
    // Circular angle in local YZ plane
    const angle = Math.atan2(v.z, v.y);
    
    // Project based on cylinder radius in local YZ plane
    v.y = Math.cos(angle) * r;
    v.z = Math.sin(angle) * r;
    
    // Add procedural organic facets via noise displacement
    const noiseVal = crystalNoise(v.x * 1.6, v.y * 2.2, v.z * 2.2);
    v.y += Math.cos(angle) * noiseVal;
    v.z += Math.sin(angle) * noiseVal;
    
    posAttr.setXYZ(i, v.x, v.y, v.z);

    // Apply color gradient sweep along X:
    // Left (t < 0.4): Cyan/Teal (HSL 0.5 -> 0.72)
    // Middle (0.4 <= t < 0.75): Violet/Magenta (HSL 0.72 -> 0.92)
    // Right (t >= 0.75): Orange/Gold (HSL 0.92 -> 1.0 -> 0.08)
    let h;
    if (t < 0.4) {
      h = 0.5 + (t / 0.4) * 0.22;
    } else if (t < 0.75) {
      h = 0.72 + ((t - 0.4) / 0.35) * 0.20;
    } else {
      const localT = (t - 0.75) / 0.25;
      h = 0.92 + localT * 0.16;
      if (h > 1.0) h -= 1.0;
    }
    tempColor.setHSL(h, 1.0, 0.6); // high saturation, clean brightness
    colors.push(tempColor.r, tempColor.g, tempColor.b);
  }
  
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  // Save base positions for real-time dynamic deformation based on BTC fluctuations
  geometry.userData.basePositions = geometry.attributes.position.array.slice();

  // Glass Transmission Physical Material (Premium styling)
  const crystalMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,       // Enable rich vertex colors!
    emissive: 0x110822,
    roughness: 0.1,
    metalness: 0.15,
    transmission: 0.96,       // High glass transmission
    ior: 1.68,                // Higher refraction index for sharp cuts
    thickness: 2.2,           // Rich refraction depth
    clearcoat: 1.0,           // Glossy shell
    clearcoatRoughness: 0.04,
    iridescence: 0.9,         // Iridescent sheen
    iridescenceIOR: 1.8,
    iridescenceThicknessRange: [100, 300],
    flatShading: true,        // Force sharp, flat gemstone facets
    transparent: true,
    opacity: 0.92
  });

  glassMaterial = crystalMaterial;

  // Custom sci-fi Hologram Shader Material (Holo Mode)
  hologramMaterial = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      glowColor: { value: new THREE.Color(0x00f0ff) }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vPosition;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vPosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform vec3 glowColor;
      varying vec3 vNormal;
      varying vec3 vPosition;
      void main() {
        // Fresnel outline glow
        float viewIntensity = abs(dot(vNormal, vec3(0.0, 0.0, 1.0)));
        float fresnel = 1.0 - viewIntensity;
        fresnel = pow(fresnel, 2.5) * 1.5;
        
        // Scanlines along X-axis
        float scanline = sin(vPosition.x * 18.0 - time * 6.0) * 0.5 + 0.5;
        
        // Horizontal grid lines
        float gridY = step(0.96, sin(vPosition.y * 35.0)) * 0.25;
        float gridZ = step(0.96, sin(vPosition.z * 35.0)) * 0.25;
        
        vec3 finalColor = glowColor * (fresnel * 1.6 + 0.25 + scanline * 0.4 + gridY + gridZ);
        float alpha = (fresnel * 0.8 + 0.15 + scanline * 0.25 + gridY * 0.4 + gridZ * 0.4);
        
        gl_FragColor = vec4(finalColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  crystalMesh = new THREE.Mesh(geometry, glassMaterial);
  crystalGroup.add(crystalMesh);

  // Sharp glowing neon edges geometry for technical crystal detailing
  const edges = new THREE.EdgesGeometry(geometry, 12); // extract edges with angles >= 12 degrees
  const lineMaterial = new THREE.LineBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending
  });
  crystalEdges = new THREE.LineSegments(edges, lineMaterial);
  crystalGroup.add(crystalEdges);

  // Wireframe Sweep Overlay
  const wireframeMaterial = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    wireframe: true,
    transparent: true,
    opacity: 0.12
  });
  crystalWireframe = new THREE.Mesh(geometry, wireframeMaterial);
  crystalGroup.add(crystalWireframe);
}

// Create structural mechanical brackets at both ends
function createBrackets() {
  // Torus geometries pre-rotated to face along the X-axis (lie in YZ plane)
  const ringGeoL1 = new THREE.TorusGeometry(0.42, 0.008, 8, 32);
  ringGeoL1.rotateY(Math.PI / 2);

  const ringGeoL2 = new THREE.TorusGeometry(0.50, 0.005, 6, 24);
  ringGeoL2.rotateY(Math.PI / 2);

  const ringGeoR1 = new THREE.TorusGeometry(0.52, 0.008, 8, 32);
  ringGeoR1.rotateY(Math.PI / 2);

  const ringGeoR2 = new THREE.TorusGeometry(0.60, 0.005, 6, 24);
  ringGeoR2.rotateY(Math.PI / 2);

  // Holographic containment materials
  const holoRingMatCyan = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending
  });

  const holoRingMatMagenta = new THREE.MeshBasicMaterial({
    color: 0xff007f,
    transparent: true,
    opacity: 0.4,
    wireframe: true,
    blending: THREE.AdditiveBlending
  });

  // Left Bracket Group
  const leftGroup = new THREE.Group();
  leftGroup.position.set(-3.25, 0, 0);

  leftHoloRing1 = new THREE.Mesh(ringGeoL1, holoRingMatCyan);
  leftGroup.add(leftHoloRing1);

  leftHoloRing2 = new THREE.Mesh(ringGeoL2, holoRingMatMagenta);
  leftGroup.add(leftHoloRing2);

  // Right Bracket Group
  const rightGroup = new THREE.Group();
  rightGroup.position.set(3.25, 0, 0);

  rightHoloRing1 = new THREE.Mesh(ringGeoR1, holoRingMatCyan);
  rightGroup.add(rightHoloRing1);

  rightHoloRing2 = new THREE.Mesh(ringGeoR2, holoRingMatMagenta);
  rightGroup.add(rightHoloRing2);

  scene.add(leftGroup);
  scene.add(rightGroup);
}

// Create scanner laser mesh
function createScannerLaser() {
  // A glowing scanning ring that passes along the crystal
  const scannerGeo = new THREE.TorusGeometry(0.9, 0.02, 4, 32);
  const scannerMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.6
  });
  
  scannerMesh = new THREE.Mesh(scannerGeo, scannerMat);
  scannerMesh.rotation.y = Math.PI / 2;
  scannerMesh.position.x = 0;
  scene.add(scannerMesh);
}

// Create holographic cursor ring snapped to mouse hover points
function createHoloCursor() {
  const ringGeo = new THREE.RingGeometry(0.12, 0.15, 16);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff007f,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.8
  });
  holoCursor = new THREE.Mesh(ringGeo, ringMat);
  holoCursor.visible = false;
  scene.add(holoCursor);
}

// Particle System for energy sparks
function createParticles() {
  particleGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array(PARTICLE_COUNT * 3);
  
  // Set all particles initial position at origin (hidden/inactive)
  for (let i = 0; i < PARTICLE_COUNT * 3; i++) {
    positions[i] = 999.0; // Place far away initially
  }
  
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  // Generate simple circular texture for glowing particle points
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(0,240,255,0.8)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 16);
  
  const pTexture = new THREE.CanvasTexture(canvas);

  const particleMaterial = new THREE.PointsMaterial({
    size: 0.12,
    map: pTexture,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.8
  });

  particleSystem = new THREE.Points(particleGeometry, particleMaterial);
  scene.add(particleSystem);

  // Initialize pool data structure
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0
    });
  }
}

// Activate particles on discharge
function triggerDischarge(origin) {
  let count = 0;
  const targetOrigin = origin || new THREE.Vector3(0, 0, 0);
  
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    if (!particles[i].active) {
      particles[i].active = true;
      particles[i].pos.copy(targetOrigin);
      
      // Random direction outward + drift upward
      particles[i].vel.set(
        (Math.random() - 0.5) * 0.08,
        (Math.random() * 0.04) + 0.03, // always drift upwards (Y)
        (Math.random() - 0.5) * 0.08
      );
      
      particles[i].life = 1.0;
      particles[i].maxLife = 40 + Math.random() * 40; // frames of life
      
      count++;
      if (count >= 50) break; // Spawn 50 particles per trigger
    }
  }
  
  // Set waveform spike
  dischargeSpike = 1.0;

  // Glitch effect triggers briefly on HTML UI
  if (glitchActive) {
    triggerHudGlitch(300);
    gsap.to(document.body, { duration: 0.1, opacity: 0.4, repeat: 3, yoyo: true, onComplete: () => { document.body.style.opacity = 1; } });
  }
  
  logToTerminal(`ENERGY COUPLING DISCHARGED // ${count} FLUX PARTICLES RELEASED.`, 'warning');
}

// Update particle positions in the animation loop
function updateParticles() {
  const positions = particleGeometry.attributes.position.array;
  
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const p = particles[i];
    if (p.active) {
      // Apply velocity
      p.pos.add(p.vel);
      // Slight upward air friction drift
      p.vel.y += 0.0003;
      p.vel.x *= 0.98;
      p.vel.z *= 0.98;

      p.life -= 1.0 / p.maxLife;

      if (p.life <= 0) {
        p.active = false;
        positions[i * 3] = 999.0;
        positions[i * 3 + 1] = 999.0;
        positions[i * 3 + 2] = 999.0;
      } else {
        positions[i * 3] = p.pos.x;
        positions[i * 3 + 1] = p.pos.y;
        positions[i * 3 + 2] = p.pos.z;
      }
    } else {
      positions[i * 3] = 999.0;
      positions[i * 3 + 1] = 999.0;
      positions[i * 3 + 2] = 999.0;
    }
  }
  
  particleGeometry.attributes.position.needsUpdate = true;
}

// Event Listeners for UI & Canvas Interaction
function setupEvents() {
  // Canvas resizing
  window.addEventListener('resize', onWindowResize);

  // Mouse move inside canvas (Raycasting for cursor hover)
  window.addEventListener('mousemove', onMouseMove);

  // Drag controls for crystal manual rotation
  const canvas = document.getElementById('webgl-canvas');
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseDrag);

  // Click crystal directly to burst sparks
  canvas.addEventListener('click', onCanvasClick);

  // Clock tick timer
  setInterval(updateClock, 33);

  // HUD Speed Slider
  ctrlSpeed.addEventListener('input', (e) => {
    baseSpeedMultiplier = parseFloat(e.target.value) / 10;
    ctrlSpeedVal.innerText = `${baseSpeedMultiplier.toFixed(1)}x`;
  });

  // HUD Toggle buttons
  btnLasers.addEventListener('click', () => {
    cyberScanActive = !cyberScanActive;
    btnLasers.classList.toggle('active', cyberScanActive);
    scannerMesh.visible = cyberScanActive;
    logToTerminal(`CYBER SCANNER MODE ${cyberScanActive ? 'ENABLED' : 'DISABLED'}.`);
  });

  btnWireframe.addEventListener('click', () => {
    wireframeActive = !wireframeActive;
    btnWireframe.classList.toggle('active', wireframeActive);
    
    // Animate wireframe opacity
    gsap.to(crystalWireframe.material, {
      duration: 0.3,
      opacity: wireframeActive ? 0.8 : 0.12
    });
    logToTerminal(`WIREFRAME DIAGNOSTICS ${wireframeActive ? 'ENGAGED' : 'DISENGAGED'}.`);
  });

  btnHolo.addEventListener('click', () => {
    holoModeActive = !holoModeActive;
    btnHolo.classList.toggle('active', holoModeActive);
    
    // Swap crystal material between refractive glass and scrolling hologram shader
    crystalMesh.material = holoModeActive ? hologramMaterial : glassMaterial;
    
    logToTerminal(`CRYSTAL SPECTRUM HOLO MODE ${holoModeActive ? 'ENGAGED' : 'DISENGAGED'}.`);
  });

  btnHud.addEventListener('click', () => {
    hudGridActive = !hudGridActive;
    btnHud.classList.toggle('active', hudGridActive);
    // Hide sidebars via sliding CSS class
    document.getElementById('hud-left').style.opacity = hudGridActive ? '1' : '0.05';
    document.getElementById('hud-right').style.opacity = hudGridActive ? '1' : '0.05';
    logToTerminal(`HUD MATRIX OVERLAY COMPASS ${hudGridActive ? 'SHOWN' : 'HIDDEN'}.`);
  });

  // Primary discharge button
  btnDischarge.addEventListener('click', (e) => {
    e.stopPropagation(); // prevent triggering twice if bubbling
    triggerDischarge(new THREE.Vector3(0, 0, 0));
  });
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function onMouseMove(e) {
  // Update Mouse coordinates in Normalized Device Coordinates (-1 to +1)
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

  // Update Footer coordinate feedback
  document.getElementById('pos-x').innerText = e.clientX;
  document.getElementById('pos-y').innerText = e.clientY;
  
  // Raycast to check for hover on the crystal
  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObject(crystalMesh);

  if (intersects.length > 0) {
    const point = intersects[0].point;
    
    // Snapping the 3D Hologram cursor to the mesh surface point
    holoCursor.position.copy(point);
    // Align cursor rotation to camera
    holoCursor.lookAt(camera.position);
    holoCursor.visible = true;

    // Show HTML tooltip
    tooltip.style.opacity = 1;
    tooltip.style.transform = `translate(${e.clientX + 15}px, ${e.clientY + 15}px)`;

    // Calculate dynamic values for telemetry hover
    const coreDist = point.length();
    const scanDens = (85.2 + Math.sin(Date.now() * 0.005) * 8.4).toFixed(1);
    const fluxIndex = (144 + Math.round(point.x * 25 + Math.random() * 5));

    document.getElementById('tip-dist').innerText = coreDist.toFixed(3);
    document.getElementById('tip-dens').innerText = scanDens;
    document.getElementById('tip-flux').innerText = fluxIndex;

    // Brighten emission of crystal slightly on hover
    crystalMesh.material.emissive.setHex(0x281248);
  } else {
    holoCursor.visible = false;
    tooltip.style.opacity = 0;
    crystalMesh.material.emissive.setHex(0x110822);
  }
}

function onMouseDown(e) {
  isDragging = true;
  previousMousePosition = {
    x: e.clientX,
    y: e.clientY
  };
  logToTerminal("MANUAL COUPLING ENGAGED. OVERRIDING SPIN VECTOR.");
}

function onMouseUp() {
  if (isDragging) {
    isDragging = false;
    logToTerminal("MANUAL COUPLING DISENGAGED. RE-STABILIZING ROTATION.");
  }
}

function onMouseDrag(e) {
  if (!isDragging) return;

  const deltaMove = {
    x: e.clientX - previousMousePosition.x,
    y: e.clientY - previousMousePosition.y
  };

  // Adjust crystal rotation based on dragging delta
  crystalGroup.rotation.y += deltaMove.x * 0.005;
  crystalGroup.rotation.x += deltaMove.y * 0.005;

  // Accelerate spin temporary during drags
  targetSpinVelocity = Math.abs(deltaMove.x) * 0.008 + 0.005;

  previousMousePosition = {
    x: e.clientX,
    y: e.clientY
  };
}

function onCanvasClick(e) {
  // Check if click hits crystal to spawn sparks at the hit point!
  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObject(crystalMesh);
  
  if (intersects.length > 0) {
    triggerDischarge(intersects[0].point);
  }
}

// Clock logic
function updateClock() {
  const now = new Date();
  const hrs = String(now.getHours()).padStart(2, '0');
  const mins = String(now.getMinutes()).padStart(2, '0');
  const secs = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  clockEl.innerText = `${hrs}:${mins}:${secs}.${ms}`;
}

// Draw the live scrolling oscilloscope on HUD
function drawOscilloscope(speed) {
  if (!oscCtx || !oscCanvas) return;

  const w = oscCanvas.width;
  const h = oscCanvas.height;

  // Fade background slightly to create retro trace tail
  oscCtx.fillStyle = 'rgba(2, 4, 8, 0.16)';
  oscCtx.fillRect(0, 0, w, h);

  // Draw grid lines
  oscCtx.strokeStyle = 'rgba(0, 240, 255, 0.05)';
  oscCtx.lineWidth = 1;
  
  // Vertical grid
  for (let x = 0; x < w; x += 30) {
    oscCtx.beginPath();
    oscCtx.moveTo(x, 0);
    oscCtx.lineTo(x, h);
    oscCtx.stroke();
  }
  // Horizontal grid
  for (let y = 0; y < h; y += 15) {
    oscCtx.beginPath();
    oscCtx.moveTo(0, y);
    oscCtx.lineTo(w, y);
    oscCtx.stroke();
  }

  // Draw wave line
  oscCtx.beginPath();
  oscCtx.strokeStyle = '#00f0ff';
  oscCtx.lineWidth = 1.5;
  oscCtx.shadowColor = '#00f0ff';
  oscCtx.shadowBlur = 4;

  const timeNow = Date.now() * 0.006;
  const baseFreq = 0.03 + speed * 0.1;
  const amplitude = 12 + speed * 150 + dischargeSpike * 20;

  for (let x = 0; x < w; x++) {
    const yVal = Math.sin(x * baseFreq - timeNow) * amplitude * 0.7 +
                 Math.cos(x * (baseFreq * 2.5) + timeNow * 1.5) * (amplitude * 0.3) +
                 (Math.random() - 0.5) * (2 + dischargeSpike * 8);

    const y = h / 2 + yVal;

    if (x === 0) {
      oscCtx.moveTo(x, y);
    } else {
      oscCtx.lineTo(x, y);
    }
  }
  oscCtx.stroke();
  oscCtx.shadowBlur = 0; // reset glow

  // Decelerate discharge spike over time
  if (dischargeSpike > 0) {
    dischargeSpike *= 0.95;
  }
}

// Draw the BTC transaction inflow radar
function drawRadar(time) {
  if (!radarCtx || !radarCanvas) return;

  const w = radarCanvas.width;
  const h = radarCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(cx, cy) - 5;

  // Fade background slightly to create sweeps and blip trails
  radarCtx.fillStyle = 'rgba(2, 4, 8, 0.15)';
  radarCtx.fillRect(0, 0, w, h);

  // Draw circular grid lines
  radarCtx.strokeStyle = 'rgba(0, 240, 255, 0.06)';
  radarCtx.lineWidth = 1;
  
  // Concentric radar circles
  radarCtx.beginPath();
  radarCtx.arc(cx, cy, r, 0, Math.PI * 2);
  radarCtx.stroke();
  radarCtx.beginPath();
  radarCtx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
  radarCtx.stroke();
  radarCtx.beginPath();
  radarCtx.arc(cx, cy, r * 0.33, 0, Math.PI * 2);
  radarCtx.stroke();

  // Draw crosshair axes
  radarCtx.beginPath();
  radarCtx.moveTo(cx - r, cy);
  radarCtx.lineTo(cx + r, cy);
  radarCtx.moveTo(cx, cy - r);
  radarCtx.lineTo(cx, cy + r);
  radarCtx.stroke();

  // Radar sweep line angle rotation over time
  const sweepAngle = (time * 0.0016) % (Math.PI * 2);
  const sx = cx + Math.cos(sweepAngle) * r;
  const sy = cy + Math.sin(sweepAngle) * r;

  // Draw the sweep gradient cone or lines
  radarCtx.beginPath();
  radarCtx.moveTo(cx, cy);
  radarCtx.lineTo(sx, sy);
  radarCtx.strokeStyle = 'rgba(0, 240, 255, 0.6)';
  radarCtx.lineWidth = 2.0;
  radarCtx.stroke();
  
  // Clean up older trades in the 10s buffer dynamically during render
  const now = Date.now();
  lastTenSecTrades = lastTenSecTrades.filter(t => now - t.time < 10000);
  
  // Recalculate stats
  liveFlowRate = (lastTenSecTrades.length / 10.0);
  let buys = 0, sells = 0;
  lastTenSecTrades.forEach(t => {
    if (t.isSell) sells += t.qty;
    else buys += t.qty;
  });
  liveNetBias = buys - sells;

  // Draw radar heading texts
  radarCtx.fillStyle = 'rgba(0, 240, 255, 0.8)';
  radarCtx.font = '8px "Share Tech Mono"';
  
  // Left metrics HUD
  radarCtx.fillText(`FLOW: ${liveFlowRate.toFixed(1)} tx/s`, 8, 14);
  const biasSign = liveNetBias >= 0 ? '+' : '';
  const biasColor = liveNetBias >= 0 ? '#00ff66' : '#ff0055';
  radarCtx.fillStyle = biasColor;
  radarCtx.fillText(`BIAS: ${biasSign}${liveNetBias.toFixed(2)} BTC`, 8, 24);
  
  // Right metrics HUD
  radarCtx.fillStyle = 'rgba(0, 240, 255, 0.8)';
  radarCtx.fillText(`MAX T: ${maxTickVolume.toFixed(2)} BTC`, w - 90, 14);
  radarCtx.fillText(`SYS.FLOW.OK`, w - 90, h - 8);

  // Update and draw live transaction trade blips
  for (let i = tradeBlips.length - 1; i >= 0; i--) {
    const b = tradeBlips[i];
    
    // Move trade blip inwards towards center
    b.radius -= b.speed;
    
    // Check if blip reached the center core and is absorbed
    if (b.radius <= 0.02) {
      tradeBlips.splice(i, 1);
      continue;
    }
    
    // Compute current 2D coordinate on the radar canvas
    const bx = cx + Math.cos(b.angle) * (b.radius * r);
    const by = cy + Math.sin(b.angle) * (b.radius * r);
    
    // Calculate angle difference to check if sweep line is overlapping
    const angleDiff = Math.abs(sweepAngle - b.angle) % (Math.PI * 2);
    const minDiff = Math.min(angleDiff, Math.PI * 2 - angleDiff);
    
    // Sweep sweeps across in direction, check overlap within ~0.15 radians
    if (minDiff < 0.15 && !b.scanned) {
      b.scanned = true;
      b.flashIntensity = 1.0;
    }
    
    // Decay sweep flash highlight
    if (b.flashIntensity > 0) {
      b.flashIntensity *= 0.92;
    }
    
    // Reset scanned flag when sweep is on the opposite side to allow re-sweeping
    if (minDiff > Math.PI * 0.5) {
      b.scanned = false;
    }

    // Determine blip style
    const baseColor = b.isSell ? '255, 0, 85' : '0, 255, 102'; // Red/Magenta vs Green
    const alpha = b.radius * (0.4 + b.flashIntensity * 0.6); // fades as it gets closer and flashes on sweep
    
    // Render the blip circle
    radarCtx.beginPath();
    radarCtx.arc(bx, by, b.size, 0, Math.PI * 2);
    radarCtx.fillStyle = `rgba(${baseColor}, ${alpha})`;
    radarCtx.fill();
    
    // Draw outer glow outline if scanned or large volume
    if (b.qty >= 0.5 || b.flashIntensity > 0.3) {
      radarCtx.beginPath();
      radarCtx.arc(bx, by, b.size + 2.5, 0, Math.PI * 2);
      radarCtx.strokeStyle = `rgba(${baseColor}, ${alpha * 0.4})`;
      radarCtx.lineWidth = 1;
      radarCtx.stroke();
    }
    
    // Draw trade size overlay text for large ticks when hit by sweep
    if (b.flashIntensity > 0.4 && b.qty >= 0.05) {
      radarCtx.fillStyle = `rgba(255, 255, 255, ${b.flashIntensity})`;
      radarCtx.font = '7px "Share Tech Mono"';
      radarCtx.fillText(`${b.qty.toFixed(2)}`, bx + b.size + 2, by - 2);
    }
  }
}

// Draw the BTC price sparkline chart on HUD
function drawBtcSparkline() {
  if (!sparklineCtx || !sparklineCanvas || btcHistory.length < 2) return;

  const w = sparklineCanvas.width;
  const h = sparklineCanvas.height;

  // Clear canvas
  sparklineCtx.fillStyle = 'rgba(2, 4, 8, 0.4)';
  sparklineCtx.fillRect(0, 0, w, h);

  // Find min and max prices in history
  let min = btcHistory[0];
  let max = btcHistory[0];
  for (let i = 1; i < btcHistory.length; i++) {
    if (btcHistory[i] < min) min = btcHistory[i];
    if (btcHistory[i] > max) max = btcHistory[i];
  }

  const range = max - min || 1.0;
  const pad = 4;

  // Draw chart grid
  sparklineCtx.strokeStyle = 'rgba(0, 240, 255, 0.05)';
  sparklineCtx.lineWidth = 1;
  sparklineCtx.beginPath();
  sparklineCtx.moveTo(0, h/2);
  sparklineCtx.lineTo(w, h/2);
  sparklineCtx.stroke();

  // Plot sparkline path
  sparklineCtx.beginPath();
  
  // Decide color based on recent price change
  const priceColor = btcChangePercent >= 0 ? '#00ff66' : '#ff0055';
  sparklineCtx.strokeStyle = priceColor;
  sparklineCtx.lineWidth = 1.8;
  sparklineCtx.shadowColor = priceColor;
  sparklineCtx.shadowBlur = 3;

  for (let i = 0; i < btcHistory.length; i++) {
    const x = (i / (MAX_BTC_HISTORY - 1)) * w;
    const yVal = btcHistory[i];
    const normalizedY = (yVal - min) / range;
    const y = h - pad - normalizedY * (h - pad * 2);

    if (i === 0) {
      sparklineCtx.moveTo(x, y);
    } else {
      sparklineCtx.lineTo(x, y);
    }
  }
  sparklineCtx.stroke();
  sparklineCtx.shadowBlur = 0; // reset
}

// Animation loop
function animate(time) {
  requestAnimationFrame(animate);

  // Smoothly decay manual drag velocity back to default slow spin
  targetSpinVelocity += (0.005 - targetSpinVelocity) * 0.05;
  spinVelocity += (targetSpinVelocity - spinVelocity) * 0.1;

  // Smoothly decay BTC instability back to stable baseline (0.05)
  btcInstability += (0.05 - btcInstability) * 0.015;

  // Update DOM warning status box classes based on instability
  const statusEl = document.getElementById('btc-core-status');
  if (statusEl) {
    if (btcInstability < 0.12) {
      statusEl.innerText = "STABLE";
      statusEl.className = "status-stable";
    } else if (btcInstability < 0.38) {
      statusEl.innerText = "WARNING";
      statusEl.className = "status-warning";
    } else {
      statusEl.innerText = "UNSTABLE";
      statusEl.className = "status-unstable";
    }
  }

  // Deform crystal vertices dynamically in real-time based on BTC price instability
  if (crystalMesh && crystalMesh.geometry.userData.basePositions) {
    const geom = crystalMesh.geometry;
    const posAttr = geom.attributes.position;
    const basePositions = geom.userData.basePositions;
    const timeScale = time * 0.003;
    
    // Instability amplifies noise frequency and scale
    const freq = 10.0 + btcInstability * 35.0;
    const amp = 0.01 + btcInstability * 0.52; // max displacement amplitude
    
    // Calculate global bend/wobble factors for the entire crystal cylinder
    const bendFreq = 1.4;
    const bendSpeed = time * 0.002;
    const bendAmp = btcInstability * 0.45; // up to 0.45 units of bend offset
    
    const v = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      const ox = basePositions[i * 3];
      const oy = basePositions[i * 3 + 1];
      const oz = basePositions[i * 3 + 2];
      
      const angle = Math.atan2(oz, oy);
      
      // 1. Core structural bend (wobble along the X-axis)
      const bendY = Math.sin(ox * bendFreq + bendSpeed) * Math.cos(bendSpeed * 0.5) * bendAmp;
      const bendZ = Math.cos(ox * bendFreq - bendSpeed) * Math.sin(bendSpeed * 0.5) * bendAmp;
      
      // 2. Multi-coordinate noise (shearing)
      const noiseX = Math.cos(ox * 3.5 + timeScale * freq) * Math.sin(oy * 2.5 - timeScale * freq) * 0.15 * btcInstability;
      const noiseY = Math.sin(ox * 2.8 - timeScale * freq) * Math.cos(oy * 3.0 + timeScale * freq) * 0.15 * btcInstability;
      const noiseZ = Math.cos(ox * 2.2 + timeScale * freq) * Math.sin(oz * 2.8 - timeScale * freq) * 0.15 * btcInstability;
      
      // 3. Radial high-frequency instability ripple noise
      const radialNoise = Math.sin(ox * 2.0 + timeScale * freq) * 
                          Math.cos(oy * 3.2 - timeScale * freq) * 
                          Math.sin(oz * 1.6 + timeScale * 1.5 * freq);
      
      // 4. Sharp alien core spikes (grows needle-like protrusions under extreme volatility)
      const spikeFactor = Math.pow(Math.max(0, Math.sin(ox * 8.0 + timeScale * 1.2) * Math.cos(oy * 6.0 - timeScale * 0.8)), 4.0) * btcInstability * 1.1;
      
      const radialDisplacement = radialNoise * amp + spikeFactor;
      
      // Apply displacement & bend
      const nx = ox + noiseX;
      const ny = oy + Math.cos(angle) * radialDisplacement + noiseY + bendY;
      const nz = oz + Math.sin(angle) * radialDisplacement + noiseZ + bendZ;
      
      posAttr.setXYZ(i, nx, ny, nz);
    }
    posAttr.needsUpdate = true;
    geom.computeVertexNormals();
    
    // Recompute edges geometry on-the-fly to snap lines to deformed facets!
    if (crystalEdges) {
      crystalEdges.geometry.dispose();
      crystalEdges.geometry = new THREE.EdgesGeometry(geom, 12);
    }
    
    // Edge color shift and electrical flickering
    if (crystalEdges && crystalEdges.material) {
      const stableColor = new THREE.Color(0x00f0ff);
      const unstableColor = new THREE.Color(0xff0055);
      const currentColor = stableColor.clone().lerp(unstableColor, Math.min(1.0, btcInstability * 2.2));
      crystalEdges.material.color.copy(currentColor);
      
      // High-speed electrical flickering when unstable
      const flicker = 0.4 + (Math.random() - 0.5) * (btcInstability * 0.6);
      crystalEdges.material.opacity = Math.max(0.12, Math.min(0.95, flicker + btcInstability * 0.45));
    }
  }

  // Spin crystal loop horizontally (rotation along local X axis)
  const currentRotationSpeed = spinVelocity * baseSpeedMultiplier;
  crystalMesh.rotation.x -= currentRotationSpeed;
  crystalWireframe.rotation.x -= currentRotationSpeed;
  if (crystalEdges) crystalEdges.rotation.x -= currentRotationSpeed;

  // Update hologram shader uniform time
  if (hologramMaterial) {
    hologramMaterial.uniforms.time.value = time * 0.0015;
  }

  // Spin holographic containment rings at ends in opposite directions
  if (leftHoloRing1 && leftHoloRing2) {
    leftHoloRing1.rotation.x -= currentRotationSpeed * 0.4;
    leftHoloRing2.rotation.x += currentRotationSpeed * 0.7;
  }
  if (rightHoloRing1 && rightHoloRing2) {
    rightHoloRing1.rotation.x -= currentRotationSpeed * 0.4;
    rightHoloRing2.rotation.x += currentRotationSpeed * 0.7;
  }

  // Update Left HUD values
  speedVal.innerText = `${(currentRotationSpeed * 10).toFixed(3)} rad/s`;
  
  const stability = (99.8 + Math.sin(time * 0.002) * 0.15 - (spinVelocity > 0.01 ? (spinVelocity - 0.005) * 5 : 0) - (btcInstability * 5.0)).toFixed(2);
  valStability.innerText = `${Math.min(100.00, parseFloat(stability)).toFixed(2)}%`;
  
  const density = (0.7 + Math.cos(time * 0.001) * 0.05 + Math.sin(time * 0.004) * 0.02 + btcInstability * 0.15).toFixed(3);
  valDensity.innerText = `${density} Wb/m²`;

  // Animate laser scanner sweep along X axis (restricted to 3.05 to prevent clipping into brackets)
  if (cyberScanActive && scannerMesh) {
    const sweepX = Math.sin(time * 0.001) * 3.05;
    scannerMesh.position.x = sweepX;
    
    // Calculate the crystal's profile radius at this X position (matching createCrystal)
    const t = (sweepX + 3.25) / 6.5;
    let r = 0.3;
    if (t < 0.7) {
      r = THREE.MathUtils.lerp(0.28, 0.72, t / 0.7);
    } else {
      r = THREE.MathUtils.lerp(0.72, 0.38, (t - 0.7) / 0.3);
    }
    
    // Calculate structural bend at sweep position to align scanner center with bent crystal
    const bendFreq = 1.4;
    const bendSpeed = time * 0.002;
    const bendAmp = btcInstability * 0.45;
    const bendY = Math.sin(sweepX * bendFreq + bendSpeed) * Math.cos(bendSpeed * 0.5) * bendAmp;
    const bendZ = Math.cos(sweepX * bendFreq - bendSpeed) * Math.sin(bendSpeed * 0.5) * bendAmp;
    
    scannerMesh.position.y = bendY;
    scannerMesh.position.z = bendZ;
    
    // Set the scanner laser scale to hug the crystal surface (with a margin of 0.34 to clear noise bumps + dynamic instability buffer)
    const laserScale = (r + 0.34 + btcInstability * 0.18) / 0.9;
    scannerMesh.scale.setScalar(laserScale);
  }

  // Update dynamic lights inside crystal
  const lightXPos = [-2.0, 0, 2.0];
  for (let i = 0; i < pointLights.length; i++) {
    const lx = lightXPos[i];
    
    // Light positions follow crystal bending
    const bendFreq = 1.4;
    const bendSpeed = time * 0.002;
    const bendAmp = btcInstability * 0.45;
    const lbendY = Math.sin(lx * bendFreq + bendSpeed) * Math.cos(bendSpeed * 0.5) * bendAmp;
    const lbendZ = Math.cos(lx * bendFreq - bendSpeed) * Math.sin(bendSpeed * 0.5) * bendAmp;
    
    pointLights[i].position.set(lx, lbendY, lbendZ);
    pointLights[i].intensity = (2.5 + Math.sin(time * 0.003 + i) * 1.0) * (1.0 + btcInstability * 2.8);
    
    // Colors of internal lights shift towards alert warm tones under high instability
    const normalColor = new THREE.Color([0x00f0ff, 0xffaa00, 0xff007f][i]);
    const flareColor = new THREE.Color(0xff0033);
    pointLights[i].color.copy(normalColor).lerp(flareColor, Math.min(1.0, btcInstability * 1.6));
  }

  // Update energy particles
  updateParticles();

  // Draw 2D HUD Canvases
  drawOscilloscope(currentRotationSpeed);
  drawRadar(time);
  drawBtcSparkline();

  // Render Scene
  renderer.render(scene, camera);
}

// Start
init();
