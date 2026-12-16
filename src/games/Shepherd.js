import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadProp, createInstances, disposeInstances } from '../world/props.js';
import { Sparks, createGlow, formatTime } from './effects.js';

const ROUND_SECONDS = 90;
const SHEEP_RADIUS = 0.4;
const SHEEP_MAX_SPEED = 4.6;
const FLOCK_RADIUS = 4.5; // sheep further apart than this ignore each other
const CROWDING_RADIUS = 2.6; // get closer than this and the flock breaks up
const FEAR_RADIUS = 5.5;
const BARK_RADIUS = 9;
const BARK_COOLDOWN = 2.5;
const POINTS_PER_SHEEP = 100;
const POINTS_PER_SECOND = 10;

// Sheep stay in this ellipse; the player can walk around the outside to get behind them.
const MEADOW = { x: 0, z: -21, radiusX: 17, radiusZ: 11 };
const GROUPS = [{ x: 8, z: -15, size: 4 }, { x: 11, z: -26, size: 4 }, { x: 1, z: -28, size: 4 }];
const PEN = { x: -12, z: -21, radius: 3.6 };
const SHEEP_COUNT = GROUPS.reduce((total, { size }) => total + size, 0);
const GATE_HALF_ANGLE = 0.6;
const FENCE_LENGTH = 1.9;
const TAG = 'shepherd';
const COLOR = '#8fe3a2';

const colored = (geometry, color) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const { count } = flat.attributes.position;
    const { r, g, b } = new THREE.Color(color);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return flat;
};

function createSheepGeometry() {
    const wool = '#f1ede2';
    const dark = '#3a3330';
    const parts = [
        colored(new THREE.IcosahedronGeometry(0.42, 1).scale(0.9, 0.85, 1.25).translate(0, 0.62, 0), wool),
        colored(new THREE.IcosahedronGeometry(0.2, 0).translate(0, 0.98, 0.46), wool),
        colored(new THREE.BoxGeometry(0.22, 0.24, 0.34).translate(0, 0.82, 0.64), dark),
        colored(new THREE.BoxGeometry(0.5, 0.07, 0.12).translate(0, 0.9, 0.54), dark)
    ];
    [[-0.2, 0.28], [0.2, 0.28], [-0.2, -0.28], [0.2, -0.28]].forEach(([x, z]) => {
        parts.push(colored(new THREE.BoxGeometry(0.1, 0.4, 0.1).translate(x, 0.2, z), dark));
    });
    return mergeGeometries(parts);
}

export default class Shepherd {
    static info = {
        id: 'shepherd',
        title: 'Shepherd',
        tagline: 'Drive a nervous flock into the pen. They run from you, so think before you run.',
        goal: 'Get all 12 sheep into the fenced pen within 90 seconds. They run away from you, so gather the groups, circle behind and push them to the gate. Crowd them and they scatter.',
        controls: [
            ['W A S D or arrows', 'Joystick', 'Run and turn'],
            ['Space', 'Bark button', 'Scare sheep from further away']
        ],
        medals: [600, 1200, 1600],
        color: COLOR,
        touch: 'joystick',
        actionLabel: 'Bark',
        radar: true
    };

    constructor({ scene, player, collision, hud, sfx, finish }) {
        Object.assign(this, { scene, player, collision, hud, sfx, finish });
        this.group = new THREE.Group();
        scene.add(this.group);
        this.sparks = new Sparks(scene);

        this.time = ROUND_SECONDS;
        this.clock = 0;
        this.penned = 0;
        this.barkCooldown = 0;
        this.isDisposed = false;

        this.buildPen();
        this.spawnSheep();

        player.teleport(9, -9.5, Math.PI + 0.35);
        player.alwaysRun = true;
        this.showStats();
    }

    buildPen() {
        const fences = [];
        const count = Math.round((2 * PEN.radius * Math.PI) / FENCE_LENGTH);
        for (let i = 0; i < count; i++) {
            const angle = ((i + 0.5) / count) * Math.PI * 2; // 0 faces the meadow (+x)
            const fromGate = Math.min(angle, Math.PI * 2 - angle);
            if (fromGate > GATE_HALF_ANGLE) {
                fences.push({
                    x: PEN.x + Math.cos(angle) * PEN.radius,
                    z: PEN.z + Math.sin(angle) * PEN.radius,
                    rotation: Math.PI / 2 - angle
                });
            }
        }
        // Two wings that funnel the flock into the gate
        [-1, 1].forEach((side) => {
            const startX = PEN.x + Math.cos(GATE_HALF_ANGLE) * PEN.radius + 0.4;
            const startZ = PEN.z + side * (Math.sin(GATE_HALF_ANGLE) * PEN.radius + 0.3);
            const slope = 0.85;
            for (let i = 0; i < 3; i++) {
                const along = (i + 0.5) * FENCE_LENGTH;
                fences.push({
                    x: startX + Math.cos(slope) * along,
                    z: startZ + side * Math.sin(slope) * along,
                    rotation: -side * slope
                });
            }
        });

        fences.forEach(({ x, z, rotation }) => {
            this.collision.addBox({ x, z, rotation, halfX: FENCE_LENGTH / 2, halfZ: 0.12, tag: TAG });
        });
        // Only sheep may enter
        this.collision.addCircle({ x: PEN.x, z: PEN.z, radius: PEN.radius, tag: TAG, playerOnly: true });

        loadProp('Fence1').then((template) => {
            if (!this.isDisposed) {
                this.fences = createInstances(template, fences.map((fence) => ({ ...fence, y: -0.15 })), { castShadow: true });
                this.group.add(this.fences);
            }
        });

        this.beacon = createGlow(COLOR, 5);
        this.beacon.position.set(PEN.x, 2.5, PEN.z);
        this.group.add(this.beacon);
    }

