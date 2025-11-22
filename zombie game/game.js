import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

// --- AUDIO SYSTEM ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playGunSound() {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime;
    // Noise
    const bufferSize = audioCtx.sampleRate * 0.5; 
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    const noiseFilter = audioCtx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(2000, t);
    noiseFilter.frequency.exponentialRampToValueAtTime(100, t + 0.2);
    const noiseGain = audioCtx.createGain();
    noiseGain.gain.setValueAtTime(0.3, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);
    noise.connect(noiseFilter); noiseFilter.connect(noiseGain); noiseGain.connect(audioCtx.destination);
    noise.start();
    // Punch
    const osc = audioCtx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(10, t + 0.1);
    const oscGain = audioCtx.createGain();
    oscGain.gain.setValueAtTime(0.2, t);
    oscGain.gain.exponentialRampToValueAtTime(0.01, t + 0.1);
    osc.connect(oscGain); oscGain.connect(audioCtx.destination);
    osc.start(); osc.stop(t + 0.1);
}

function playRayGunSound() {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(800, t);
    osc.frequency.exponentialRampToValueAtTime(100, t + 0.4);
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.3);
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass'; filter.Q.value = 5;
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.linearRampToValueAtTime(2000, t + 0.2);
    osc.connect(filter); filter.connect(gain); gain.connect(audioCtx.destination);
    osc.start(); osc.stop(t + 0.4);
}

function playKnifeSound(isHit) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime;
    if (isHit) {
        const osc = audioCtx.createOscillator();
        osc.type = 'square'; osc.frequency.setValueAtTime(80, t); osc.frequency.exponentialRampToValueAtTime(10, t + 0.1);
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.4, t); gain.gain.exponentialRampToValueAtTime(0.01, t + 0.1);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(); osc.stop(t + 0.1);
    } else {
        const bufferSize = audioCtx.sampleRate * 0.3;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass'; filter.Q.value = 1.0; 
        filter.frequency.setValueAtTime(600, t); filter.frequency.exponentialRampToValueAtTime(3000, t + 0.15); 
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.05, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        noise.connect(filter); filter.connect(gain); gain.connect(audioCtx.destination);
        noise.start();
    }
}

// --- CONFIGURATION ---
const PLAYER = {
    walkSpeed: 8.0,
    runSpeed: 14.0,
    knifeBonus: 1.2, 
    slideSpeed: 25.0,
    jumpHeight: 12.0,
    height: 2.8,
    crouchHeight: 1.4,
    radius: 0.8,
    health: 100,
    maxHealth: 100
};

const TILE_SIZE = 5;
const MAP_WIDTH = 60; 
const MAP_HEIGHT = 80;

let mapData = []; 
let roomRegion = []; 
let spawnPoints = []; 
let activeRooms = [0]; // Room 0 is always active

// --- STATE ---
let camera, scene, renderer, controls;
let raycaster;
let moveForward = false, moveBackward = false, moveLeft = false, moveRight = false;

let canJump = false;
let isSprinting = false;
let isSliding = false;
let slideTimer = 0;
let currentHeight = PLAYER.height;
let velocity = new THREE.Vector3();
let moveDirection = new THREE.Vector3();
let prevTime = performance.now();

let zombies = [];
let obstacles = [];
let doors = []; 
let wallBuys = []; 
let lights = []; 
let emergencyLights = [];
let wave = 0;
let score = 10000; 
let zombiesToSpawn = 0;
let spawnTimer = 0;
let isGameActive = false;
let powerOn = false;
let powerSwitch = null;
let escapeDoor = null;
let flowField = [];
let pathUpdateTimer = 0;
let activeInteraction = null; 

const healthFill = document.getElementById('health-fill');
const waveDisplay = document.getElementById('wave-display');
const enemyDisplay = document.getElementById('enemy-display');
const scoreDisplay = document.getElementById('score-display');
const menuOverlay = document.getElementById('menu-overlay');
const startBtn = document.getElementById('start-btn');
const damageOverlay = document.getElementById('damage-overlay');
const interactPrompt = document.getElementById('interact-prompt');
const weaponDisplay = document.getElementById('weapon-display');

// Weapon
let currentWeapon = 'rifle'; 
let hasRayGun = false;
let gunGroup;
let knifeGroup;
let rayGunGroup;
let flashlight;
let muzzleSprite;
let tracers = [];
let isShooting = false;
let isAiming = false;
let lastShotTime = 0;
let knifeAnimTimer = 0;
const fireRate = 100; 
const rayGunRate = 250;



function init() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);
    scene.fog = new THREE.FogExp2(0x050505, 0.02); 

    // Changed Near Clip from 0.1 to 0.01 to prevent weapon clipping
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.01, 150);
    camera.position.y = PLAYER.height;

    const ambientLight = new THREE.AmbientLight(0x606060); 
    scene.add(ambientLight);

    const vmLight = new THREE.PointLight(0xffffff, 0.5, 2);
    vmLight.position.set(0.5, 0.5, 0.5);
    camera.add(vmLight);

    renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.body.appendChild(renderer.domElement);

    controls = new PointerLockControls(camera, document.body);
    scene.add(camera);

    const tryLock = (e) => {
        if(e) e.stopPropagation();
        if(audioCtx.state === 'suspended') audioCtx.resume();
        if(!controls.isLocked) controls.lock();
    };

    startBtn.addEventListener('click', tryLock);
    menuOverlay.addEventListener('click', (e) => { if (e.target === menuOverlay) tryLock(e); });

    controls.addEventListener('lock', () => {
        if(PLAYER.health > 0) {
            isGameActive = true;
            menuOverlay.style.display = 'none';
        }
    });

    controls.addEventListener('unlock', () => {
        if(PLAYER.health > 0) {
            menuOverlay.style.display = 'flex';
            startBtn.textContent = "RESUME";
            isGameActive = false;
            isShooting = false;
            isAiming = false;
            isSprinting = false;
        }
    });

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('mousedown', (e) => { 
        if(isGameActive && controls.isLocked) {
            if(e.button === 0) isShooting = true;
            if(e.button === 2) isAiming = true;
        }
    });
    document.addEventListener('mouseup', (e) => { 
        if(e.button === 0) isShooting = false;
        if(e.button === 2) isAiming = false;
    });
    document.addEventListener('contextmenu', event => event.preventDefault());

    generateFixedMap(); 
    buildMapMeshes();
    setupWallBuys();
    createLighting();
    setupPowerSwitch();
    createSpecimenTanks();
    setupEscapeDoor();
    createWeapon();
    createKnife();
    createRayGun();
    switchWeapon('rifle'); 

    raycaster = new THREE.Raycaster();
    window.addEventListener('resize', onWindowResize);
}

// --- ORIGINAL CHUNKY TEXTURES (64x64) ---
function createTexture(type) {
    const size = 64; 
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Helper to draw pixel noise
    function drawNoise(colorBase, colorNoise, density) {
        ctx.fillStyle = colorBase;
        ctx.fillRect(0,0,size,size);
        ctx.fillStyle = colorNoise;
        for(let i=0; i<(size*size*density/64); i++) {
            const x = Math.floor(Math.random() * (size/4)) * 4;
            const y = Math.floor(Math.random() * (size/4)) * 4;
            ctx.fillRect(x, y, 4, 4); // 4x4 "pixels"
        }
    }

    // --- LOGIC MOVED BACK INSIDE THE FUNCTION ---
    if (type === 'wall_storage') {
        drawNoise('#cccccc', '#999999', 0.2);
        ctx.strokeStyle = '#888'; ctx.lineWidth = 4; ctx.strokeRect(0,0,size,size);
    } else if (type === 'wall_factory') {
        drawNoise('#5a4b4b', '#3f3232', 0.3);
        ctx.fillStyle = '#2f2222'; for(let i=0; i<4; i++) ctx.fillRect(0, i*16, size, 4); 
        ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 4; ctx.strokeRect(0,0,size,size);
    } else if (type === 'wall_control') {
        drawNoise('#333', '#222', 0.1);
        ctx.fillStyle = '#00ccff'; ctx.fillRect(10, 20, size-20, 4); 
        ctx.strokeStyle = '#555'; ctx.lineWidth = 2; ctx.strokeRect(0,0,size,size);
    } else if (type === 'floor_storage') {
        drawNoise('#eee', '#ccc', 0.1);
        ctx.strokeStyle = '#ccc'; ctx.lineWidth = 2; ctx.strokeRect(0,0,size,size);
    } else if (type === 'floor_factory') {
        drawNoise('#444', '#333', 0.2);
        ctx.fillStyle = '#aa8800'; for(let i=0; i<size; i+=16) { ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i+8,0); ctx.lineTo(i-8,size); ctx.lineTo(i-16,size); ctx.fill(); }
    } else if (type === 'floor_control') {
        drawNoise('#111', '#223344', 0.2);
        ctx.fillRect(4,4,size-8,size-8); 
    } else if (type === 'box') {
        drawNoise('#8B5A2B', '#5c3a1b', 0.3);
        ctx.strokeStyle = '#5c3a1b'; ctx.lineWidth = 4; ctx.strokeRect(0,0,size,size);
        ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(size,size); ctx.stroke();
    } else if (type === 'machine') {
        drawNoise('#666', '#444', 0.3);
        ctx.fillStyle = '#ff0000'; ctx.beginPath(); ctx.arc(50, 20, 5, 0, Math.PI*2); ctx.fill(); 
    } else if (type === 'skin') {
        drawNoise('#2E8B57', '#105030', 0.4);
        ctx.fillStyle = '#880000';
        for(let i=0; i<5; i++) ctx.fillRect(Math.random()*size, Math.random()*size, Math.random()*10+2, Math.random()*10+2);
    } else if (type === 'clothes') {
        drawNoise('#333388', '#222266', 0.3);
    } else if (type === 'monitor') {
        drawNoise('#000', '#001133', 0.2);
        ctx.fillStyle = '#00ffff'; ctx.fillRect(10, 10, size-20, 2);
    } else if (type === 'door') {
        drawNoise('#444', '#333', 0.3);
        ctx.fillStyle = '#ccaa00'; for(let i=-size; i<size; i+=16) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i+8, 0); ctx.lineTo(i+8+size, size); ctx.lineTo(i+size, size); ctx.fill(); }
        ctx.strokeStyle = '#777'; ctx.lineWidth = 4; ctx.strokeRect(0,0,size,size);
    } else if (type === 'vent') {
        drawNoise('#000', '#222', 0.3);
        ctx.strokeStyle = '#666'; ctx.lineWidth = 2; for(let i=0; i<size; i+=8) { ctx.beginPath(); ctx.moveTo(0,i); ctx.lineTo(size,i); ctx.stroke(); }
    } else {
        ctx.fillStyle = '#555'; ctx.fillRect(0,0,size,size); 
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}



