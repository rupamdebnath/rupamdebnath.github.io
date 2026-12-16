/*
Copyright [2026] [Rupam Debnath]
Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
*/

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';
import PlayerController from './PlayerController.js';
import House from './House.js';
import ThreeMeshUI from 'three-mesh-ui';
import AudioHandler from './AudioHandler.js';
import ButtonHandler from './ButtonHandler.js';
import VideoHandler from './VideoHandler.js';
import PropsPlacement from './PropsPlacement.js';
import Input from './Input.js';
import Interface from './ui/Interface.js';
import CollisionWorld from './world/CollisionWorld.js';
import ForestEdge from './world/ForestEdge.js';
import Interactions from './world/Interactions.js';
import Arcade, { GAMES } from './games/Arcade.js';
import Portals from './games/Portals.js';
import Terrain from './world/Terrain.js';
import Pond from './world/Pond.js';
import Birds from './world/Birds.js';
import PawPrints from './world/PawPrints.js';
import Mushrooms from './world/Mushrooms.js';
import Playground from './world/Playground.js';

// How far from the centre the player can walk. The fence and the thick forest start right behind it.
const FOREST_RADIUS = 35;

THREE.Cache.enabled = true; // the same prop files are used by the forest and the games

const scene = new THREE.Scene();

//Sky
const sky = new Sky();
sky.material.uniforms['turbidity'].value = 4;
sky.material.uniforms['rayleigh'].value = 3;
sky.material.uniforms['mieCoefficient'].value = 0.002;
sky.material.uniforms['mieDirectionalG'].value = 0.99;
sky.material.uniforms['sunPosition'].value.set(-110, 10, 0);
sky.scale.setScalar(1000);
scene.add(sky);

//Canvas
const canvas = document.querySelector('canvas.webgl');

const input = new Input(canvas);
const collision = new CollisionWorld(FOREST_RADIUS);

//Texture Loader
const textureLoader = new THREE.TextureLoader();
const floorAlphaTexture = textureLoader.load('./textures/floor/alpha.jpg');
const floorColorTexture = textureLoader.load('./textures/ground/Grass_Patchy/Grass_Patchy_color.jpg');
const floorAOTexture = textureLoader.load('./textures/ground/Grass_Patchy/Grass_Patchy_AO.jpg');
const floorRoughnessTexture = textureLoader.load('./textures/ground/Grass_Patchy/Grass_Patchy_Roughness.jpg');
const floorMetalnessTexture = textureLoader.load('./textures/ground/Grass_Patchy/Grass_Patchy_Metallic.jpg');
const floorNormalTexture = textureLoader.load('./textures/ground/Grass_Patchy/Grass_Patchy_Normal.png');
const floorDisplacementTexture = textureLoader.load('./textures/ground/Grass_Patchy/Grass_Patchy_Displacement.jpg');

floorColorTexture.colorSpace = THREE.SRGBColorSpace;

floorColorTexture.repeat.set(8, 8);
floorAOTexture.repeat.set(8, 8);
floorRoughnessTexture.repeat.set(8, 8);
floorMetalnessTexture.repeat.set(8, 8);
floorNormalTexture.repeat.set(8, 8);
floorDisplacementTexture.repeat.set(8, 8);

floorColorTexture.wrapS = THREE.RepeatWrapping;
floorAOTexture.wrapS = THREE.RepeatWrapping;
floorRoughnessTexture.wrapS = THREE.RepeatWrapping;
floorMetalnessTexture.wrapS = THREE.RepeatWrapping;
floorNormalTexture.wrapS = THREE.RepeatWrapping;
floorDisplacementTexture.wrapS = THREE.RepeatWrapping;

floorColorTexture.wrapT = THREE.RepeatWrapping;
floorAOTexture.wrapT = THREE.RepeatWrapping;
floorRoughnessTexture.wrapT = THREE.RepeatWrapping;
floorMetalnessTexture.wrapT = THREE.RepeatWrapping;
floorNormalTexture.wrapT = THREE.RepeatWrapping;
floorDisplacementTexture.wrapT = THREE.RepeatWrapping;