    spawnSheep() {
        this.geometry = createSheepGeometry();
        this.material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
        const starts = GROUPS.flatMap(({ x, z, size }) => Array.from({ length: size }, (_, i) => {
            const angle = (i / size) * Math.PI * 2;
            return { x: x + Math.sin(angle) * 1.3, z: z + Math.cos(angle) * 1.3 };
        }));
        this.sheep = starts.map(({ x, z }) => {
            const mesh = new THREE.Mesh(this.geometry, this.material);
            mesh.castShadow = true;
            mesh.position.set(x, -0.1, z);
            mesh.rotation.y = Math.random() * Math.PI * 2;
            this.group.add(mesh);
            return { mesh, vx: 0, vz: 0, fear: 0, hop: Math.random() * 6, penned: false, seed: Math.random() * 100 };
        });
    }

    onAction(action) {
        if (action !== 'action' || this.barkCooldown > 0) {
            return;
        }
        this.barkCooldown = BARK_COOLDOWN;
        this.sfx.bark();
        const { x, z } = this.player.position;
        this.sheep.forEach((sheep) => {
            const dx = sheep.mesh.position.x - x;
            const dz = sheep.mesh.position.z - z;
            const distance = Math.hypot(dx, dz) || 1;
            if (!sheep.penned && distance < BARK_RADIUS) {
                sheep.vx += (dx / distance) * 4.5;
                sheep.vz += (dz / distance) * 4.5;
                sheep.fear = 1;
            }
        });
        if (Math.random() < 0.7) this.sfx.bleat();
    }

    update(deltaTime) {
        this.clock += deltaTime;
        this.time -= deltaTime;
        this.barkCooldown -= deltaTime;
        this.sheep.forEach((sheep) => this.updateSheep(sheep, deltaTime));
        this.beacon.material.opacity = 0.35 + Math.sin(this.clock * 3) * 0.12;
        this.sparks.update(deltaTime);
        this.showStats();

        const isComplete = this.penned === SHEEP_COUNT;
        if (isComplete || this.time <= 0) {
            const secondsLeft = isComplete ? Math.ceil(this.time) : 0;
            this.finish(this.penned * POINTS_PER_SHEEP + secondsLeft * POINTS_PER_SECOND, [
                ['Sheep in the pen', `${this.penned} of ${SHEEP_COUNT}`],
                ['Time left', formatTime(secondsLeft)]
            ], isComplete ? 'The whole flock is home' : 'Time is up');
        }
    }