// --- CHALK OUTLINE TEXTURE ---
function createChalkTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    
    ctx.clearRect(0, 0, size, size); // Transparent

    // Chalk Outline of Ray Gun
    ctx.shadowColor = "#00ff00";
    ctx.shadowBlur = 5; 
    ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    // Sci-Fi Ray Gun Outline - MIRRORED for Wall
    // We draw it reversed so when rotated on wall it looks right
    ctx.save();
    ctx.scale(-1, 1); // Mirror X
    ctx.translate(-size, 0); // Move back into view
    
    ctx.beginPath();
    ctx.moveTo(150, 350); // Handle Bottom
    ctx.lineTo(200, 350);
    ctx.lineTo(220, 250); // Trigger Guard
    ctx.lineTo(400, 250); // Barrel Bottom
    ctx.lineTo(420, 200); // Muzzle Bottom
    ctx.lineTo(420, 150); // Muzzle Top
    ctx.lineTo(400, 150); // Barrel Top Front
    ctx.lineTo(350, 120); // Fin area
    ctx.lineTo(150, 120); // Body Top
    ctx.lineTo(100, 200); // Back
    ctx.lineTo(150, 250); // Grip top
    ctx.lineTo(130, 350); // Handle back
    ctx.closePath();
    ctx.stroke();
    
    // Scribble fill
    ctx.fillStyle = "rgba(200, 255, 200, 0.1)";
    ctx.fill();
    
    ctx.restore(); // Un-mirror for text

    // Text
    ctx.save();
    ctx.scale(-1, 1);
    ctx.translate(-size, 0);
    ctx.font = "bold 40px Courier New";
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.fillText("RAY GUN", size/2, 420);
    ctx.font = "30px Courier New";
    ctx.fillText("[1000]", size/2, 460);
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    return tex;
}

function createMuzzleFlashTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const cx = 32, cy = 32;
    const grd = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30);
    grd.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grd.addColorStop(0.4, 'rgba(255, 200, 50, 0.8)');
    grd.addColorStop(1, 'rgba(255, 50, 0, 0)');
    ctx.fillStyle = grd; ctx.fillRect(0,0,64,64);
    return new THREE.CanvasTexture(canvas);
}

// --- WALL BUY SETUP (CHALK STYLE) ---
function setupWallBuys() {
    const wbX = 38 * TILE_SIZE;
    const wbZ = 42 * TILE_SIZE;

    // Chalk Outline Plane
    const outlineTex = createChalkTexture();
    const planeGeo = new THREE.PlaneGeometry(5, 5);
    const planeMat = new THREE.MeshBasicMaterial({ 
        map: outlineTex, 
        transparent: true, 
        side: THREE.DoubleSide,
        depthWrite: false 
    });
    const chalkMesh = new THREE.Mesh(planeGeo, planeMat);
    
    // FIXED POSITION: Set almost flush with wall (Wall X is 190, Face is 187.5)
    chalkMesh.position.set(wbX - 2.52, TILE_SIZE * 1.0, wbZ); // was TILE_SIZE * 1.5
    chalkMesh.rotation.y = Math.PI / 2; 
    scene.add(chalkMesh);

    // Interaction logic uses position
    wallBuys.push({ pos: new THREE.Vector3(wbX, TILE_SIZE, wbZ), weapon: 'raygun', cost: 1000, model: null });
}

function generateFixedMap() {
    mapData = new Array(MAP_WIDTH * MAP_HEIGHT).fill(1); 
    roomRegion = new Array(MAP_WIDTH * MAP_HEIGHT).fill(-1);
    spawnPoints = [];
    doors = [];
    obstacles = [];
    wallBuys = [];

    const r0 = { x: 24, z: 62, w: 12, h: 12, type: 0 };
    const r1 = { x: 21, z: 30, w: 18, h: 24, type: 1 };
    const r2 = { x: 23, z: 8, w: 14, h: 14, type: 2 };

    carveRoom(r0); carveRoom(r1); carveRoom(r2);
    createCorridor(30, 54, 62); placeDoor(30, 58, false, 0, 1); // Door links room 0 and 1
    createCorridor(30, 22, 30); placeDoor(30, 26, false, 1, 2); // Door links room 1 and 2

    const spawnX = (r0.x + r0.w/2) * TILE_SIZE;
    const spawnZ = (r0.z + r0.h/2) * TILE_SIZE;
    camera.position.set(spawnX, PLAYER.height, spawnZ);

    // --- PROP GENERATION ---
    const spawnGx = r0.x + r0.w/2;
    const spawnGz = r0.z + r0.h/2;

    for(let x=r0.x+2; x<r0.x+r0.w-2; x+=2) {
        for(let z=r0.z+2; z<r0.z+r0.h-2; z++) {
            if(Math.abs(x - spawnGx) < 2 && Math.abs(z - spawnGz) < 2) continue;
            if(z % 3 !== 0) {
                if(Math.random() < 0.9) placeObstacle(x, z, 'box');
                if(Math.random() < 0.3) placeObstacle(x, z, 'box'); 
            }
        }
    }

    for(let z=r1.z+1; z<r1.z+r1.h-1; z+=2) {
        placeObstacle(r1.x+1, z, 'pipe');
        placeObstacle(r1.x+r1.w-2, z, 'pipe');
    }
    for(let z=r1.z+4; z<r1.z+r1.h-4; z+=4) {
        placeObstacle(r1.x + 5, z, 'machine');
        placeObstacle(r1.x + r1.w - 6, z, 'machine');
        placeObstacle(r1.x + r1.w/2, z, 'belt');
    }

    const cx = r2.x + r2.w/2;
    const cz = r2.z + r2.h/2;
    const numDesks = 8;
    const radius = 3.5;
    for(let i=0; i<numDesks; i++) {
        const angle = (i / numDesks) * Math.PI * 2;
        const dx = Math.round(cx + Math.cos(angle) * radius);
        const dz = Math.round(cz + Math.sin(angle) * radius);
        const idx = dz * MAP_WIDTH + dx;
        if(mapData[idx] === 0) mapData[idx] = 16; 
    }

    [r0, r1, r2].forEach(r => {
        for(let x=r.x+1; x<r.x+r.w-1; x++) { addVentIfValid(x, r.z+1, 0); addVentIfValid(x, r.z+r.h-2, 0); }
        for(let z=r.z+1; z<r.z+r.h-1; z++) { addVentIfValid(r.x+1, z, 0); addVentIfValid(r.x+r.w-2, z, 0); }
    });
}

function carveRoom(r) {
    for(let z=r.z; z<r.z+r.h; z++) {
        for(let x=r.x; x<r.x+r.w; x++) {
            const idx = z * MAP_WIDTH + x;
            mapData[idx] = 0; 
            roomRegion[idx] = r.type;
        }
    }
}
function createCorridor(x, zStart, zEnd) {
    const minZ = Math.min(zStart, zEnd);
    const maxZ = Math.max(zStart, zEnd);
    for(let z=minZ; z<=maxZ; z++) {
        const idx = z * MAP_WIDTH + x;
        mapData[idx] = 0;
        if(roomRegion[idx] === -1) roomRegion[idx] = 1;
    }
}
function placeDoor(x, z, isHorizontal, fromRoom, toRoom) {
    mapData[z * MAP_WIDTH + x] = 2; 
    mapData[(z-1) * MAP_WIDTH + x] = 0;
    mapData[(z+1) * MAP_WIDTH + x] = 0;
    mapData[(z-2) * MAP_WIDTH + x] = 0;
    mapData[(z+2) * MAP_WIDTH + x] = 0;
}
function placeObstacle(x, z, type) {
    const idx = z * MAP_WIDTH + x;
    if(mapData[idx] === 0) {
        if(type === 'box') mapData[idx] = 10;
        if(type === 'belt') mapData[idx] = 11;
        if(type === 'machine') mapData[idx] = 12;
        if(type === 'desk') mapData[idx] = 13;
        if(type === 'server') mapData[idx] = 14;
        if(type === 'pipe') mapData[idx] = 15;
    }
}
function addVentIfValid(x, z, roomID) {
    if(Math.random() > 0.15) return; 
    const idx = z * MAP_WIDTH + x;
    if(mapData[idx] === 0) { mapData[idx] = 5; spawnPoints.push({ pos: new THREE.Vector3(x * TILE_SIZE, 0, z * TILE_SIZE), room: roomID }); }
}