//Floor
const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100, 160, 160),
    new THREE.MeshStandardMaterial({ 
        alphaMap: floorAlphaTexture,
        transparent: true,
        map: floorColorTexture,
        aoMap: floorAOTexture,
        roughnessMap: floorRoughnessTexture,
        metalnessMap: floorMetalnessTexture,
        normalMap: floorNormalTexture,
        displacementMap: floorDisplacementTexture,
        displacementScale: 0.3,
        displacementBias: -0.2
    })
);

scene.add(floor);
floor.rotation.x = - Math.PI * 0.5; 

floor.renderOrder = -1; // see-through at its rim, so it has to be drawn before the pond's water

const terrain = new Terrain(floor);
const forestEdge = new ForestEdge(scene, FOREST_RADIUS, floor, terrain.pond);
const pond = new Pond(scene, terrain, collision);
collision.addZone(terrain.pond);

//PropsPlacement
const propsPlacement = new PropsPlacement(scene, collision);

//Light
const ambientLight = new THREE.AmbientLight('#86cdff', 0.275); // White light, full intensity
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight('white', 2); // White light, full intensity
directionalLight.position.set(-50, 50, 20);
directionalLight.target.position.set(100, 0, 0);
scene.add(directionalLight.target);
scene.add(directionalLight);

//Circling light
const clight1 = new THREE.PointLight('#8800ff', 6);
scene.add(clight1);

// Sizes
const sizes = {
    width: window.innerWidth,
    height: window.innerHeight
}

//Camera
const camera = new THREE.PerspectiveCamera( 75, sizes.width / sizes.height, 0.1, 1000 );
scene.add( camera );

//ShadowMapping
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;
directionalLight.shadow.camera.top = 35;
directionalLight.shadow.camera.right = 35;
directionalLight.shadow.camera.bottom = -35;
directionalLight.shadow.camera.left = -35;
directionalLight.shadow.camera.near = 1;
directionalLight.shadow.camera.far = 130;

//Fog
scene.fog = new THREE.FogExp2('#02343f', 0.01);

clight1.shadow.mapSize.width = 256;
clight1.shadow.mapSize.height = 256;
clight1.shadow.camera.far = 10;

//Renderer
// alpha: a playing video sits behind the canvas and shows through a hole in it
const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
const MAX_PIXEL_RATIO = Math.min(window.devicePixelRatio, 1.75);
let pixelRatio = MAX_PIXEL_RATIO;
renderer.setPixelRatio(pixelRatio);
renderer.setSize( sizes.width, sizes.height );
renderer.outputColorSpace = THREE.SRGBColorSpace;

//CSS3D Renderer for videos
const css3dRenderer = new CSS3DRenderer();
css3dRenderer.setSize(window.innerWidth, window.innerHeight);
css3dRenderer.domElement.className = 'css3d-layer';
document.body.appendChild(css3dRenderer.domElement);

//Audio Handler
const audioHandler = new AudioHandler(scene, camera, './audio/nightsound');
audioHandler.loadBackgroundMusic('./audio/nightsound');
audioHandler.loadDoorSound('./audio/door');

const ui = new Interface({ input, audioHandler });

