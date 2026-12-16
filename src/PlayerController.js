import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const PLAYER_RADIUS = 0.45;
const GROUND_Y = -0.1;
const DEAD_ZONE = 0.08;
const TURN_SPEED = 3;
const CAMERA_OFFSET = new THREE.Vector3(0, 2, -3);

export default class PlayerController {
    constructor(scene, camera, path, onLoaded, options = {}) {
        this.scene = scene;
        this.camera = camera;
        this.loader = new GLTFLoader();
        this.mixer = null;
        this.model = null;
        this.gltf = null;
        this.walkAction = null;
        this.runAction = null;
        this.idleAction = null;
        this.idleDelay = 2;
        this.idleTimer = 0;

        this.input = options.input;
        this.collision = options.collision;
        this.onBoundary = options.onBoundary || (() => {});
        this.walkSpeed = options.walkSpeed ?? 2.6;
        this.runSpeed = options.runSpeed ?? 6;

        // Games change these and put them back when they end.
        this.controlsEnabled = true;
        this.alwaysRun = false;

        this.speed = 0;
        this.turnSpeed = 0;
        this.look = { yaw: 0, pitch: 0 };
        this.cameraSnap = true;
        this.focus = null;
        this.focusAmount = 0;

        // Audio state
        this.audioHandler = options.audioHandler || null;
        this.walkSound = null;
        this.runSound = null;
        this.currentMovementSound = null;

        this.onLoaded = onLoaded;
        this.initMovementAudio(options);
        this.load(path);
    }

    initMovementAudio(options = {}) {
        if (!this.audioHandler || !this.audioHandler.listener) {
            return;
        }

        const walkPath = options.walkSoundPath || './audio/walk.mp3';
        const runPath = options.runSoundPath || './audio/walk.mp3';
        const walkVolume = options.walkVolume ?? 0.01;
        const runVolume = options.runVolume ?? 0.06;
        const audioLoader = new THREE.AudioLoader();

        audioLoader.load(walkPath, (buffer) => {
            this.walkSound = new THREE.Audio(this.audioHandler.listener);
            this.walkSound.setBuffer(buffer);
            this.walkSound.setLoop(true);
            this.walkSound.setVolume(walkVolume);
        });

        audioLoader.load(runPath, (buffer) => {
            this.runSound = new THREE.Audio(this.audioHandler.listener);
            this.runSound.setBuffer(buffer);
            this.runSound.setLoop(true);
            this.runSound.setVolume(runVolume);
            this.runSound.setPlaybackRate(0.3);
        });
    }

    stopMovementSounds() {
        if (this.walkSound && this.walkSound.isPlaying) {
            this.walkSound.stop();
        }

        if (this.runSound && this.runSound.isPlaying) {
            this.runSound.stop();
        }

        this.currentMovementSound = null;
    }

    updateMovementAudio(isMoving, isRunning) {
        if (!this.audioHandler || !this.audioHandler.listener) {
            return;
        }

        if (this.audioHandler.listener.context.state === 'suspended') {
            return;
        }

        if (!isMoving || this.audioHandler.effectsMuted) {
            this.stopMovementSounds();
            return;
        }

        const target = isRunning ? 'run' : 'walk';
        if (this.currentMovementSound === target) {
            return;
        }

        this.stopMovementSounds();

        if (target === 'run' && this.runSound && !this.runSound.isPlaying) {
            this.runSound.play();
            this.currentMovementSound = 'run';
        }

        if (target === 'walk' && this.walkSound && !this.walkSound.isPlaying) {
            this.walkSound.play();
            this.currentMovementSound = 'walk';
        }
    }

    load(path) {
        this.loader.load(path, (gltf) => {
            this.gltf = gltf;
            this.model = gltf.scene;
            this.model.traverse((child) => {
                child.castShadow = child.isMesh;
            });
            this.scene.add(this.model);
            if (this.onLoaded) {
                this.onLoaded(this.model);
            }

            const [idle, walk, run] = gltf.animations;
            this.mixer = new THREE.AnimationMixer(this.model);
            this.idleAction = this.mixer.clipAction(idle);
            this.walkAction = this.mixer.clipAction(walk);
            this.runAction = this.mixer.clipAction(run);
            [this.idleAction, this.walkAction, this.runAction].forEach((action) => {
                action.setEffectiveWeight(0);
                action.play();
            });
            this.idleAction.setEffectiveWeight(1);
        });
    }

    get position() {
        return this.model.position;
    }

    teleport(x, z, rotation) {
        this.model.position.set(x, GROUND_Y, z);
        this.model.rotation.y = rotation;
        this.speed = 0;
        this.turnSpeed = 0;
        this.look.yaw = 0;
        this.look.pitch = 0;
        this.focus = null;
        this.cameraSnap = true;
    }