function buildMapMeshes() {
    const wallGeo = new THREE.BoxGeometry(TILE_SIZE, TILE_SIZE * 2.5, TILE_SIZE); 
    const floorGeo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE);
    const ceilGeo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE);
    const doorGeo = new THREE.BoxGeometry(TILE_SIZE, TILE_SIZE * 2.0, TILE_SIZE * 0.2);
    const instances = { wall0: [], wall1: [], wall2: [], floor0: [], floor1: [], floor2: [], ceil: [], vent: [] };
    const dummy = new THREE.Object3D();

    for(let z=0; z<MAP_HEIGHT; z++) {
        for(let x=0; x<MAP_WIDTH; x++) {
            const idx = z * MAP_WIDTH + x;
            const type = mapData[idx];
            const region = roomRegion[idx];
            const posX = x * TILE_SIZE;
            const posZ = z * TILE_SIZE;

            if (type === 1) { 
                let r = region !== -1 ? region : 1;
                dummy.position.set(posX, TILE_SIZE*1.25, posZ);
                dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1); dummy.updateMatrix();
                if(r===0) instances.wall0.push(dummy.matrix.clone());
                if(r===1) instances.wall1.push(dummy.matrix.clone());
                if(r===2) instances.wall2.push(dummy.matrix.clone());
            } else if (type === 0 || type === 3 || type >= 10 || type === 5 || type === 2) { 
                dummy.position.set(posX, 0, posZ);
                dummy.rotation.set(-Math.PI/2, 0, 0); dummy.scale.set(1,1,1); dummy.updateMatrix();
                if(region===0) instances.floor0.push(dummy.matrix.clone());
                if(region===1) instances.floor1.push(dummy.matrix.clone());
                if(region===2) instances.floor2.push(dummy.matrix.clone());

                dummy.position.set(posX, TILE_SIZE * 2.5, posZ); 
                dummy.rotation.set(Math.PI/2, 0, 0); dummy.updateMatrix();
                instances.ceil.push(dummy.matrix.clone());

                if (type === 5) { 
                    dummy.position.set(posX, 0.05, posZ);
                    dummy.rotation.set(-Math.PI/2, 0, 0); dummy.updateMatrix();
                    instances.vent.push(dummy.matrix.clone());
                }
                else if (type === 10) { // Box
                    const h = 1 + Math.random() * 2;
                    const box = new THREE.Mesh(new THREE.BoxGeometry(3, 3*h, 3), mats.box);
                    box.position.set(posX, 1.5*h, posZ);
                    box.rotation.y = (Math.random()-0.5)*0.2;
                    scene.add(box);
                    obstacles.push(box);
                }
                else if (type === 11) { // Belt
                    const belt = new THREE.Mesh(new THREE.BoxGeometry(5, 1, 3), mats.belt);
                    belt.position.set(posX, 0.5, posZ);
                    scene.add(belt);
                    obstacles.push(belt);
                }
                else if (type === 12) { // Machine
                    const mach = new THREE.Mesh(new THREE.BoxGeometry(3, 6, 3), mats.machine);
                    mach.position.set(posX, 3, posZ);
                    scene.add(mach);
                    obstacles.push(mach);
                }
                else if (type === 15) { // Pipe
                    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 12), mats.pipe);
                    pipe.position.set(posX, 6, posZ);
                    scene.add(pipe);
                    obstacles.push(pipe);
                }
                else if (type === 16) { // COMPUTER
                    const deskW = 4, deskD = 2, deskH = 2;
                    const cx = 30 * TILE_SIZE; const cz = 15 * TILE_SIZE;
                    const angle = Math.atan2(posZ - cz, posX - cx);
                    const station = new THREE.Group();
                    station.position.set(posX, 0, posZ);
                    station.rotation.y = -angle + Math.PI/2; 
                    const desk = new THREE.Mesh(new THREE.BoxGeometry(deskW, deskH, deskD), mats.desk);
                    desk.position.set(0, deskH/2, 0); station.add(desk);
                    const monitor = new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 0.2), mats.screen);
                    monitor.position.set(0, deskH + 1.0, -0.5); monitor.rotation.x = -0.2; station.add(monitor);
                    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.5, 1.5), mats.tower);
                    tower.position.set(1.5, deskH + 0.75, 0); station.add(tower);
                    const colBox = new THREE.Mesh(new THREE.BoxGeometry(deskW, deskH*2, deskD), new THREE.MeshBasicMaterial({visible: false}));
                    colBox.position.set(posX, deskH, posZ); obstacles.push(colBox); 
                    scene.add(station);
                }
                else if (type === 2) { 
                    const door = new THREE.Mesh(doorGeo, mats.door);
                    door.position.set(posX, TILE_SIZE * 1.0, posZ);
                    if(x>0 && mapData[z*MAP_WIDTH+(x-1)]===1) door.rotation.y = 0; else door.rotation.y = Math.PI/2;
                    scene.add(door);
                    // Door Logic: 
                    let nextRoom = 0;
                    if(posZ < 40*TILE_SIZE) nextRoom = 2; else nextRoom = 1; 
                    doors.push({ x: x, z: z, mesh: door, cost: 500, isOpen: false, baseY: TILE_SIZE*1.0, unlocksRoom: nextRoom });
                }
            }
        }
    }
    const createInstanced = (arr, geo, mat) => {
        if(arr.length === 0) return;
        const mesh = new THREE.InstancedMesh(geo, mat, arr.length);
        for(let i=0; i<arr.length; i++) mesh.setMatrixAt(i, arr[i]);
        mesh.receiveShadow = true; mesh.castShadow = true; scene.add(mesh);
    };
    createInstanced(instances.wall0, wallGeo, mats.wall0);
    createInstanced(instances.wall1, wallGeo, mats.wall1);
    createInstanced(instances.wall2, wallGeo, mats.wall2);
    createInstanced(instances.floor0, floorGeo, mats.floor0);
    createInstanced(instances.floor1, floorGeo, mats.floor1);
    createInstanced(instances.floor2, floorGeo, mats.floor2);
    createInstanced(instances.ceil, floorGeo, mats.ceil);
    createInstanced(instances.vent, floorGeo, mats.vent);
}

function createLighting() {
    lights = []; 
    emergencyLights = []; // Clear the list

    const lightGeo = new THREE.BoxGeometry(1.0, 0.2, 1.0);

    for(let z=0; z<MAP_HEIGHT; z+=4) {
        for(let x=0; x<MAP_WIDTH; x+=4) {
            const idx = z * MAP_WIDTH + x;
            if(mapData[idx] !== 1) { 
                const region = roomRegion[idx];
                const posX = x * TILE_SIZE;
                const posZ = z * TILE_SIZE;
                
                // 1. Create the Physical Mesh (The fixture on the ceiling)
                // We do this first because these stay forever
                let meshColor = 0x333333;
                if(region === 1) meshColor = 0x332200; // Bronze for factory
                if(region === 2) meshColor = 0xff0000; // Red for control
                
                const mesh = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({color: meshColor}));
                mesh.position.set(posX, TILE_SIZE * 2.4, posZ); 
                scene.add(mesh);

                // 2. Create the Light Source
                if(region === 0) { 
                    // ROOM 0: DIM EMERGENCY LIGHT
                    const l = new THREE.PointLight(0xffffff, 0.5, 40);
                    l.position.set(posX, TILE_SIZE * 2.0, posZ); 
                    scene.add(l);
                    emergencyLights.push(l); // Add to emergency list
                } 
                else if (region === 1 && Math.random() < 0.8) { 
                    // ROOM 1: DIM ORANGE LIGHT
                    const l = new THREE.PointLight(0xffcc88, 0.5, 35);
                    l.position.set(posX, TILE_SIZE * 1.5, posZ); 
                    scene.add(l);
                    emergencyLights.push(l); // Add to emergency list
                }
                else if (region === 2) { 
                    // ROOM 2: CONTROL ROOM (Stays Red until power on)
                    const l = new THREE.PointLight(0xff0000, 2.0, 35); 
                    l.position.set(posX, TILE_SIZE * 1.5, posZ); 
                    l.isControlRoom = true; 
                    l.meshRef = mesh; // Link mesh to change color later
                    scene.add(l);
                    lights.push(l); 
                }
            }
        }
    }
}

function createRayGunModel() {
    // Kept for player hand model
    const group = new THREE.Group();
    const redMat = new THREE.MeshStandardMaterial({ color: 0xaa0000, roughness: 0.3, metalness: 0.6 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x555555 });
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.05), metalMat);
    handle.position.set(0, -0.06, 0.1); handle.rotation.x = -0.2; group.add(handle);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.15), redMat);
    body.position.set(0, 0.02, 0.05); group.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.25, 8), metalMat);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, -0.15); group.add(barrel);
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 8, 16), glowMat);
    r1.position.set(0, 0.02, -0.1); group.add(r1);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.005, 8, 16), glowMat);
    r2.position.set(0, 0.02, -0.2); group.add(r2);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.04, 0.01), metalMat);
    sight.position.set(0, 0.07, -0.25); group.add(sight);
    return group;
}