    updateSheep(sheep, deltaTime) {
        const { position } = sheep.mesh;
        let forceX = 0;
        let forceZ = 0;

        // Stay apart, and (when out in the meadow) stay together and run the same way
        let centerX = 0;
        let centerZ = 0;
        let headingX = 0;
        let headingZ = 0;
        let neighbours = 0;
        this.sheep.forEach((other) => {
            if (other === sheep || other.penned !== sheep.penned) {
                return;
            }
            const dx = position.x - other.mesh.position.x;
            const dz = position.z - other.mesh.position.z;
            const distance = Math.hypot(dx, dz) || 0.01;
            if (distance < 1.1) {
                forceX += (dx / distance) * (1.1 - distance) * 34;
                forceZ += (dz / distance) * (1.1 - distance) * 34;
            }
            if (distance < FLOCK_RADIUS) {
                centerX += other.mesh.position.x;
                centerZ += other.mesh.position.z;
                headingX += other.vx;
                headingZ += other.vz;
                neighbours++;
            }
        });

        const wander = this.clock * 0.35 + sheep.seed;
        forceX += Math.sin(wander * 1.3) * 0.8;
        forceZ += Math.cos(wander) * 0.8;

        if (!sheep.penned) {
            const awayX = position.x - this.player.position.x;
            const awayZ = position.z - this.player.position.z;
            const distance = Math.hypot(awayX, awayZ) || 0.01;
            if (distance < FEAR_RADIUS) {
                const strength = 8 + 26 * (1 - distance / FEAR_RADIUS);
                forceX += (awayX / distance) * strength;
                forceZ += (awayZ / distance) * strength;
                if (distance < CROWDING_RADIUS) {
                    // Break away sideways, each sheep to its own favourite side
                    const side = sheep.seed > 50 ? 1 : -1;
                    forceX += (awayZ / distance) * side * 22;
                    forceZ -= (awayX / distance) * side * 22;
                }
                if (sheep.fear < 0.2 && Math.random() < 0.15) this.sfx.bleat();
                sheep.fear = 1;
            }
            if (neighbours) {
                const pull = sheep.fear > 0.1 ? 1.5 : 0.25;
                forceX += (centerX / neighbours - position.x) * pull;
                forceZ += (centerZ / neighbours - position.z) * pull;
                forceX += (headingX / neighbours - sheep.vx) * sheep.fear;
                forceZ += (headingZ / neighbours - sheep.vz) * sheep.fear;
            }

            const edgeX = (position.x - MEADOW.x) / MEADOW.radiusX;
            const edgeZ = (position.z - MEADOW.z) / MEADOW.radiusZ;
            const edge = Math.hypot(edgeX, edgeZ);
            if (edge > 1) {
                forceX -= (edgeX / edge) * (edge - 1) * 120;
                forceZ -= (edgeZ / edge) * (edge - 1) * 120;
            }

            // A sheep near the open gate takes the hint
            const penX = PEN.x - position.x;
            const penZ = PEN.z - position.z;
            const toPen = Math.hypot(penX, penZ);
            if (sheep.fear > 0.1 && toPen < PEN.radius + 3.5 && position.x > PEN.x) {
                forceX += (penX / toPen) * 9;
                forceZ += (penZ / toPen) * 9;
            }
            if (toPen < PEN.radius - 0.9) {
                sheep.penned = true;
                this.penned++;
                this.sparks.burst({ x: position.x, y: 1, z: position.z }, COLOR, 16, 3);
                this.sfx.collect(this.penned);
                this.hud.pop(`${this.penned} of ${SHEEP_COUNT} home`);
            }
        }

        sheep.fear = Math.max(0, sheep.fear - deltaTime * 0.7);
        const drag = Math.exp(-(sheep.fear > 0.1 ? 1.8 : 3.5) * deltaTime);
        sheep.vx = (sheep.vx + forceX * deltaTime) * drag;
        sheep.vz = (sheep.vz + forceZ * deltaTime) * drag;
        const speed = Math.hypot(sheep.vx, sheep.vz);
        if (speed > SHEEP_MAX_SPEED) {
            sheep.vx *= SHEEP_MAX_SPEED / speed;
            sheep.vz *= SHEEP_MAX_SPEED / speed;
        }

        position.x += sheep.vx * deltaTime;
        position.z += sheep.vz * deltaTime;
        this.collision.resolve(position, SHEEP_RADIUS, { isPlayer: false });
        if (sheep.penned) {
            const dx = position.x - PEN.x;
            const dz = position.z - PEN.z;
            const distance = Math.hypot(dx, dz);
            const limit = PEN.radius - 0.8;
            if (distance > limit) {
                position.x = PEN.x + (dx / distance) * limit;
                position.z = PEN.z + (dz / distance) * limit;
            }
        }

        sheep.hop += speed * deltaTime * 4;
        position.y = -0.1 + Math.abs(Math.sin(sheep.hop)) * Math.min(0.16, speed * 0.05);
        if (speed > 0.15) {
            const target = Math.atan2(sheep.vx, sheep.vz);
            const turn = Math.atan2(Math.sin(target - sheep.mesh.rotation.y), Math.cos(target - sheep.mesh.rotation.y));
            sheep.mesh.rotation.y += turn * Math.min(1, deltaTime * 8);
        }
    }

    showStats() {
        this.hud.setStats([
            ['In the pen', `${this.penned}/${SHEEP_COUNT}`],
            ['Time', formatTime(this.time), this.time < 15],
            ['Bark', this.barkCooldown > 0 ? 'Resting' : 'Ready']
        ]);
        this.hud.drawRadar(this.player.model, [
            { x: PEN.x, z: PEN.z, color: COLOR, size: 6 },
            ...this.sheep.map(({ mesh, penned }) => ({
                x: mesh.position.x, z: mesh.position.z, color: penned ? '#4f8f60' : '#ffffff'
            }))
        ], 22, this.collision.boundaryRadius);
    }

    dispose() {
        this.isDisposed = true;
        this.collision.removeByTag(TAG);
        if (this.fences) disposeInstances(this.fences);
        this.geometry.dispose();
        this.material.dispose();
        this.beacon.material.dispose();
        this.sparks.dispose();
        this.group.removeFromParent();
    }
}