//*
//Videos
//
const videoOptions = { canvas, textureLoader, collision };
const videoHandler1 = new VideoHandler(scene, camera, videoOptions);
videoHandler1.addYouTubeScreen({
    videoId: 'OkSgA-h6T_g',
    position: new THREE.Vector3(-5, 1, 0),
    rotation: { x: 0, y: 0, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler1.addText(renderer, `- This is a VR experience simulating Excavator
    - Custom hardware using Arduino Inputs
    - Data Analytics using JSON files and python scripts
    - NWH Vehicle Physics plugin for Unity
    - Meta Quest 2 integration`);

const videoHandler2 = new VideoHandler(scene, camera, videoOptions);
videoHandler2.addYouTubeScreen({
    videoId: 'z5sBe9x4MQ4',
    position: new THREE.Vector3(5, 1, 0),
    rotation: { x: 0, y: 0, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler2.addText(renderer, `- A VR experience on Meta Quest 2
    - APK build as required by Quest Store submission
    - World Canvas UI for VR interactions
    - Firebase backend for user analytics`);

const videoHandler3 = new VideoHandler(scene, camera, videoOptions);
videoHandler3.addYouTubeScreen({
    videoId: 'kt3lBWyDWr4',
    position: new THREE.Vector3(-20, 1, 0),
    rotation: { x: 0, y: 60, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler3.addText(renderer, `- A VR experience on Meta Quest 2
    - Windows build with wired Quest Link and Air Link support
    - Thrustmaster hardware for gears, steering wheel and pedals
    - Vehicle Navigation system using waypoints and minimap RenderTexture
    - State system for instructions in order and triggering events`);

const videoHandler4 = new VideoHandler(scene, camera, videoOptions);
videoHandler4.addYouTubeScreen({
    videoId: 'XO_xTD_JfwI',
    position: new THREE.Vector3(20, 1, 0),
    rotation: { x: 0, y: -60, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler4.addText(renderer, `- Physics simulation of a Crane System in Unity and VR
    - Rigidbodies and Joints Used for realistic movement
    - An example of a system I love to build, where precise calculations matter
    - Accuracy to real world physics was a key requirement`);

const videoHandler5 = new VideoHandler(scene, camera, videoOptions);
videoHandler5.addYouTubeScreen({
    videoId: 'lzS9ngEzByA',
    position: new THREE.Vector3(10, 1, -4),
    rotation: { x: 0, y: -30, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler5.addText(renderer, `- Realistic liquid simulation
    - Zebra Liquid plugin for Unity used for accurate fluid dynamics
    - Liquid should simulate read world molten metal pouring and filling of containers`);

const videoHandler6 = new VideoHandler(scene, camera, videoOptions);
videoHandler6.addYouTubeScreen({
    videoId: 'CxssugdHCzc',
    position: new THREE.Vector3(-10, 1, -4),
    rotation: { x: 0, y: 30, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler6.addText(renderer, `- A VR experience on Meta Quest 2
    - Realistic Screwdriver mechanics
    - Oculus SDK for hand tracking, grabbing and interactions
    - Object Snap mechanics`);

const videoHandler7 = new VideoHandler(scene, camera, videoOptions);
videoHandler7.addYouTubeScreen({
    videoId: 'SNjSbJAKCgk',
    position: new THREE.Vector3(-15, 1, 5),
    rotation: { x: 0, y: 60, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler7.addText(renderer, `- Wire Rope mechanics in VR
    - Obi Rope plugin for Unity used for realistic rope physics
    - Joints and Colliders for interactions with the rope
    - Real World Crane system simulation with accurate physics`);

const videoHandler8 = new VideoHandler(scene, camera, videoOptions);
videoHandler8.addYouTubeScreen({
    videoId: 'RFiL0bO9kkg',
    position: new THREE.Vector3(15, 1, 5),
    rotation: { x: 0, y: -60, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler8.addText(renderer, `- Perfect example of different joints in Unity
    - Realistic Crane Grabber mechanics
    - Similar to how a claw machine works in real life to grab toys
    - It was quite a challenging project to get the physics and interactions right`);

const videoHandler9 = new VideoHandler(scene, camera, videoOptions);
videoHandler9.addYouTubeScreen({
    videoId: 'hL3WFsaw8Hg',
    position: new THREE.Vector3(10, 1, 15),
    rotation: { x: 0, y: -70, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler9.addText(renderer, `- PC simulation of Dynapac Roller
    - A lot of custom Hardware was used
    - One Input changes multiple parameters of the machine
    - Hence, an Observer Architectural Pattern was used`);

const videoHandler10 = new VideoHandler(scene, camera, videoOptions);
videoHandler10.addYouTubeScreen({
    videoId: 'Hg_oFt0ftmE',
    position: new THREE.Vector3(-10, 1, 15),
    rotation: { x: 0, y: 70, z: 0 },
    width: 1280,
    height: 720,
    worldScale: 0.0025,
    mute: 1
});
videoHandler10.addText(renderer, `- A multiplayer game using Unity NetCode for GameObjects (PurrNet)
    - Client-server architecture with server being the Instructor/Evaluator and client being the trainee
    - Real-time synchronization of player actions and game state across the network
    - Weather and day/night systems with dynamic changes in scene, particle systems used for rain and snow effects`);

const videoHandlers = [
    videoHandler1, videoHandler2, videoHandler3, videoHandler4, videoHandler5,
    videoHandler6, videoHandler7, videoHandler8, videoHandler9, videoHandler10
];

//Resizing
window.addEventListener('resize', () => {
    sizes.width = window.innerWidth;
    sizes.height = window.innerHeight;
    camera.aspect = sizes.width / sizes.height;
    camera.updateProjectionMatrix();
    renderer.setSize(sizes.width, sizes.height);
    css3dRenderer.setSize(sizes.width, sizes.height);
});
//shadows
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
directionalLight.castShadow = true;
floor.receiveShadow = true;

const rotDeg = (x = 0, y = 0, z = 0) => ({ x, y, z });

//Houses
const houses = [
    new House(scene, {
        textureLoader,
        position: new THREE.Vector3(0, 0, 0),
        rotation: rotDeg(0, 0, 0),
        audioHandler,
        collision
    }),
    new House(scene, {
        textureLoader,
        position: new THREE.Vector3(20, 0, 10),
        rotation: rotDeg(0, -60, 0),
        audioHandler,
        collision
    }),
    new House(scene, {
        textureLoader,
        position: new THREE.Vector3(-20, 0, 10),
        rotation: rotDeg(0, 60, 0),
        audioHandler,
        collision
    }),
        new House(scene, {
        textureLoader,
        position: new THREE.Vector3(20, 0, -10),
        rotation: rotDeg(0, -45, 0),
        audioHandler,
        collision
    }),
    new House(scene, {
        textureLoader,
        position: new THREE.Vector3(-20, 0, -10),
        rotation: rotDeg(0, 45, 0),
        audioHandler,
        collision
    })
];

houses.forEach((houseInstance) => {
    houseInstance.setShadows(true);
});

houses[0].setButtonText("About Me");
houses[0].setTextContent(`Hello! My name is Rupam Debnath. 
    Welcome to my World!
    

    I'm a gamer with experience in Game Programming using Unity Engine and C#. 
    Born in India, I currently live in Essen, Germany.
    I have been playing games since I found Super Mario on the NES in the 90s.
    Currently I play on the PC and Meta Quest VR. My favourite genres are open world, multiplayer and VR games.
    I have a strong passion for creating immersive 3D experiences and games.
    Check out the other houses for more details and background about me.`);

houses[1].setButtonText("Work Experience");
houses[1].setTextContent(`- Lead Unity Developer at RealityArc Systems, Bangalore, India (Aug 2025 - Feb 2026)
    - Unity XR Developer at CUSMAT Technologies, Bangalore, India (Dec 2022 - Jun 2024)
    - IT Support Engineer at Xtreme Productivity, Melbourne, Australia (Mar 2019 - Aug 2021)
    - Software Test Engineer at Infosys, Bangalore, India (Feb 2015 - Dec 2016)
    - Software Test Engineer at Larsen and Toubro Infotech, Pune, India (Jul 2012 - Dec 2014)`);

houses[2].setButtonText("Education");
houses[2].setTextContent(`- Bachelor's degree in Mechanical Engineering from Anna University, India
    - Master's degree in IT (Virtual and Augmented Reality specialization) from Deakin University, Melbourne, Australia
    - Currently pursuing the core curriculum of Computer Science at 42Berlin, Berlin, Germany`);

houses[3].setButtonText("Skills");
houses[3].setTextContent(`- Proficient in C, C#
- Intermediate knowledge of C++, JavaScript, Python
- Strong with Unity Engine URP and VR/AR development
- Unity Multiplayer development (Netcode, Mirror)
- Three.js for creating web-based 3D experiences
- SQL database management and queries
- Familiar with Unreal Engine and Godot Engine
- Quick learner of new technologies and tools
- Worked with Microsoft Cloud apps
- Familiarity with 3D modeling and animation
- Check out my work at 
https://artstation.com/rdebnath
- Git version control, including PlasticSCM
- Software Product Development 
- Test automation with Selenium`);

houses[4].setButtonText("Contact");
houses[4].setTextContent(`I would love to connect with you and share ideas! Feel free to reach out to me through any of the following channels:
    
    Email - rdebmail@gmail.com


    LinkedIn - https://www.linkedin.com/in/devrupam


    github - https://github.com/rupamdebnath`);

houses[4].infoButton.clickCallback = () => {
    houses[4].infoText.open();
    ui.openContact();
};

let hasDisposedScene = false;

function disposeScene() {
    if (hasDisposedScene) {
        return;
    }
    hasDisposedScene = true;

    renderer.setAnimationLoop(null);

    houses.forEach((houseInstance) => {
        houseInstance.dispose();
    });
    House.releaseSharedResources();

    arcade.dispose();
    player.dispose();
    forestEdge.dispose();
    [playground, pond, birds, pawPrints, mushrooms].forEach((part) => part?.dispose());
    propsPlacement.dispose();
    audioHandler.dispose();
    videoHandlers.forEach((videoHandler) => videoHandler.dispose());
    renderer.dispose();
}

// pagehide and not beforeunload, which also fires for mailto links while the page stays open
window.addEventListener('pagehide', (event) => {
    if (!event.persisted) {
        disposeScene();
    }
});

//light rotation
const radius = 5; 
const speed = 0.001; 

//Fox Model
const player = new PlayerController(scene, camera, './models/Fox.glb', (model) => {
    model.scale.setScalar(0.01);
    model.position.set(0, -0.1, 15);
    model.rotation.y = Math.PI; 
}, {
    input,
    collision,
    terrain,
    onBoundary: () => ui.showNotice('The forest is too thick to go any further.'),
    audioHandler,
    walkSoundPath: './audio/walk.mp3',
    runSoundPath: './audio/walk.mp3'
});

//Games
const portals = new Portals(scene, GAMES);
const interactions = new Interactions(input, player);

const onArcadeStateChange = (state, info) => {
    const isExploring = state === 'closed';
    interactions.enabled = isExploring;
    ButtonHandler.enabled = isExploring;
    portals.visible = state === 'closed' || state === 'menu';
    if (!isExploring) {
        VideoHandler.active?.stop();
    }
    ui.setArcadeState(state, info);
};

const arcade = new Arcade({
    renderer, scene, camera, player, collision, input, audioHandler,
    onStateChange: onArcadeStateChange
});
ui.gamesButton.addEventListener('click', () => arcade.openMenu());

//Things that react to the player
const pawPrints = new PawPrints(scene, terrain);
const birds = new Birds(scene, terrain, { onTakeOff: () => arcade.sfx.flutter() });
const mushrooms = new Mushrooms(scene, terrain, { onBounce: () => arcade.sfx.boing() });
let playground = null; // arrives a moment after the forest, see startPlayground

player.onStep = (x, z, heading) => pawPrints.step(x, z, heading);
player.onSplash = (impact) => {
    const strength = Math.min(1, impact / 7);
    pond.splash(player.position.x, player.position.z, strength);
    arcade.sfx.splash(strength);
};
input.onAction((action) => {
    if (action === 'action' && arcade.state === 'closed' && player.model && player.jump()) {
        arcade.sfx.jump();
    }
});

async function startPlayground() {
    try {
        playground = await Playground.create({
            scene, terrain, collision, pond, player,
            sfx: arcade.sfx,
            notify: (text) => ui.showNotice(text, 2)
        });
    } catch (error) {
        console.warn('The physics toys could not be loaded:', error); // the rest of the forest works without them
    }
}

// Rings on the water while swimming
let paddleTimer = 0;
function updateSwimming(deltaTime) {
    if (!player.isSwimming) {
        return;
    }
    pawPrints.getWet();
    paddleTimer -= deltaTime;
    if (paddleTimer <= 0) {
        const pace = Math.abs(player.speed) + Math.abs(player.turnSpeed) * 0.3;
        paddleTimer = pace > 0.3 ? 0.32 : 0.9;
        pond.ripple(player.position.x, player.position.z, Math.min(0.75, 0.25 + pace * 0.2));
        if (pace > 0.3) {
            arcade.sfx.paddle();
        }
    }
}

//Things the player can use with E
portals.portals.forEach(({ info, x, z }) => {
    interactions.add({ x, z, radius: 2.2, label: () => `Play ${info.title}`, action: () => arcade.prepare(info.id) });
});

houses.forEach((house) => {
    const open = house.infoButton.clickCallback;
    house.infoButton.clickCallback = () => {
        open();
        player.focusOn(house.getReadingView(camera));
    };

    const { x, z } = house.getEntrance();
    interactions.add({
        x, z, radius: 2.4,
        label: () => (house.infoText.isOpen() ? 'Close' : `Read ${house.buttonText}`),
        action: () => house.toggleInfo()
    });
});

videoHandlers.forEach((videoHandler) => {
    const front = new THREE.Vector3(0, 0, 1.6).applyEuler(videoHandler.screen.rotation).add(videoHandler.position);
    interactions.add({
        x: front.x, z: front.z, radius: 2,
        label: () => (VideoHandler.active === videoHandler ? 'Stop video' : 'Play video'),
        action: () => (VideoHandler.active === videoHandler ? videoHandler.stop() : videoHandler.play())
    });
});

//Looking around and clicking screens
const DRAG_THRESHOLD = 6;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let drag = null;

const findVideoAt = (event) => {
    pointer.set((event.clientX / sizes.width) * 2 - 1, -(event.clientY / sizes.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const targets = [...videoHandlers.map(({ surface }) => surface), ...houses.map(({ walls }) => walls)];
    const hit = raycaster.intersectObjects(targets, false)[0];
    return hit && videoHandlers.find(({ surface }) => surface === hit.object);
};

canvas.addEventListener('pointerdown', (event) => {
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
});

canvas.addEventListener('pointermove', (event) => {
    if (drag && drag.id === event.pointerId && (event.buttons || event.pointerType === 'touch')) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        drag.x = event.clientX;
        drag.y = event.clientY;
        drag.distance += Math.hypot(dx, dy);
        if (drag.distance > DRAG_THRESHOLD && arcade.state === 'closed') {
            player.addLook(-dx * 0.006, dy * 0.004);
        }
    } else if (event.pointerType === 'mouse' && VideoHandler.active && findVideoAt(event) === VideoHandler.active) {
        VideoHandler.active.capturePointer();
    }
});

canvas.addEventListener('click', (event) => {
    if (arcade.state !== 'closed' || (drag && drag.distance > DRAG_THRESHOLD)) {
        return;
    }
    const videoHandler = findVideoAt(event);
    if (!videoHandler) {
        return;
    }
    if (videoHandler === VideoHandler.active) {
        videoHandler.capturePointer();
    } else {
        videoHandler.play();
    }
});

// A touch outside the playing video hands control back to the game
document.addEventListener('pointerdown', (event) => {
    if (VideoHandler.active && !event.target.closest?.('.video-screen')) {
        VideoHandler.active.releasePointer();
    }
});

//Loading screen, then explore or play. A link ending in #play=<game> goes straight to that game.
let hasEntered = false;
let isLoaded = false;
const getLinkedGame = () => new URLSearchParams(location.hash.slice(1)).get('play');

const enter = (choice) => {
    hasEntered = true;
    ui.hideIntro();
    const linkedGame = getLinkedGame();
    if (linkedGame) {
        arcade.prepare(linkedGame);
    } else if (choice === 'play') {
        arcade.openMenu();
    } else {
        arcade.close();
        ui.toggleHelp(true);
        setTimeout(() => ui.toggleHelp(false), 9000);
    }
    setTimeout(() => ui.updateSoundLabels(), 300);
};

const finishLoading = () => {
    if (isLoaded || !player.model) {
        return;
    }
    isLoaded = true;
    startPlayground();
    if (getLinkedGame()) {
        enter('play');
    } else {
        ui.showChoices(enter);
    }
};

THREE.DefaultLoadingManager.onProgress = (url, loaded, total) => ui.setProgress(loaded / total);
THREE.DefaultLoadingManager.onLoad = finishLoading;
// A single slow or failed file should not keep visitors out.
const loadingFallback = setInterval(() => {
    if (performance.now() > 15000) {
        finishLoading();
    }
    if (isLoaded) {
        clearInterval(loadingFallback);
    }
}, 1000);

window.addEventListener('hashchange', () => {
    if (hasEntered && getLinkedGame()) {
        arcade.prepare(getLinkedGame());
    }
});

onArcadeStateChange('loading');
player.controlsEnabled = false;

//Timer
const timer = new THREE.Timer();
timer.connect(document);

// Lowers the resolution on slow devices until the frame rate is comfortable.
const frameStats = { frames: 0, seconds: 0, slowPeriods: 0 };
function adaptResolution(frameTime) {
    // Such a long frame means a throttled background tab or a loading hitch, not a slow device.
    if (!hasEntered || frameTime > 0.2) {
        Object.assign(frameStats, { frames: 0, seconds: 0, slowPeriods: 0 });
        return;
    }
    frameStats.frames++;
    frameStats.seconds += frameTime;
    if (frameStats.seconds < 2) {
        return;
    }
    const isSlow = frameStats.frames / frameStats.seconds < 40;
    const slowPeriods = isSlow ? frameStats.slowPeriods + 1 : 0;
    Object.assign(frameStats, { frames: 0, seconds: 0, slowPeriods });
    if (slowPeriods >= 2 && pixelRatio > 0.75) {
        frameStats.slowPeriods = 0;
        pixelRatio = Math.max(0.75, pixelRatio - 0.25);
        renderer.setPixelRatio(pixelRatio);
    }
}

function updateForest(deltaTime) {
    player.update(deltaTime);
    mushrooms.update(deltaTime, player);
    updateSwimming(deltaTime);
    playground?.update(deltaTime);
    pond.update(deltaTime, player.position);
    birds.update(deltaTime, player.position);
    pawPrints.update(deltaTime);
}

function animate( time )
{
    timer.update(time);
    const frameTime = timer.getDelta();
    const deltaTime = Math.min(frameTime, 0.05);
    adaptResolution(frameTime);

    arcade.update(deltaTime);
    if (arcade.render()) {
        return;
    }

    if (player.model && arcade.state !== 'paused') {
        updateForest(deltaTime);
    }
    interactions.update();
    portals.update(time * 0.001);
    propsPlacement.update(time * 0.001);
    const angle = time * speed;
    clight1.position.x = Math.cos(angle) * radius;
    clight1.position.z = Math.sin(angle) * radius;
    clight1.position.y = 1 + Math.sin(angle * 2) * 0.5; // Vertical oscillation
    ThreeMeshUI.update();
    renderer.render( scene, camera );
    if (VideoHandler.active) {
        css3dRenderer.render( scene, camera );
    }
}
renderer.setAnimationLoop( animate );

if (import.meta.env.DEV) {
    window.game = { THREE, scene, camera, renderer, player, collision, arcade, houses, videoHandlers, input, pond, birds, mushrooms, pawPrints, terrain, updateForest, get playground() { return playground; } };
}