function createRayGun() {
    rayGunGroup = createRayGunModel();
    camera.add(rayGunGroup);
    rayGunGroup.position.set(0.35, -0.35, -0.5);
    rayGunGroup.visible = false;
}

function createWeapon() {
    gunGroup = new THREE.Group();
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4 });
    const greyMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.5 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.2, metalness: 0.8 });
    const redGlassMat = new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.2 });

    // Detailed M4
    const lowerRec = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.3), darkMat);
    lowerRec.position.set(0, 0, 0.05); gunGroup.add(lowerRec);
    const upperRec = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.3), greyMat);
    upperRec.position.set(0, 0.09, 0.05); gunGroup.add(upperRec);
    const magWell = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.1), darkMat);
    magWell.position.set(0, -0.05, -0.05); gunGroup.add(magWell);
    const bufferTube = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.2), greyMat);
    bufferTube.position.set(0, 0.05, 0.3); gunGroup.add(bufferTube);
    const stockBody = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.2), darkMat);
    stockBody.position.set(0, 0.02, 0.45); gunGroup.add(stockBody);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.1), darkMat);
    grip.position.set(0, -0.12, 0.15); grip.rotation.x = -0.3; gunGroup.add(grip);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.25, 0.09), metalMat);
    mag.position.set(0, -0.18, -0.05); mag.rotation.x = 0.15; gunGroup.add(mag);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.35), darkMat);
    handguard.position.set(0, 0.09, -0.28); gunGroup.add(handguard);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.2), metalMat);
    barrel.position.set(0, 0.09, -0.5); gunGroup.add(barrel);
    
    // Sights
    const sBot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.01, 0.1), darkMat);
    sBot.position.set(0, 0.185, 0.05); gunGroup.add(sBot);
    const sTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.01, 0.1), darkMat);
    sTop.position.set(0, 0.255, 0.05); gunGroup.add(sTop);
    const sLeft = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.06, 0.1), darkMat);
    sLeft.position.set(-0.035, 0.22, 0.05); gunGroup.add(sLeft);
    const sRight = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.06, 0.1), darkMat);
    sRight.position.set(0.035, 0.22, 0.05); gunGroup.add(sRight);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.058, 0.058), redGlassMat);
    lens.position.set(0, 0.22, 0.001); lens.rotation.y = Math.PI; gunGroup.add(lens);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.003, 8), new THREE.MeshBasicMaterial({color: 0xff0000}));
    dot.position.set(0, 0.22, 0.002); dot.rotation.y = Math.PI; gunGroup.add(dot);

    flashlight = new THREE.SpotLight(0xffffff, 80, 70, 0.9, 0.5);
    flashlight.position.set(0.1, 0, -0.2); flashlight.target.position.set(0, 0, -10);
    gunGroup.add(flashlight); gunGroup.add(flashlight.target);
    const spriteMat = new THREE.SpriteMaterial({ map: createMuzzleFlashTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
    muzzleSprite = new THREE.Sprite(spriteMat);
    muzzleSprite.position.set(0, 0.09, -0.7); gunGroup.add(muzzleSprite);
    
    camera.add(gunGroup);
    gunGroup.position.set(0.35, -0.35, -0.5);
}

function createKnife() {
    knifeGroup = new THREE.Group();
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4, metalness: 0.6 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, roughness: 0.2, metalness: 1.0 });
    
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 16), ringMat);
    ring.position.set(0, 0.08, 0.1); ring.rotation.y = Math.PI / 2; knifeGroup.add(ring);
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.04), handleMat);
    h1.position.set(0, 0.04, 0.08); h1.rotation.x = -0.2; knifeGroup.add(h1);
    const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.045), handleMat);
    h2.position.set(0, -0.03, 0.05); h2.rotation.x = 0.1; knifeGroup.add(h2);
    const h3 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.06, 0.05), handleMat);
    h3.position.set(0, -0.08, 0.01); h3.rotation.x = 0.4; knifeGroup.add(h3);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.06, 0.04), bladeMat);
    b1.position.set(0, -0.12, -0.03); b1.rotation.x = 0.6; knifeGroup.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.06, 0.035), bladeMat);
    b2.position.set(0, -0.15, -0.07); b2.rotation.x = 1.0; knifeGroup.add(b2);
    const b3 = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.05, 0.03), bladeMat);
    b3.position.set(0, -0.16, -0.12); b3.rotation.x = 1.4; knifeGroup.add(b3);
    const b4 = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.04, 0.02), bladeMat);
    b4.position.set(0, -0.15, -0.16); b4.rotation.x = 1.8; knifeGroup.add(b4);
    const point = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.04, 4), bladeMat);
    point.position.set(0, -0.13, -0.19); point.rotation.x = 2.2; knifeGroup.add(point);

    camera.add(knifeGroup);
    knifeGroup.position.set(0.4, -0.4, -0.5); 
    knifeGroup.rotation.set(0.2, -0.2, -0.1);
    knifeGroup.visible = false;
}

function switchWeapon(type) {
    gunGroup.visible = false; knifeGroup.visible = false; rayGunGroup.visible = false; isAiming = false;
    if (type === 'rifle') { currentWeapon = 'rifle'; gunGroup.visible = true; weaponDisplay.innerText = "WEAPON: M4 CARBINE"; } 
    else if (type === 'knife') { currentWeapon = 'knife'; knifeGroup.visible = true; weaponDisplay.innerText = "WEAPON: KARAMBIT"; } 
    else if (type === 'raygun') { currentWeapon = 'raygun'; rayGunGroup.visible = true; weaponDisplay.innerText = "WEAPON: RAY GUN"; }
}

   function openDoor(doorObj) {
    doorObj.isOpen = true;
    const idx = doorObj.z * MAP_WIDTH + doorObj.x;
    mapData[idx] = 3; 
    
    // Activate next room
    if(doorObj.unlocksRoom) {
        activeRooms.push(doorObj.unlocksRoom);
    }
    
    updateFlowField();
}

function checkCollision(pos, radius) {
    const minX = Math.floor((pos.x - radius + TILE_SIZE/2) / TILE_SIZE);
    const maxX = Math.floor((pos.x + radius + TILE_SIZE/2) / TILE_SIZE);
    const minZ = Math.floor((pos.z - radius + TILE_SIZE/2) / TILE_SIZE);
    const maxZ = Math.floor((pos.z + radius + TILE_SIZE/2) / TILE_SIZE);

    for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
            if (x < 0 || x >= MAP_WIDTH || z < 0 || z >= MAP_HEIGHT) return true;
            const type = mapData[z * MAP_WIDTH + x];
            if (type === 1 || type === 2 || type >= 10) {
                const tileX = x * TILE_SIZE;
                const tileZ = z * TILE_SIZE;
                const closestX = Math.max(tileX - TILE_SIZE/2, Math.min(pos.x, tileX + TILE_SIZE/2));
                const closestZ = Math.max(tileZ - TILE_SIZE/2, Math.min(pos.z, tileZ + TILE_SIZE/2));
                const dx = pos.x - closestX;
                const dz = pos.z - closestZ;
                if ((dx*dx + dz*dz) < (radius*radius)) return true;
            }
        }
    }
    return false;
}

function updateFlowField() {
    const playerGridX = Math.round(camera.position.x / TILE_SIZE);
    const playerGridZ = Math.round(camera.position.z / TILE_SIZE);
    flowField = new Array(MAP_WIDTH * MAP_HEIGHT).fill(null);
    const queue = [];
    const visited = new Uint8Array(MAP_WIDTH * MAP_HEIGHT); 
    const startIdx = playerGridZ * MAP_WIDTH + playerGridX;
    if (startIdx < 0 || startIdx >= flowField.length) return;
    queue.push({ idx: startIdx, dist: 0 });
    visited[startIdx] = 1;
    const neighbors = [-MAP_WIDTH, 1, MAP_WIDTH, -1];
    while(queue.length > 0) {
        const current = queue.shift();
        const currIdx = current.idx;
        const cx = currIdx % MAP_WIDTH;
        const cy = Math.floor(currIdx / MAP_WIDTH);
        for(let i=0; i<4; i++) {
            const nIdx = currIdx + neighbors[i];
            const nx = nIdx % MAP_WIDTH;
            const ny = Math.floor(nIdx / MAP_WIDTH);
            if(nx >= 0 && nx < MAP_WIDTH && ny >= 0 && ny < MAP_HEIGHT) {
                const type = mapData[nIdx];
                if((type === 0 || type === 3 || type === 5) && visited[nIdx] === 0) {
                    visited[nIdx] = 1;
                    const dx = (cx - nx) * TILE_SIZE;
                    const dz = (cy - ny) * TILE_SIZE;
                    const dir = new THREE.Vector3(dx, 0, dz).normalize();
                    flowField[nIdx] = dir;
                    queue.push({ idx: nIdx, dist: current.dist + 1 });
                }
            }
        }
    }
}

