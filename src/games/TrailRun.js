import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadProps, createInstances, disposeInstances } from '../world/props.js';
import { createGlow, Sparks } from './effects.js';

const LANE_WIDTH = 2.1;
const START_SPEED = 11;
const MAX_SPEED = 27;
const ACCELERATION = 0.28;
const JUMP_SPEED = 8.4;
const GRAVITY = 23;
const FAST_FALL = 2.2;
const CHUNK_LENGTH = 30;
const CHUNK_COUNT = 6;
const VIEW_DISTANCE = 130;
const ORB_POINTS = 10;
const ORB = '#66e0ff';
const SHIELD = '#9dffb0';
const SKY = '#0d2232';

// height: how high the player has to be to clear it. Infinity means it can only be dodged.
const OBSTACLES = {
    tree: { prop: 'Thintree1', height: Infinity, depth: 0.45, halfWidth: 0.6, scale: 0.9 },
    stump: { prop: 'TreeStump1', height: 0.5, depth: 0.6, halfWidth: 0.75, scale: 1.15 },
    roots: { prop: 'TreeStump2', height: 0.55, depth: 0.7, halfWidth: 0.8, scale: 1.1 },
    fence: { prop: 'Fence1', height: 0.85, depth: 0.3, halfWidth: 0.95, scale: 1 },
    log: { prop: 'Log1', height: 0.6, depth: 0.6, halfWidth: 3.4, scale: 1, stretch: 1.85 }
};
const JUMPABLE = ['stump', 'roots', 'fence'];
const SCENERY = ['Pinetree1', 'Pinetree2', 'Pinetree4', 'Thintree2'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const laneX = (lane) => -lane * LANE_WIDTH; // the camera looks along +z, so right on screen is -x

export default class TrailRun {
    static info = {
        id: 'trail',
        title: 'Trail Run',
        tagline: 'An endless night run. Dodge trees, jump logs, and see how far you get.',
        goal: 'Run as far as you can. Trees have to be dodged; logs, stumps and fences can be jumped. Blue orbs are worth 10 points, and a green shield saves you from one crash.',
        controls: [
            ['A D or arrows', 'Swipe left or right', 'Change lane'],
            ['W, Up or Space', 'Swipe up', 'Jump'],
            ['S or Down', 'Swipe down', 'Drop faster']
        ],
        medals: [700, 1600, 3000],
        color: ORB,
        touch: 'gesture'
    };

    constructor({ player, hud, sfx, finish, renderer }) {
        Object.assign(this, { hud, sfx, finish });
        this.maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
        this.isDisposed = false;

        this.speed = START_SPEED;
        this.distance = 0;
        this.orbs = 0;
        this.lane = 0;
        this.height = 0;
        this.verticalSpeed = 0;
        this.hasShield = false;
        this.safeTime = 0;
        this.crashTimer = 0;
        this.hasCrashed = false;
        this.clock = 0;
        this.rowsUntilShield = 12;
        this.nextRow = 42;
        this.items = [];
        this.chunks = [];
        this.pools = {};

        this.createScene();
        this.createRunner(player);
        this.sparks = new Sparks(this.scene);
        this.showStats();

        this.ready = false;
        const names = [...new Set([...Object.values(OBSTACLES).map(({ prop }) => prop), ...SCENERY])];
        loadProps(names).then((models) => {
            if (this.isDisposed) return;
            this.models = models;
            this.createChunks();
            this.ready = true;
            this.spawnRows();
        });
    }

    createScene() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(SKY);
        this.scene.fog = new THREE.Fog(SKY, 35, 115);

        const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);
        camera.position.set(0, 3.5, -5.6);
        camera.lookAt(0, 1, 7);
        this.view = { scene: this.scene, camera, fov: 62 };

        this.scene.add(new THREE.HemisphereLight('#9cc7ff', '#20301c', 1.7));
        const moonlight = new THREE.DirectionalLight('#cfe2ff', 2.4);
        moonlight.position.set(12, 20, -6);
        moonlight.target.position.set(0, 0, 10);
        moonlight.castShadow = true;
        moonlight.shadow.mapSize.set(1024, 1024);
        Object.assign(moonlight.shadow.camera, { left: -14, right: 14, top: 26, bottom: -14, near: 1, far: 60 });
        this.moonlight = moonlight;
        this.scene.add(moonlight, moonlight.target);

        const moon = new THREE.Mesh(
            new THREE.CircleGeometry(9, 40),
            new THREE.MeshBasicMaterial({ color: '#f4f0d8', fog: false })
        );
        moon.position.set(38, 62, 190);
        moon.lookAt(camera.position);
        const halo = createGlow('#b8d4ff', 70);
        halo.position.set(40, 65, 205); // well behind the tilted moon
        halo.material.opacity = 0.5;

        const starPositions = [];
        for (let i = 0; i < 350; i++) {
            const angle = (Math.random() - 0.5) * Math.PI;
            const height = 18 + Math.random() * 150;
            starPositions.push(Math.sin(angle) * 220, height, Math.cos(angle) * 220);
        }
        const stars = new THREE.Points(
            new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3)),
            new THREE.PointsMaterial({ color: '#dfeaff', size: 1.6, sizeAttenuation: false, fog: false })
        );
        this.scene.add(stars, halo, moon);
        this.decor = [stars, halo, moon];
    }

    createRunner(player) {
        this.runner = new THREE.Group();
        const model = cloneSkinned(player.gltf.scene);
        model.position.set(0, 0, 0);
        model.rotation.set(0, 0, 0);
        this.runner.add(model);
        this.scene.add(this.runner);

        this.mixer = new THREE.AnimationMixer(model);
        this.runAction = this.mixer.clipAction(player.gltf.animations[2]);
        this.runAction.play();
        this.mixer.update(0.1);

        this.shieldGlow = createGlow(SHIELD, 3);
        this.shieldGlow.position.set(0, 0.6, 0);
        this.shieldGlow.visible = false;
        this.runner.add(this.shieldGlow);
    }

    // The forest floor and trees come in repeating sections that jump back to the horizon.
    createChunks() {
        const texture = new THREE.TextureLoader().load('./textures/ground/Grass_Patchy/Grass_Patchy_color.jpg');
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(10, 3);
        texture.anisotropy = Math.min(8, this.maxAnisotropy);
        this.grassMaterial = new THREE.MeshStandardMaterial({ map: texture, color: '#9fb59a', roughness: 1 });
        this.grassGeometry = new THREE.PlaneGeometry(100, CHUNK_LENGTH);
        this.pathMaterial = new THREE.MeshStandardMaterial({
            color: '#8a6a48', alphaMap: this.createPathAlpha(), transparent: true, roughness: 1
        });
        this.pathGeometry = new THREE.PlaneGeometry(LANE_WIDTH * 3 + 2.4, CHUNK_LENGTH);

        for (let i = 0; i < CHUNK_COUNT; i++) {
            const chunk = new THREE.Group();
            const grass = new THREE.Mesh(this.grassGeometry, this.grassMaterial);
            grass.rotation.x = -Math.PI / 2;
            grass.receiveShadow = true;
            const path = new THREE.Mesh(this.pathGeometry, this.pathMaterial);
            path.rotation.x = -Math.PI / 2;
            path.position.y = 0.02;
            path.receiveShadow = true;
            chunk.add(grass, path);

            SCENERY.forEach((name) => {
                const placements = Array.from({ length: 8 }, (_, n) => {
                    const side = n % 2 ? 1 : -1;
                    return {
                        x: side * (8.5 + Math.random() * 24),
                        z: (Math.random() - 0.5) * CHUNK_LENGTH,
                        rotation: Math.random() * Math.PI * 2,
                        scale: 0.8 + Math.random() * 0.6
                    };
                });
                chunk.add(createInstances(this.models[name], placements));
            });
            chunk.position.z = (i - 0.5) * CHUNK_LENGTH;
            this.scene.add(chunk);
            this.chunks.push(chunk);
        }
    }

    createPathAlpha() {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 4;
        const context = canvas.getContext('2d');
        const gradient = context.createLinearGradient(0, 0, 128, 0);
        [[0, '#000'], [0.14, '#bbb'], [0.5, '#ddd'], [0.86, '#bbb'], [1, '#000']]
            .forEach(([at, color]) => gradient.addColorStop(at, color));
        context.fillStyle = gradient;
        context.fillRect(0, 0, 128, 4);
        return new THREE.CanvasTexture(canvas);
    }

    // Objects are reused instead of created while running.
    take(type) {
        const pool = (this.pools[type] ??= []);
        const object = pool.pop() || this.createObject(type);
        this.scene.add(object);
        return object;
    }

    createObject(type) {
        if (type === 'orb') return createGlow(ORB, 0.95);
        if (type === 'shield') return createGlow(SHIELD, 1.7);
        const { prop, scale, stretch = 1 } = OBSTACLES[type];
        const object = this.models[prop].clone();
        object.scale.set(scale * stretch, scale, scale);
        return object;
    }

    spawn(type, lane, z, y = 0) {
        const object = this.take(type);
        object.position.set(laneX(lane), y, z);
        this.items.push({ type, object });
    }

    release(item) {
        this.scene.remove(item.object);
        this.pools[item.type].push(item.object);
    }

    spawnRows() {
        while (this.nextRow < VIEW_DISTANCE) {
            this.spawnRow(this.nextRow);
            const ahead = Math.min(MAX_SPEED, this.speed + 2);
            this.nextRow += Math.max(13, ahead * 1.02) + Math.random() * 6;
        }
    }

    // Every row leaves at least one way through: a free lane or something to jump.
    spawnRow(z) {
        const lanes = [-1, 0, 1].sort(() => Math.random() - 0.5);
        const difficulty = Math.min(1, this.distance / 1200);
        const roll = Math.random();

        if (--this.rowsUntilShield <= 0 && !this.hasShield) {
            this.rowsUntilShield = 26;
            this.spawn('tree', lanes[0], z);
            this.spawn('shield', lanes[1], z, 0.8);
            return;
        }

        if (roll < 0.22) {
            this.spawn('log', 0, z);
            this.spawnOrbArc(lanes[0], z);
        } else if (roll < 0.5 - difficulty * 0.2) {
            this.spawn(Math.random() < 0.5 ? 'tree' : pick(JUMPABLE), lanes[0], z);
            this.spawnOrbLine(lanes[1], z);
        } else if (roll < 0.82) {
            this.spawn('tree', lanes[0], z);
            this.spawn(Math.random() < 0.5 ? 'tree' : pick(JUMPABLE), lanes[1], z);
            this.spawnOrbLine(lanes[2], z);
        } else {
            this.spawn('tree', lanes[0], z);
            this.spawn('tree', lanes[1], z);
            this.spawn(pick(JUMPABLE), lanes[2], z);
            this.spawnOrbArc(lanes[2], z);
        }
    }

    spawnOrbLine(lane, z) {
        for (let i = -2; i <= 2; i++) this.spawn('orb', lane, z + i * 1.7, 0.7);
    }

    // Follows the shape of a jump over the obstacle
    spawnOrbArc(lane, z) {
        const reach = this.speed * 0.28;
        for (let i = -2; i <= 2; i++) {
            const t = i / 2;
            this.spawn('orb', lane, z + t * reach, 1.75 - t * t * 0.8);
        }
    }

    onAction(action) {
        if (this.hasCrashed) return;
        if (action === 'left' || action === 'swipe-left') this.changeLane(-1);
        if (action === 'right' || action === 'swipe-right') this.changeLane(1);
        if (['forward', 'action', 'swipe-up'].includes(action) && this.height < 0.25) {
            this.verticalSpeed = JUMP_SPEED;
            this.sfx.jump();
        }
        if (['back', 'swipe-down'].includes(action) && this.height > 0) {
            this.verticalSpeed = Math.min(this.verticalSpeed, -JUMP_SPEED * FAST_FALL);
        }
    }

    changeLane(direction) {
        const lane = THREE.MathUtils.clamp(this.lane + direction, -1, 1);
        if (lane !== this.lane) {
            this.lane = lane;
            this.sfx.swish();
        }
    }

    update(deltaTime) {
        if (!this.ready) return;
        this.clock += deltaTime;
        this.sparks.update(deltaTime);

        if (this.hasCrashed) {
            this.updateCrash(deltaTime);
            return;
        }

        this.speed = Math.min(MAX_SPEED, this.speed + ACCELERATION * deltaTime);
        this.safeTime -= deltaTime;
        const step = this.speed * deltaTime;
        this.distance += step;
        this.nextRow -= step;

        this.updateRunner(deltaTime);
        this.scrollWorld(step);
        this.spawnRows();
        this.showStats();
    }

    updateRunner(deltaTime) {
        const { position, rotation } = this.runner;
        const targetX = laneX(this.lane);
        const offset = targetX - position.x;
        position.x = THREE.MathUtils.damp(position.x, targetX, 13, deltaTime);
        rotation.y = THREE.MathUtils.clamp(offset * 0.35, -0.5, 0.5);

        if (this.height > 0 || this.verticalSpeed > 0) {
            this.verticalSpeed -= GRAVITY * deltaTime;
            this.height = Math.max(0, this.height + this.verticalSpeed * deltaTime);
            if (this.height === 0) {
                this.verticalSpeed = 0;
            }
        }
        position.y = this.height;
        rotation.x = THREE.MathUtils.clamp(-this.verticalSpeed * 0.035, -0.35, 0.3);

        this.runAction.timeScale = this.height > 0.1 ? 0.35 : this.speed / 10;
        this.mixer.update(deltaTime);
        this.runner.visible = this.safeTime <= 0 || Math.floor(this.clock * 14) % 2 === 0;

        const { camera } = this.view;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, position.x * 0.55, 6, deltaTime);
    }

    scrollWorld(step) {
        this.chunks.forEach((chunk) => {
            chunk.position.z -= step;
            if (chunk.position.z < -CHUNK_LENGTH) {
                chunk.position.z += CHUNK_LENGTH * CHUNK_COUNT;
            }
        });

        this.items = this.items.filter((item) => {
            const { position } = item.object;
            const previousZ = position.z;
            position.z -= step;
            const isUsedUp = this.touches(item, previousZ) && this.handleTouch(item);
            if (isUsedUp || position.z < -8) {
                this.release(item);
                return false;
            }
            return true;
        });
    }

    // Compares the whole distance covered this frame, so nothing is skipped at high speed.
    touches(item, previousZ) {
        const { position } = item.object;
        const obstacle = OBSTACLES[item.type];
        const depth = obstacle ? obstacle.depth + 0.35 : 0.8;
        if (position.z > depth || previousZ < -depth) {
            return false;
        }
        const sideways = Math.abs(position.x - this.runner.position.x);
        if (obstacle) {
            return sideways < obstacle.halfWidth + 0.25 && this.height < obstacle.height;
        }
        return sideways < 1 && Math.abs(position.y - (this.height + 0.6)) < 1;
    }

    // Returns true when the item should disappear.
    handleTouch(item) {
        if (item.type === 'orb') {
            this.orbs++;
            this.sfx.collect(this.orbs % 10);
            this.sparks.burst(item.object.position, ORB, 6);
            return true;
        }
        if (item.type === 'shield') {
            this.hasShield = true;
            this.shieldGlow.visible = true;
            this.sfx.bonus();
            this.hud.pop('Shield ready', 'special');
            return true;
        }
        if (this.safeTime > 0 || this.hasCrashed) {
            return false;
        }
        if (this.hasShield) {
            this.hasShield = false;
            this.shieldGlow.visible = false;
            this.safeTime = 1.4;
            this.sparks.burst(this.runner.position, SHIELD, 30, 5);
            this.sfx.hurt();
            this.hud.pop('Shield used', 'bad');
            return true;
        }
        this.hasCrashed = true;
        this.crashTimer = 1.1;
        this.sfx.crash();
        this.sparks.burst({ x: this.runner.position.x, y: 0.8, z: 0.6 }, '#ffb066', 40, 5);
        return false;
    }

    updateCrash(deltaTime) {
        this.crashTimer -= deltaTime;
        const { position, rotation } = this.runner;
        position.y = Math.max(0.25, position.y - 5 * deltaTime);
        position.z = THREE.MathUtils.damp(position.z, -1.1, 6, deltaTime);
        rotation.z = THREE.MathUtils.damp(rotation.z, Math.PI / 2, 8, deltaTime);
        if (this.crashTimer <= 0) {
            this.finish(this.score, [
                ['Distance', `${Math.floor(this.distance)} m`],
                ['Orbs', this.orbs]
            ], 'End of the trail');
        }
    }

    get score() {
        return Math.floor(this.distance) + this.orbs * ORB_POINTS;
    }

    showStats() {
        this.hud.setStats([
            ['Score', this.score],
            ['Distance', `${Math.floor(this.distance)} m`],
            ['Orbs', this.orbs]
        ]);
    }

    dispose() {
        this.isDisposed = true;
        this.mixer.stopAllAction();
        this.runner.traverse((child) => child.skeleton?.dispose());
        this.sparks.dispose();
        this.moonlight.dispose();
        this.shieldGlow.material.dispose();

        // Obstacles share their materials with the cached props; only the glows are ours.
        const glows = this.items.filter(({ type }) => !OBSTACLES[type]).map(({ object }) => object);
        [...glows, ...(this.pools.orb || []), ...(this.pools.shield || [])].forEach((glow) => glow.material.dispose());

        this.chunks.forEach((chunk) => chunk.children.filter((child) => child.isGroup).forEach(disposeInstances));
        this.decor.forEach((object) => {
            if (!object.isSprite) object.geometry.dispose(); // sprites share one built-in geometry
            object.material.dispose();
        });
        if (this.chunks.length) {
            this.grassMaterial.map.dispose();
            this.pathMaterial.alphaMap.dispose();
            [this.grassMaterial, this.grassGeometry, this.pathMaterial, this.pathGeometry]
                .forEach((resource) => resource.dispose());
        }
    }
}