    // Dragging looks around the player; moving swings the camera back behind it.
    addLook(yaw, pitch) {
        this.look.yaw += yaw;
        this.look.pitch = THREE.MathUtils.clamp(this.look.pitch + pitch, -0.5, 0.7);
    }

    // Frames something other than the player until it moves. isActive() ends it from outside.
    focusOn({ position, target, isActive }) {
        this.focus = { position, target, isActive };
    }

    update(deltaTime) {
        if (!this.model) return;

        const damp = THREE.MathUtils.damp;
        let forwardInput = this.controlsEnabled ? this.input.forward : 0;
        let turnInput = this.controlsEnabled ? this.input.turn : 0;
        if (Math.abs(forwardInput) <= DEAD_ZONE) forwardInput = 0;
        if (Math.abs(turnInput) <= DEAD_ZONE) turnInput = 0;

        // 1. Movement & rotation
        const isRunRequested = this.alwaysRun || this.input.isHeld('run');
        const maxSpeed = isRunRequested ? this.runSpeed : this.walkSpeed;
        const targetSpeed = forwardInput * maxSpeed * (forwardInput < 0 ? 0.5 : 1);
        this.speed = damp(this.speed, targetSpeed, 10, deltaTime);
        this.turnSpeed = damp(this.turnSpeed, turnInput * TURN_SPEED, 14, deltaTime);

        this.model.rotation.y += this.turnSpeed * deltaTime;
        this.model.translateZ(this.speed * deltaTime);
        const hitBoundary = this.collision.resolve(this.model.position, PLAYER_RADIUS);
        if (hitBoundary && forwardInput !== 0) {
            this.onBoundary();
        }

        const isMoving = forwardInput !== 0 || turnInput !== 0;
        this.updateAnimation(deltaTime, isMoving);
        this.updateMovementAudio(isMoving, isMoving && isRunRequested);
        this.updateCamera(deltaTime, isMoving);
    }

    updateAnimation(deltaTime, isMoving) {
        if (!this.mixer) return;

        const damp = THREE.MathUtils.damp;
        const pace = Math.max(Math.abs(this.speed), Math.abs(this.turnSpeed) * 0.5);
        const runWeight = THREE.MathUtils.smoothstep(pace, this.walkSpeed, this.walkSpeed + 1.5);
        const moveWeight = THREE.MathUtils.smoothstep(pace, 0.05, 0.6);

        this.idleTimer = isMoving ? 0 : this.idleTimer + deltaTime;
        this.idleAction.timeScale = this.idleTimer > this.idleDelay ? 1 : 0.15;

        const blend = (action, weight) => {
            action.setEffectiveWeight(damp(action.getEffectiveWeight(), weight, 12, deltaTime));
        };
        blend(this.idleAction, 1 - moveWeight);
        blend(this.walkAction, moveWeight * (1 - runWeight));
        blend(this.runAction, moveWeight * runWeight);

        const direction = this.speed < -0.05 ? -1 : 1;
        this.walkAction.timeScale = direction * Math.max(0.5, pace / 2);
        this.runAction.timeScale = direction * Math.pow(Math.max(1, pace / 4), 0.7);
        this.mixer.update(deltaTime);
    }

    updateCamera(deltaTime, isMoving) {
        if (isMoving) {
            this.look.yaw = THREE.MathUtils.damp(this.look.yaw, 0, 3, deltaTime);
            this.look.pitch = THREE.MathUtils.damp(this.look.pitch, 0, 3, deltaTime);
        }

        const { x, y, z } = this.model.position;
        const offset = CAMERA_OFFSET.clone()
            .applyAxisAngle(new THREE.Vector3(1, 0, 0), this.look.pitch)
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.model.rotation.y + this.look.yaw);

        if (this.focus && (isMoving || !this.focus.isActive())) {
            this.focus.isEnding = true;
        }
        const focusGoal = this.focus && !this.focus.isEnding ? 1 : 0;
        this.focusAmount = this.cameraSnap ? 0 : THREE.MathUtils.damp(this.focusAmount, focusGoal, 5, deltaTime);
        if (this.focusAmount < 0.01 && !focusGoal) {
            this.focus = null;
        }

        // Pull the camera in front of houses and trunks instead of letting it clip through them.
        const clear = Math.max(0.15, this.collision.clearFraction(x, z, x + offset.x, z + offset.z));
        const target = new THREE.Vector3(x + offset.x * clear, Math.max(0.3, y + offset.y), z + offset.z * clear);

        const lookTarget = new THREE.Vector3(x, y + 1.5, z);
        if (this.focus) {
            target.lerp(this.focus.position, this.focusAmount);
            lookTarget.lerp(this.focus.target, this.focusAmount);
        }

        const follow = this.cameraSnap ? 1 : 1 - Math.exp(-6 * deltaTime);
        this.cameraSnap = false;
        this.camera.position.lerp(target, follow);
        this.camera.lookAt(lookTarget);
    }

    dispose() {
        this.stopMovementSounds();
    }
}