function spawnZombie() {
    if(spawnPoints.length === 0) return;
    const pPos = camera.position;
    
    // Filter spawns: Must be in an ACTIVE room, and valid distance
    let validSpawns = spawnPoints.filter(sp => {
        if(!activeRooms.includes(sp.room)) return false; // Only active rooms
        const d = sp.pos.distanceTo(pPos);
        return d > 15 && d < 60;
    });

    // Fallback to active rooms if distance check fails
    if(validSpawns.length === 0) {
        validSpawns = spawnPoints.filter(sp => activeRooms.includes(sp.room));
    }

    if(validSpawns.length === 0) return; // Should not happen

    const sp = validSpawns[Math.floor(Math.random()*validSpawns.length)];
    const group = new THREE.Group();
    // RESTORED PIXEL ZOMBIE TEXTURES
    const skinMat = new THREE.MeshStandardMaterial({ map: createTexture('skin') });
    const clothMat = new THREE.MeshStandardMaterial({ map: createTexture('clothes') });
    
    // Bigger, more realistic shape
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), skinMat);
    head.position.y = 2.9; 

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.5, 0.6), clothMat);
    body.position.y = 1.75;

    // Legs (visual only, part of group)
    const legs = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.6), clothMat);
    legs.position.y = 0.5;

    // Separate Arms for animation
    const armGeo = new THREE.BoxGeometry(0.45, 0.45, 1.4);
    const leftArm = new THREE.Mesh(armGeo, skinMat);
    leftArm.position.set(-0.8, 2.0, 0.5);
    
    const rightArm = new THREE.Mesh(armGeo, skinMat);
    rightArm.position.set(0.8, 2.0, 0.5);

    group.add(head);
    group.add(body);
    group.add(legs);
    group.add(leftArm);
    group.add(rightArm);

    group.position.copy(sp.pos);
    scene.add(group);
    zombies.push({ 
        mesh: group, 
        leftArm: leftArm, 
        rightArm: rightArm, 
        hp: 20 + wave*5, 
        speed: 3.5 + wave*0.1, 
        state: 'chasing', 
        attackTimer: 0 
    });
}

function shoot() {
    const now = performance.now();
    if(currentWeapon === 'raygun') {
            if (now - lastShotTime < rayGunRate) return;
            lastShotTime = now;
            playRayGunSound();
            rayGunGroup.position.z += 0.2; rayGunGroup.rotation.x += 0.2;
            raycaster.setFromCamera(new THREE.Vector2(), camera);
            const zMeshes = zombies.map(z => z.mesh);
            const hits = raycaster.intersectObjects([...zMeshes, ...obstacles], true);
            let hitPoint = raycaster.ray.at(50, new THREE.Vector3());
            if(hits.length > 0) {
                hitPoint = hits[0].point;
                let hitObj = hits[0].object;
                while(hitObj.parent && hitObj.parent.type !== 'Scene') {
                const z = zombies.find(z => z.mesh === hitObj.parent);
                if(z) {
                    z.hp -= 100; 
                    if(z.hp <= 0) { scene.remove(z.mesh); zombies = zombies.filter(el => el !== z); score += 100; scoreDisplay.innerText = score; }
                    break;
                }
                hitObj = hitObj.parent;
                }
            }
            const mat = new THREE.LineBasicMaterial({ color: 0x00ff00, linewidth: 3 });
            const geo = new THREE.BufferGeometry().setFromPoints([rayGunGroup.getWorldPosition(new THREE.Vector3()), hitPoint]);
            const line = new THREE.Line(geo, mat);
            scene.add(line); tracers.push({ mesh: line, life: 0.2 });
            return;
    }

    if (currentWeapon === 'knife') {
        // Melee
        if (knifeAnimTimer === 0) { 
            knifeAnimTimer = 1; 
            let hitSomething = false;
            raycaster.setFromCamera(new THREE.Vector2(), camera);
            const zombieMeshes = zombies.map(z => z.mesh);
            const hitObjects = raycaster.intersectObjects(zombieMeshes, true);
            if(hitObjects.length > 0 && hitObjects[0].distance < 2.5) {
                let hitObj = hitObjects[0].object;
                while(hitObj.parent && hitObj.parent.type !== 'Scene') {
                    if(zombies.find(z => z.mesh === hitObj.parent)) { hitObj = hitObj.parent; break; }
                    hitObj = hitObj.parent;
                }
                const zData = zombies.find(z => z.mesh === hitObj);
                if(zData) {
                    hitSomething = true; zData.hp -= 25;
                    if(zData.hp <= 0) { scene.remove(zData.mesh); zombies = zombies.filter(z => z !== zData); score += 100; scoreDisplay.innerText = score; }
                }
            }
            playKnifeSound(hitSomething);
        }
        return; 
    }

    if (now - lastShotTime < fireRate) return;
    lastShotTime = now;
    playGunSound();
        const recoilAmount = isAiming ? 0.05 : 0.15;
    gunGroup.position.z += recoilAmount;
    gunGroup.rotation.x += recoilAmount * 0.5;
    muzzleSprite.material.opacity = 1; muzzleSprite.material.rotation = Math.random() * Math.PI;
    
    raycaster.setFromCamera(new THREE.Vector2(), camera);
    const zombieMeshes = zombies.map(z => z.mesh);
    const hitObjects = raycaster.intersectObjects([...zombieMeshes, ...obstacles], true);
    
    let hitPoint;
    if (hitObjects.length > 0) {
        hitPoint = hitObjects[0].point;
        let hitObj = hitObjects[0].object;
        while(hitObj.parent && hitObj.parent.type !== 'Scene') {
            if(zombies.find(z => z.mesh === hitObj.parent)) { hitObj = hitObj.parent; break; }
            hitObj = hitObj.parent;
        }
        const zData = zombies.find(z => z.mesh === hitObj);
        if (zData) {
            zData.hp -= 10;
            if(zData.hp <= 0) { scene.remove(zData.mesh); zombies = zombies.filter(z => z !== zData); score += 100; scoreDisplay.innerText = score; }
        }
    } else {
        const ray = raycaster.ray;
        hitPoint = ray.at(50, new THREE.Vector3());
    }
    const muzzlePos = new THREE.Vector3();
    muzzleSprite.getWorldPosition(muzzlePos);
    const points = [muzzlePos, hitPoint];
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.8 });
    const line = new THREE.Line(geometry, material);
    scene.add(line); tracers.push({ mesh: line, life: 1.0 });
}

function takeDamage() {
    PLAYER.health -= 25;
    damageOverlay.style.opacity = 0.8;
    setTimeout(() => damageOverlay.style.opacity = 0, 200);
    healthFill.style.width = Math.max(0, PLAYER.health) + '%';
    if(PLAYER.health <= 0) {
        isGameActive = false;
        controls.unlock();
        menuOverlay.style.display = 'flex';
        document.querySelector('h1').innerText = "TERMINATED";
        startBtn.innerText = "REBOOT SYSTEM";
        startBtn.onclick = () => location.reload();
    }
}

function nextWave() {
    wave++; 
    waveDisplay.innerText = wave; 
    // INCREASED SPAWN COUNT: 10 base + 4 per wave
    zombiesToSpawn = 10 + Math.floor(wave * 4); 
    PLAYER.health = Math.min(PLAYER.maxHealth, PLAYER.health + 25); 
    healthFill.style.width = PLAYER.health + '%';
}

function startSlide() {
    if(isSliding || !canJump) return;
    isSliding = true; slideTimer = 0.8; 
    const inputZ = Number(moveBackward) - Number(moveForward);
    const inputX = Number(moveLeft) - Number(moveRight);
    const inputVec = new THREE.Vector3(inputX, 0, inputZ).normalize();
    if (inputVec.length() > 0) { inputVec.multiplyScalar(PLAYER.slideSpeed); velocity.x = inputVec.x; velocity.z = inputVec.z; } 
    else { velocity.x = 0; velocity.z = -PLAYER.slideSpeed; }
}

function onKeyDown(e) {
    switch (e.code) {
        case 'KeyW': moveForward = true; break;
        case 'KeyA': moveLeft = true; break;
        case 'KeyS': moveBackward = true; break;
        case 'KeyD': moveRight = true; break;
        case 'ShiftLeft': isSprinting = true; break;
        case 'Digit1': switchWeapon('rifle'); break;
        case 'Digit2': if(hasRayGun) switchWeapon('raygun'); break;
        case 'Digit3': switchWeapon('knife'); break;
        case 'KeyC': if (isSliding) { isSliding = false; slideTimer = 0; } else { startSlide(); } break;
        case 'KeyF': flashlight.intensity = flashlight.intensity > 0 ? 0 : 80; break;
        case 'KeyE': tryInteract(); break;
        case 'Space': if (canJump) { if(isSliding) { isSliding = false; slideTimer = 0; } velocity.y += PLAYER.jumpHeight; canJump = false; } break;
    }
}

function onKeyUp(e) {
    switch (e.code) {
        case 'KeyW': moveForward = false; break;
        case 'KeyA': moveLeft = false; break;
        case 'KeyS': moveBackward = false; break;
        case 'KeyD': moveRight = false; break;
        case 'ShiftLeft': isSprinting = false; break;
    }
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    requestAnimationFrame(animate);
    if (!isGameActive) return;

    const time = performance.now();
    const delta = Math.min((time - prevTime) / 1000, 0.1);
    prevTime = time;

    // DOOR ANIMATION FIX
    doors.forEach(d => {
        if(d.isOpen && d.mesh.position.y < d.baseY + 4.0) {
            d.mesh.position.y += delta * 5.0; // Faster opening speed
        }
    });

    lights.forEach(l => {
        if(l.type === 'flicker') {
            l.light.intensity = l.baseInt + (Math.random() - 0.5) * 2.0;
        } else if (l.type === 'pulse') {
            l.light.intensity = l.baseInt + Math.sin(time * 0.005 * l.speed) * 1.0;
        }
    });

    checkInteractions();

    let targetSpeed = PLAYER.walkSpeed;
    if (isSprinting && !isAiming && !isSliding) {
        targetSpeed = PLAYER.runSpeed;
    }

    if (isSliding) {
        slideTimer -= delta;
        velocity.x -= velocity.x * 2.0 * delta; velocity.z -= velocity.z * 2.0 * delta;
        const hSpeed = Math.sqrt(velocity.x*velocity.x + velocity.z*velocity.z);
        if (slideTimer <= 0 || hSpeed < 2.0) isSliding = false;
        currentHeight = THREE.MathUtils.lerp(currentHeight, PLAYER.crouchHeight, delta * 15);
    } else {
        let damping = canJump ? 10.0 : 1.0;
        if (!canJump && currentWeapon === 'rifle') damping = 3.0;
        velocity.x -= velocity.x * damping * delta; velocity.z -= velocity.z * damping * delta;
        moveDirection.z = Number(moveForward) - Number(moveBackward);
        moveDirection.x = Number(moveRight) - Number(moveLeft);
        moveDirection.normalize();
        const airControl = canJump ? 1.0 : 0.3; 
        if (moveForward || moveBackward) velocity.z -= moveDirection.z * targetSpeed * 10.0 * delta * airControl;
        if (moveLeft || moveRight) velocity.x -= moveDirection.x * targetSpeed * 10.0 * delta * airControl;
        currentHeight = THREE.MathUtils.lerp(currentHeight, PLAYER.height, delta * 15);
    }

    velocity.y -= 9.8 * 4.0 * delta; 
    camera.position.y += velocity.y * delta;
    if (camera.position.y < currentHeight) { velocity.y = 0; camera.position.y = currentHeight; canJump = true; }

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0; forward.normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    right.y = 0; right.normalize();
    const dX = -velocity.x * delta; const dZ = -velocity.z * delta;
    const worldX = (right.x * dX) + (forward.x * dZ); const worldZ = (right.z * dX) + (forward.z * dZ);
    camera.position.x += worldX; if(checkCollision(camera.position, PLAYER.radius)) camera.position.x -= worldX;
    camera.position.z += worldZ; if(checkCollision(camera.position, PLAYER.radius)) camera.position.z -= worldZ;

    // Weapon Anim
    const hipPos = new THREE.Vector3(0.35, -0.35, -0.5);
    const adsPos = new THREE.Vector3(0, -0.22, -0.4);
    const targetPos = (isAiming && currentWeapon==='rifle') ? adsPos : hipPos;
    let targetFOV = (isAiming && currentWeapon==='rifle') ? 40 : (isSprinting ? 85 : 75);

    if(currentWeapon === 'rifle') {
        gunGroup.position.lerp(targetPos, delta * 15);
        gunGroup.rotation.x = THREE.MathUtils.lerp(gunGroup.rotation.x, 0, delta * 10);
        
        // FIXED SWAY LOGIC
        if (!isAiming) {
            if (isSprinting) {
                // SPRINTING: Heavy, sway
                const swayAmp = 0.005;
                const freq = 0.005; // Faster bob frequency
                gunGroup.position.x += Math.sin(time * freq) * swayAmp;
                gunGroup.position.y += Math.cos(time * freq * 2) * swayAmp;
                
        }
}

    } else if (currentWeapon === 'raygun') {
        rayGunGroup.position.lerp(hipPos, delta * 15); 
        rayGunGroup.rotation.x = THREE.MathUtils.lerp(rayGunGroup.rotation.x, 0, delta * 10);
    } else if (currentWeapon === 'knife') {
        // Knife Anim
            if (knifeAnimTimer > 0) {
            knifeAnimTimer -= delta * 5; if(knifeAnimTimer < 0) knifeAnimTimer = 0;
            const t = 1.0 - knifeAnimTimer;
            knifeGroup.rotation.z = -Math.sin(t * Math.PI) * 1.5;
            knifeGroup.rotation.x = Math.sin(t * Math.PI) * 0.5;
            knifeGroup.position.z = -0.4 - Math.sin(t * Math.PI) * 0.2;
        } else {
            knifeGroup.position.set(0.4, -0.4, -0.5);
            knifeGroup.rotation.set(0.2, -0.2, -0.1);
        }
    }

    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFOV, delta * 10);
    camera.updateProjectionMatrix();

    // Game Logic
    checkInteractions();
    pathUpdateTimer += delta; if(pathUpdateTimer > 0.25) { updateFlowField(); pathUpdateTimer = 0; }
    for (let i = tracers.length - 1; i >= 0; i--) {
        const t = tracers[i]; t.life -= delta * 10; t.mesh.material.opacity = t.life;
        if (t.life <= 0) { scene.remove(t.mesh); tracers.splice(i, 1); }
    }
    if(muzzleSprite && muzzleSprite.material.opacity > 0) muzzleSprite.material.opacity -= delta * 10;
    if(isShooting && !isSprinting) shoot();

    enemyDisplay.innerText = zombies.length + zombiesToSpawn;
    if (zombies.length === 0 && zombiesToSpawn === 0) nextWave();
    if (zombiesToSpawn > 0) { spawnTimer += delta; if(spawnTimer > 2.0) { spawnZombie(); zombiesToSpawn--; spawnTimer = 0; } }

// --- NEW ZOMBIE AI (FIXED ATTACK) ---
    const playerPos = camera.position; 
    
    zombies.forEach(z => {
        // 1. Look at player (keep upright)
        z.mesh.lookAt(playerPos.x, z.mesh.position.y, playerPos.z);
        
        // 2. Calculate Distances
        const dist = z.mesh.position.distanceTo(playerPos); // 3D Distance (for separation/visuals)
        const flatDist = Math.sqrt(                         // 2D Distance (for logic)
            (z.mesh.position.x - playerPos.x)**2 + 
            (z.mesh.position.z - playerPos.z)**2
        );

        if (z.state === 'attacking') {
            z.attackTimer += delta;
            
            // Animation: Swing arms
            const swing = Math.sin((z.attackTimer/0.6) * Math.PI) * 2.0;
            z.leftArm.rotation.x = swing; 
            z.rightArm.rotation.x = swing;

            // Damage Check (Halfway through swing)
            if(z.attackTimer > 0.3 && !z.didDamage) {
                // Use flat distance here too so they don't miss if you crouch/jump
                if(flatDist < 2.8) { 
                    takeDamage(); 
                }
                z.didDamage = true;
            }
            
            // Reset to chasing
            if(z.attackTimer > 0.6) {
                z.state = 'chasing'; 
                z.attackTimer = 0; 
                z.leftArm.rotation.x = 0; 
                z.rightArm.rotation.x = 0;
            }
        } else {
            // --- MOVEMENT ---
            let moveDir = new THREE.Vector3();

            // Stuck Logic
            let forcePathfinding = false;
            if (z.hitWall) {
                z.hitWallTimer = (z.hitWallTimer || 0) + delta;
                if(z.hitWallTimer < 1.5) forcePathfinding = true; 
                else { z.hitWall = false; z.hitWallTimer = 0; }   
            }

            const canSee = flatDist < 25.0 && hasLineOfSight(z.mesh.position, playerPos);

            // Decision: Direct vs Pathfinding
            if (!forcePathfinding && canSee) {
                moveDir.subVectors(playerPos, z.mesh.position).normalize();
            } 
            else {
                const gx = Math.round(z.mesh.position.x / TILE_SIZE);
                const gz = Math.round(z.mesh.position.z / TILE_SIZE);
                const idx = gz * MAP_WIDTH + gx;
                
                if (idx >= 0 && idx < flowField.length && flowField[idx]) {
                    moveDir.copy(flowField[idx]);
                    // Centering Force
                    const tileCenterX = gx * TILE_SIZE;
                    const tileCenterZ = gz * TILE_SIZE;
                    const toCenter = new THREE.Vector3(tileCenterX - z.mesh.position.x, 0, tileCenterZ - z.mesh.position.z);
                    toCenter.normalize().multiplyScalar(0.8); 
                    moveDir.add(toCenter);
                } else {
                    moveDir.subVectors(playerPos, z.mesh.position).normalize();
                }
            }

            // Separation
            zombies.forEach(otherZ => {
                if (z === otherZ) return;
                const d = z.mesh.position.distanceToSquared(otherZ.mesh.position);
                if (d < 2.5) { 
                    const push = new THREE.Vector3().subVectors(z.mesh.position, otherZ.mesh.position).normalize();
                    moveDir.add(push.multiplyScalar(2.0)); 
                }
            });

            moveDir.normalize();
            moveDir.y = 0;
            
            // Move & Slide
            const moveStep = moveDir.multiplyScalar(z.speed * delta);
            const zRadius = 0.4;
            let collided = false;

            z.mesh.position.x += moveStep.x;
            if(checkCollision(z.mesh.position, zRadius)) {
                z.mesh.position.x -= moveStep.x;
                collided = true;
            }

            z.mesh.position.z += moveStep.z;
            if(checkCollision(z.mesh.position, zRadius)) {
                z.mesh.position.z -= moveStep.z;
                collided = true;
            }

            if(collided) z.hitWall = true;

            // ATTACK TRIGGER (Using Flat Distance)
            // 2.5 allows them to hit you from roughly "arm's reach"
            if (flatDist < 2.5) { 
                z.state = 'attacking'; 
                z.attackTimer = 0; 
                z.didDamage = false; 
            }
        }
    });

    renderer.render(scene, camera);
}
function createPowerSwitchMesh() {
    const group = new THREE.Group();

    // 1. The White Base Plate
    // We use mats.switch (defined in your global materials)
    const plateGeo = new THREE.BoxGeometry(1.5, 2.5, 0.1);
    const plate = new THREE.Mesh(plateGeo, mats.switch);
    group.add(plate);

    // 2. The Pivot Point (The hinge at the bottom)
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0, -0.5, 0.2); // Move pivot to bottom of plate

    // 3. The Red Handle (The moving part)
    // We use mats.lever (defined in your global materials)
    const handleGeo = new THREE.CylinderGeometry(0.1, 0.15, 0.8);
    const handle = new THREE.Mesh(handleGeo, mats.lever);
    handle.position.set(0, 1.2, 0); // Shift handle up so it rotates around the pivot
    leverPivot.add(handle);

    // 4. The Frame (Square arms holding the handle)
    const armGeo = new THREE.BoxGeometry(0.1, 1.2, 0.1);
    
    const armL = new THREE.Mesh(armGeo, mats.lever);
    armL.position.set(-0.4, 0.6, 0);
    leverPivot.add(armL);

    const armR = new THREE.Mesh(armGeo, mats.lever);
    armR.position.set(0.4, 0.6, 0);
    leverPivot.add(armR);

    const barGeo = new THREE.BoxGeometry(1.0, 0.15, 0.15);
    const bar = new THREE.Mesh(barGeo, mats.lever);
    bar.position.set(0, 0.6, 0);
    leverPivot.add(bar);

    // 5. Set Initial "OFF" Position
    leverPivot.rotation.x = -0.8; // Angled down/forward
    
    group.add(leverPivot);

    // Return the group (for the scene) and the lever (to animate it)
    return { mesh: group, lever: leverPivot };
}

function setupPowerSwitch() {
    const switchData = createPowerSwitchMesh();
    // Position on the back wall of Room 2
    switchData.mesh.position.set(30 * TILE_SIZE, TILE_SIZE * 1.5, 7.5 * TILE_SIZE + 0.2);
    switchData.mesh.scale.set(2, 2, 2);
    scene.add(switchData.mesh);

    powerSwitch = {
pos: switchData.mesh.position,
        cost: 3000,
        lever: switchData.lever,
        active: false,
        type: 'power'
    };
}

function checkInteractions() {
    if(!isGameActive) return;
    const pPos = camera.position;
    let interactObj = null;
    let minDst = 10.0;
    let interactType = '';

    // 1. Doors
    doors.forEach(d => {
        if(!d.isOpen) {
            const dst = pPos.distanceTo(d.mesh.position);
            if(dst < 8.0 && dst < minDst) { minDst = dst; interactObj = d; interactType = 'door'; }
        }
    });

    // 2. Wall Buys
    wallBuys.forEach(wb => {
        const dst = pPos.distanceTo(wb.pos);
        if(dst < 8.0 && dst < minDst) { minDst = dst; interactObj = wb; interactType = 'wallbuy'; }
    });

    // 3. Power Switch
    if(powerSwitch && !powerSwitch.active) {
        const dst = pPos.distanceTo(powerSwitch.pos);
        if(dst < 8.0 && dst < minDst) { minDst = dst; interactObj = powerSwitch; interactType = 'power'; }
    }

    // 4. Escape Door (New)
    if(escapeDoor) {
        const dst = pPos.distanceTo(escapeDoor.pos);
        if(dst < 8.0 && dst < minDst) { minDst = dst; interactObj = escapeDoor; interactType = 'escape'; }
    }

    activeInteraction = interactObj;
    
    // Update UI Text
    if(activeInteraction) {
        interactPrompt.style.display = 'block';
        let cost = activeInteraction.cost;
        let text = "";
        let color = '#ffffff';
        
        if(interactType === 'door') text = "UNLOCK";
        else if(interactType === 'wallbuy') text = "BUY WEAPON";
        else if(interactType === 'power') text = "TURN ON POWER";
        else if(interactType === 'escape') {
            if(!powerOn) {
                text = "REQUIRES POWER";
                cost = ""; // Don't show cost if power is off
                color = '#ff0000';
            } else {
                text = "ESCAPE FACILITY";
            }
        }
        
        // Format the text
        if(cost !== "") {
            interactPrompt.innerText = `PRESS E TO ${text} [${cost}]`;
            interactPrompt.style.color = score >= cost ? '#00ff00' : '#ff0000';
        } else {
            interactPrompt.innerText = text;
            interactPrompt.style.color = color;
        }

    } else {
        interactPrompt.style.display = 'none';
    }
}

function tryInteract() {
    if(!activeInteraction) return;
    if(activeInteraction.type === 'escape' && !powerOn) return;
    if(score < activeInteraction.cost) return;

    score -= activeInteraction.cost; 
    scoreDisplay.innerText = score;
    
    // --- INTERACTION LOGIC ---

    // 1. POWER SWITCH
    if(activeInteraction === powerSwitch) {
        powerOn = true;
        activeInteraction.active = true;
        activeInteraction.lever.rotation.x = 0.8; 
        
        // A. REMOVE OLD DIM LIGHTS
        emergencyLights.forEach(l => scene.remove(l));
        emergencyLights = []; // Clear array

        // B. SPAWN NEW BRIGHT LIGHTS
        // We scan the map one more time to place the bright versions
        for(let z=0; z<MAP_HEIGHT; z+=4) {
            for(let x=0; x<MAP_WIDTH; x+=4) {
                const idx = z * MAP_WIDTH + x;
                if(mapData[idx] !== 1) { 
                    const region = roomRegion[idx];
                    const posX = x * TILE_SIZE;
                    const posZ = z * TILE_SIZE;

                    if(region === 0) {
                        // NEW BRIGHT WHITE LIGHT
                        const l = new THREE.PointLight(0xffffff, 30.0, 40);
                        l.position.set(posX, TILE_SIZE * 2.0, posZ);
                        scene.add(l);
                    }
                    else if(region === 1 && Math.random() < 0.8) {
                        // NEW BRIGHT ORANGE LIGHT
                        const l = new THREE.PointLight(0xFFF4DD, 20.5, 35);
                        l.position.set(posX, TILE_SIZE * 1.5, posZ);
                        scene.add(l);
                    }
                }
            }
        }

        // C. UPDATE ROOM 2 (CONTROL ROOM) LIGHTS
        lights.forEach(l => {
            if(l.isControlRoom) {
                l.color.setHex(0x00ff00); // Turn Green
                l.intensity = 3.0;
                if(l.meshRef) l.meshRef.material.color.setHex(0x00ff00);
            } 
        });

        // D. UPDATE MATERIALS (Screens & Door)
        mats.screen.emissive.setHex(0x00ff00);
        mats.escape.emissive.setHex(0x00ff00); // Turn stripes Green
        scene.background = new THREE.Color(0x222222); // Brighten Sky
    }
    
    // 2. ESCAPE DOOR
    else if(activeInteraction.type === 'escape') {
        isGameActive = false;
        controls.unlock();
        menuOverlay.style.display = 'flex';
        document.querySelector('h1').innerText = "MISSION ACCOMPLISHED";
        document.querySelector('h1').style.color = "#00ff00";
        document.getElementById('start-btn').innerText = "PLAY AGAIN";
        document.getElementById('start-btn').onclick = () => location.reload();
    }
    // 3. WALL BUY
    else if(activeInteraction.weapon === 'raygun') {
        hasRayGun = true; switchWeapon('raygun');
    } 
    // 4. DOORS
    else if(activeInteraction.isOpen === false) {
        openDoor(activeInteraction);
    }
}
function setupEscapeDoor() {
    // Room 0 Center Back Wall
    const x = 30 * TILE_SIZE;
    const z = 73.5 * TILE_SIZE; 

    const doorGroup = new THREE.Group();
    doorGroup.position.set(x, 0, z);
    scene.add(doorGroup);

    // --- MATERIALS ---

    // 1. Frame: Dark Grey
    const matFrame = new THREE.MeshLambertMaterial({ color: 0x222222 }); 

    // 2. Panels: Metallic Grey (STATIC - Will not change color)
    const matPanel = new THREE.MeshLambertMaterial({ 
        color: 0x353D46, // Steel Grey
    }); 

    // 3. Stripes: The Status Lights (Starts RED)
    const matStripe = new THREE.MeshStandardMaterial({ 
        color: 0x000000,       // Black base
        emissive: 0xff0000,    // GLOWS RED initially
        emissiveIntensity: 3.0, // Very bright glow
        roughness: 0.2
    });

    // 4. Lock: Dark Grey
    const matLock = new THREE.MeshLambertMaterial({ color: 0x111111 });

    // --- GEOMETRY ---

    // 1. Outer Frame
    const frame = new THREE.Mesh(
        new THREE.BoxGeometry(TILE_SIZE * 2.4, TILE_SIZE * 2.6, TILE_SIZE * 0.5),
        matFrame
    );
    frame.position.y = TILE_SIZE * 1.2;
    doorGroup.add(frame);

    // 2. Door Panels
    const pW = (TILE_SIZE * 2.0) / 2 - 0.2; 
    const pH = TILE_SIZE * 2.2;
    const pD = TILE_SIZE * 0.4; 

    const left = new THREE.Mesh(new THREE.BoxGeometry(pW, pH, pD), matPanel);
    left.position.set(-pW/2 - 0.1, TILE_SIZE * 1.05, -0.5);
    doorGroup.add(left);

    const right = new THREE.Mesh(new THREE.BoxGeometry(pW, pH, pD), matPanel);
    right.position.set(pW/2 + 0.1, TILE_SIZE * 1.05, -0.5);
    doorGroup.add(right);

    // 3. Status Stripes (The parts that will glow)
    const stripeGeo = new THREE.BoxGeometry(pW - 1.5, 0.3, pD + 0.05);
    
    const lStripe = new THREE.Mesh(stripeGeo, matStripe);
    lStripe.position.set(-pW/2 - 0.1, TILE_SIZE * 1.5, -0.5);
    doorGroup.add(lStripe);

    const rStripe = new THREE.Mesh(stripeGeo, matStripe);
    rStripe.position.set(pW/2 + 0.1, TILE_SIZE * 1.5, -0.5);
    doorGroup.add(rStripe);

    // 4. Center Lock
    const lock = new THREE.Mesh(new THREE.BoxGeometry(1.5, 4.0, 0.6), matLock);
    lock.position.set(0, TILE_SIZE * 1.05, -0.8); 
    doorGroup.add(lock);

    // 5. Dedicated Light
    const doorLight = new THREE.PointLight(0xffffff, 1.5, 20);
    doorLight.position.set(0, TILE_SIZE * 2, -5); 
    doorGroup.add(doorLight);

    // --- LOGIC LINKING ---
    
    // CRITICAL CHANGE: We link 'mats.escape' to 'matStripe'.
    // This means when power turns on, the game will turn the STRIPES green,
    // leaving the door panels grey.
    mats.escape = matStripe; 

    escapeDoor = {
        pos: new THREE.Vector3(x, TILE_SIZE, z - 4), 
        cost: 10000,
        type: 'escape'
    };
}
function createSpecimenTanks() {
    // Room 2 coordinates (Based on your generateFixedMap r2 variable)
    const r2 = { x: 23, z: 8, w: 14, h: 14 }; 
    
    // Coordinates for the 4 corners inside the room
    const corners = [
        { x: r2.x + 2, z: r2.z + 2 },             // Top Left
        { x: r2.x + r2.w - 3, z: r2.z + 2 },      // Top Right
        { x: r2.x + 2, z: r2.z + r2.h - 3 },      // Bottom Left
        { x: r2.x + r2.w - 3, z: r2.z + r2.h - 3} // Bottom Right
    ];

    // Geometries
    const glassGeo = new THREE.CylinderGeometry(3.5, 3.5, 10, 16); // Tube
    const capGeo = new THREE.CylinderGeometry(4.0, 4.0, 1, 16);    // Metal Caps
    
    // Materials
    const glassMat = new THREE.MeshPhysicalMaterial({ 
        color: 0x88ffaa,     // Light Greenish
        metalness: 0.1,
        roughness: 0.1,
        transparent: true, 
        opacity: 0.3,        // See-through
        transmission: 0.5    // Glass effect
    });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.4, metalness: 0.8 });

    corners.forEach(pos => {
        const group = new THREE.Group();
        const pixelX = pos.x * TILE_SIZE;
        const pixelZ = pos.z * TILE_SIZE;

        // 1. Glass Tube
        const tube = new THREE.Mesh(glassGeo, glassMat);
        tube.position.y = 5;
        group.add(tube);

        // 2. Metal Caps (Top and Bottom)
        const botCap = new THREE.Mesh(capGeo, capMat);
        botCap.position.y = 0.5;
        group.add(botCap);

        const topCap = new THREE.Mesh(capGeo, capMat);
        topCap.position.y = 9.5;
        group.add(topCap);

        // 3. Internal Green Light (Eerie glow)
        const light = new THREE.PointLight(0x00ff00, 2.0, 15);
        light.position.set(0, 5, 0);
        group.add(light);

        // 4. Floating Zombie Mesh (Static decoration)
        // We recreate the zombie geometry here so it doesn't move with AI
        const zGroup = new THREE.Group();
        const skinMat = new THREE.MeshStandardMaterial({ map: createTexture('skin') });
        const clothMat = new THREE.MeshStandardMaterial({ map: createTexture('clothes') });

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), skinMat);
        head.position.y = 1.4; 
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.5, 0.6), clothMat);
        body.position.y = 0.25;
        const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 0.4), skinMat);
        lArm.position.set(-0.7, 0.5, 0.3); lArm.rotation.x = -0.5; // Floating pose
        const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 0.4), skinMat);
        rArm.position.set(0.7, 0.5, 0.3); rArm.rotation.x = -0.5; // Floating pose

        zGroup.add(head); zGroup.add(body); zGroup.add(lArm); zGroup.add(rArm);
        
        // Position zombie inside tube
        zGroup.position.y = 4.0;
        zGroup.rotation.y = Math.random() * Math.PI; // Random rotation
        zGroup.rotation.z = 0.1; // Slight tile
        group.add(zGroup);

        // 5. Bubbles (Optional Particles)
        for(let i=0; i<5; i++) {
            const bub = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), glassMat);
            bub.position.set((Math.random()-0.5)*2, 2 + Math.random()*6, (Math.random()-0.5)*2);
            group.add(bub);
        }

        // Place in world
        group.position.set(pixelX, 0, pixelZ);
        scene.add(group);

        // Add collision (Invisible box so you can't walk through it)
        const collider = new THREE.Mesh(new THREE.BoxGeometry(6, 10, 6), new THREE.MeshBasicMaterial({visible:false}));
        collider.position.set(pixelX, 5, pixelZ);
        obstacles.push(collider);
    });
}

function hasLineOfSight(start, end) {
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const dist = Math.sqrt(dx*dx + dz*dz);
    
    // INCREASED PRECISION: Check every 1.0 unit (was TILE_SIZE/2)
    const stepSize = 1.0; 
    const steps = Math.ceil(dist / stepSize);
    
    const stepX = dx / steps;
    const stepZ = dz / steps;

    let cx = start.x;
    let cz = start.z;

    for (let i = 0; i < steps; i++) {
        cx += stepX;
        cz += stepZ;
        
        const gx = Math.floor((cx + TILE_SIZE/2) / TILE_SIZE);
        const gz = Math.floor((cz + TILE_SIZE/2) / TILE_SIZE);
        
        if(gx < 0 || gx >= MAP_WIDTH || gz < 0 || gz >= MAP_HEIGHT) return false;
        
        // Blocked by Wall (1) or Closed Door (2)
        const type = mapData[gz * MAP_WIDTH + gx];
        if (type === 1 || (type === 2 && !doors.find(d => d.x === gx && d.z === gz && d.isOpen))) {
            return false; 
        }
    }
    return true; 
}

// --- GLOBAL MATERIALS ---
const mats = {
    wall0: new THREE.MeshStandardMaterial({ map: createTexture('wall_storage'), roughness: 0.8 }),
    wall1: new THREE.MeshStandardMaterial({ map: createTexture('wall_factory'), roughness: 0.8 }),
    wall2: new THREE.MeshStandardMaterial({ map: createTexture('wall_control'), roughness: 0.8 }),
    floor0: new THREE.MeshStandardMaterial({ map: createTexture('floor_storage'), roughness: 0.8 }),
    floor1: new THREE.MeshStandardMaterial({ map: createTexture('floor_factory'), roughness: 0.8 }),
    floor2: new THREE.MeshStandardMaterial({ map: createTexture('floor_control'), roughness: 0.8 }),
    ceil: new THREE.MeshStandardMaterial({ color: 0x333333 }),
    vent: new THREE.MeshStandardMaterial({ map: createTexture('vent') }),
    door: new THREE.MeshStandardMaterial({ map: createTexture('door') }),
    box: new THREE.MeshStandardMaterial({ map: createTexture('box') }),
    belt: new THREE.MeshStandardMaterial({ color: 0x333333 }),
    machine: new THREE.MeshStandardMaterial({ map: createTexture('machine') }),
    pipe: new THREE.MeshStandardMaterial({ color: 0x555555 }),
    desk: new THREE.MeshStandardMaterial({ color: 0x3d2e1e }),
    tower: new THREE.MeshStandardMaterial({ color: 0x111111 }),
    
    // Screen starts RED (Emergency Power)
    screen: new THREE.MeshStandardMaterial({ map: createTexture('monitor'), emissive: 0xff0000, emissiveIntensity: 0.8 }),
    
    raygun: new THREE.MeshStandardMaterial({ color: 0xff0000 }),
    switch: new THREE.MeshStandardMaterial({ color: 0xdddddd }), // White plate
    lever: new THREE.MeshStandardMaterial({ color: 0xff0000 }),  // Red handle
    
};

init();
animate();