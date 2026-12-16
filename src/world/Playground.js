import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import Physics from './Physics.js';
import { colored } from './lowpoly.js';
import { createGlow, Sparks } from '../games/effects.js';

const BALL_RADIUS = 0.36;
const BALLS = [
    { x: -0.9, z: 11.6, colors: ['#f4f1e6', '#e2533f', '#f4f1e6', '#3d8fd1', '#f4f1e6', '#f2b632'] },
    { x: 5.4, z: 19.1, colors: ['#f4f1e6', '#2c3440'] }
];
const GOAL = { x: 9.6, z: 20.6, width: 3.2, height: 1.7, depth: 1.2, facing: Math.atan2(-9.6, -3.4) };
const KICK_OFF = { x: 5.4, z: 19.1 };
const CRATES = { x: -13, z: 20.5, rotation: 0.9, size: 0.62, rows: 4 };
const DUCKS = [{ x: 0.4, z: 25.6 }, { x: 3.6, z: 26.4 }, { x: 1.4, z: 28.8 }, { x: 4.6, z: 29 }];
const LANTERNS = [{ x: -1.9, z: 7.2, side: 1 }, { x: 1.9, z: 7.2, side: -1 }, { x: -1.4, z: 19.6, side: 1 }];
const LANTERN_COLOR = '#ffc46b';
const CONFETTI = ['#ff6b5e', '#ffd24a', '#66e0ff', '#8fe3a2', '#ffffff'];

const standardMaterial = (options) => new THREE.MeshStandardMaterial({ roughness: 0.75, ...options });

// Everything in the forest that moves when the fox touches it.
export default class Playground {
    static async create(options) {
        const physics = await Physics.create(options);
        return new Playground(physics, options);
    }

    constructor(physics, { scene, player, sfx, terrain, collision, notify }) {
        Object.assign(this, { physics, player, sfx, terrain, collision, notify });
        this.shapes = physics.RAPIER.ColliderDesc;
        this.group = new THREE.Group();
        scene.add(this.group);
        this.sparks = new Sparks(scene, 160);
        this.clock = 0;
        this.goals = 0;
        this.velocity = new THREE.Vector3();
        this.lastPosition = player.position.clone();
        this.isNear = new Map();

        physics.onSplash = (strength) => sfx.splash(strength * 0.6);
        this.createBalls();
        this.createGoal();
        this.createCrates();
        this.createDucks();
        this.createLanterns();
    }

    mesh(geometry, material, { x = 0, y = 0, z = 0 } = {}, parent = this.group) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
    }

    createBalls() {
        this.balls = BALLS.map(({ x, z, colors }) => {
            const wedge = (Math.PI * 2) / (colors.length * (colors.length === 2 ? 4 : 1));
            const count = Math.round((Math.PI * 2) / wedge);
            const geometry = mergeGeometries(Array.from({ length: count }, (_, i) => colored(
                new THREE.SphereGeometry(BALL_RADIUS, 6, 18, i * wedge, wedge), colors[i % colors.length]
            )));
            const ball = this.mesh(geometry, standardMaterial({ vertexColors: true, roughness: 0.45 }), {
                x, y: this.terrain.landHeight + BALL_RADIUS, z
            });
            ball.rotation.set(0.4, 0.3, 0.9);
            return this.physics.add(ball, this.shapes.ball(BALL_RADIUS), {
                mass: 0.4, bounce: 0.65, friction: 0.7, drag: 0.4, spinDrag: 1.2, floatRadius: BALL_RADIUS, isFast: true
            });
        });
    }

    createGoal() {
        const { x, z, width, height, depth, facing } = GOAL;
        this.goal = new THREE.Group();
        this.goal.position.set(x, this.terrain.landHeight, z);
        this.goal.rotation.y = facing;
        this.group.add(this.goal);

        const white = standardMaterial({ color: '#f3f3ee', roughness: 0.5 });
        const pole = (length) => new THREE.CylinderGeometry(0.055, 0.055, length, 10);
        [-1, 1].forEach((side) => {
            this.mesh(pole(height), white, { x: (side * width) / 2, y: height / 2 }, this.goal);
            const brace = this.mesh(pole(Math.hypot(height, depth)), white, {
                x: (side * width) / 2, y: height / 2, z: -depth / 2
            }, this.goal);
            brace.rotation.x = Math.atan2(depth, height);
        });
        this.mesh(pole(width), white, { y: height }, this.goal).rotation.z = Math.PI / 2;

        // The net: a sloped back and two triangular sides
        const lines = [];
        const step = 0.2;
        const backZ = (y) => -depth * (1 - y / height);
        for (let at = -width / 2; at <= width / 2 + 0.01; at += step) {
            lines.push(at, 0, backZ(0), at, height, 0);
        }
        for (let y = 0; y < height; y += step) {
            lines.push(-width / 2, y, backZ(y), width / 2, y, backZ(y));
            [-1, 1].forEach((side) => lines.push((side * width) / 2, y, 0, (side * width) / 2, y, backZ(y)));
        }
        for (let into = step; into < depth; into += step) {
            [-1, 1].forEach((side) => lines.push((side * width) / 2, 0, -into, (side * width) / 2, height * (1 - into / depth), -into));
        }
        this.goal.add(new THREE.LineSegments(
            new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)),
            new THREE.LineBasicMaterial({ color: '#e8eef0', transparent: true, opacity: 0.55 })
        ));

        this.goal.updateMatrixWorld(true);
        const wall = (halfX, halfY, halfZ, localX, localY, localZ) => {
            const place = this.goal.localToWorld(new THREE.Vector3(localX, localY, localZ));
            this.physics.addFixed(this.shapes.cuboid(halfX, halfY, halfZ).setRestitution(0), place.x, place.y, place.z, facing);
            if (place.y < height) { // the crossbar is above the fox
                this.collision.addBox({ x: place.x, z: place.z, halfX, halfZ, rotation: facing, height });
            }
        };
        wall(width / 2, height / 2, 0.08, 0, height / 2, -depth * 0.75);
        wall(0.06, height / 2, depth / 2, -width / 2, height / 2, -depth / 2);
        wall(0.06, height / 2, depth / 2, width / 2, height / 2, -depth / 2);
        wall(width / 2, 0.06, 0.06, 0, height, 0);
    }

    createCrates() {
        const { x, z, rotation, size, rows } = CRATES;
        const planks = document.createElement('canvas');
        planks.width = planks.height = 64;
        const context = planks.getContext('2d');
        context.fillStyle = '#c99a62';
        context.fillRect(0, 0, 64, 64);
        context.fillStyle = '#a87a45';
        [0, 16, 32, 48].forEach((y) => context.fillRect(0, y, 64, 2));
        context.fillStyle = '#8f6436';
        [[0, 0, 64, 8], [0, 56, 64, 8], [0, 0, 8, 64], [56, 0, 8, 64]].forEach((bar) => context.fillRect(...bar));
        const texture = new THREE.CanvasTexture(planks);
        texture.colorSpace = THREE.SRGBColorSpace;
        const material = standardMaterial({ map: texture });
        const geometry = new THREE.BoxGeometry(size, size, size);

        this.crates = [];
        for (let row = 0; row < rows; row++) {
            const inRow = rows - row;
            for (let i = 0; i < inRow; i++) {
                const offset = (i - (inRow - 1) / 2) * (size + 0.05);
                const crate = this.mesh(geometry, material, {
                    x: x + Math.cos(rotation) * offset,
                    y: this.terrain.landHeight + size / 2 + row * (size + 0.002),
                    z: z - Math.sin(rotation) * offset
                });
                crate.rotation.y = rotation;
                this.crates.push(this.physics.add(crate, this.shapes.cuboid(size / 2, size / 2, size / 2), {
                    mass: 0.6, bounce: 0.1, friction: 0.6, floatRadius: size / 2
                }));
            }
        }
        this.cratesDown = false;
    }

    createDucks() {
        const yellow = '#ffd23c';
        const geometry = mergeGeometries([
            colored(new THREE.SphereGeometry(0.24, 14, 10).scale(1, 0.72, 1.25), yellow),
            colored(new THREE.ConeGeometry(0.1, 0.22, 8).rotateX(-0.9).translate(0, 0.1, -0.3), yellow),
            colored(new THREE.SphereGeometry(0.155, 14, 10).translate(0, 0.27, 0.17), yellow),
            colored(new THREE.SphereGeometry(0.07, 8, 6).scale(1.2, 0.5, 1.4).translate(0, 0.25, 0.34), '#f07f22'),
            ...[-1, 1].map((side) => colored(new THREE.SphereGeometry(0.024, 6, 5).translate(side * 0.075, 0.32, 0.295), '#1c1c20'))
        ]);
        const material = standardMaterial({ vertexColors: true, roughness: 0.35 });
        this.ducks = DUCKS.map(({ x, z }, i) => {
            const duck = this.mesh(geometry, material, { x, y: this.terrain.waterLevel + 0.05, z });
            duck.rotation.y = i * 1.9;
            return this.physics.add(duck, this.shapes.ball(0.24), {
                mass: 0.3, bounce: 0.4, drag: 0.3, spinDrag: 1.5, floatRadius: 0.2
            });
        });
    }

    // Rubber ducks always right themselves, and drift slowly around the pond.
    updateDucks(deltaTime) {
        const up = new THREE.Vector3();
        this.ducks.forEach(({ object, body, isWet }, i) => {
            up.set(0, 1, 0).applyQuaternion(object.quaternion);
            const strength = (isWet ? 9 : 5) * deltaTime;
            const spin = body.angvel();
            body.setAngvel({ x: spin.x - up.z * strength, y: spin.y, z: spin.z + up.x * strength }, true);
            if (isWet) {
                const heading = this.clock * 0.12 + i * 1.7;
                const { pond } = this.terrain;
                const home = { x: (pond.x - object.position.x) * 0.012, z: (pond.z - object.position.z) * 0.012 };
                const velocity = body.linvel();
                body.setLinvel({
                    x: velocity.x + (Math.sin(heading) * 0.06 + home.x) * deltaTime,
                    y: velocity.y,
                    z: velocity.z + (Math.cos(heading) * 0.06 + home.z) * deltaTime
                }, true);
            }
        });
    }

    // Hung low enough for a fox to bump: a post, three links of rope and a lantern, joined like a chain.
    createLanterns() {
        const { JointData } = this.physics.RAPIER;
        const wood = standardMaterial({ color: '#6b4a30', roughness: 1 });
        const iron = standardMaterial({ color: '#2d2a28', roughness: 0.6, metalness: 0.4 });
        const glass = new THREE.MeshBasicMaterial({ color: LANTERN_COLOR });
        const armY = 2.1;
        const link = 0.4;

        this.lanterns = LANTERNS.map(({ x, z, side }) => {
            this.mesh(new THREE.BoxGeometry(0.13, armY + 0.3, 0.13), wood, { x, y: armY / 2 + 0.05, z });
            this.mesh(new THREE.BoxGeometry(0.75, 0.09, 0.09), wood, { x: x + side * 0.34, y: armY, z });
            this.physics.addFixed(this.shapes.cuboid(0.07, armY / 2, 0.07), x, armY / 2, z);
            this.collision.addCircle({ x, z, radius: 0.1, height: armY });

            const hookX = x + side * 0.62;
            let previous = { body: this.physics.fixed, anchor: { x: hookX, y: armY - 0.05, z } };
            const hang = (item, topOffset) => {
                this.physics.world.createImpulseJoint(
                    JointData.spherical(previous.anchor, { x: 0, y: topOffset, z: 0 }), previous.body, item.body, true
                );
            };
            for (let i = 0; i < 3; i++) {
                const rope = this.mesh(new THREE.CylinderGeometry(0.016, 0.016, link, 5), iron, {
                    x: hookX, y: armY - 0.05 - link * (i + 0.5), z
                });
                const item = this.physics.add(rope, this.shapes.ball(0.03).setSensor(true), { mass: 0.08, drag: 0.3, spinDrag: 1 });
                hang(item, link / 2);
                previous = { body: item.body, anchor: { x: 0, y: -link / 2, z: 0 } };
            }

            const lantern = new THREE.Group();
            lantern.position.set(hookX, armY - 0.05 - link * 3 - 0.2, z);
            this.group.add(lantern);
            this.mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.24, 8), glass, {}, lantern).castShadow = false;
            this.mesh(new THREE.ConeGeometry(0.19, 0.13, 8), iron, { y: 0.17 }, lantern);
            this.mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 8), iron, { y: -0.14 }, lantern);
            lantern.add(createGlow(LANTERN_COLOR, 1.5));
            const item = this.physics.add(lantern, this.shapes.cylinder(0.17, 0.16), { mass: 0.5, drag: 0.45, spinDrag: 0.9 });
            hang(item, 0.2);
            return item;
        });
    }

    // Calls back once each time the fox comes within reach, not on every frame it stays there.
    onTouch(item, reach, callback) {
        const { position } = this.player;
        const gap = item.object.position.clone().sub(position);
        gap.y -= 0.4;
        const isNear = gap.length() < reach;
        if (isNear && !this.isNear.get(item)) {
            callback(gap.setY(0).normalize());
        }
        this.isNear.set(item, isNear);
    }

    update(deltaTime) {
        this.clock += deltaTime;
        const { position } = this.player;
        if (deltaTime > 0) {
            this.velocity.copy(position).sub(this.lastPosition).divideScalar(deltaTime);
        }
        this.lastPosition.copy(position);
        const speed = Math.min(9, Math.hypot(this.velocity.x, this.velocity.z));

        this.balls.forEach((ball) => this.onTouch(ball, BALL_RADIUS + 0.52, (away) => this.kick(ball, away, speed)));
        this.ducks.forEach((duck) => this.onTouch(duck, 0.8, () => this.sfx.squeak()));
        this.lanterns.forEach((lantern) => this.onTouch(lantern, 0.62, () => speed > 0.3 && this.sfx.chime()));

        this.updateDucks(deltaTime);
        this.physics.update(deltaTime, this.player.model);
        this.checkGoal(deltaTime);
        this.checkCrates();
        this.rescueStrays();
        this.sparks.update(deltaTime);
    }

    // A nudge at walking pace, a proper shot at full speed
    kick(ball, away, speed) {
        if (speed < 0.2) {
            return;
        }
        const heading = new THREE.Vector3(this.velocity.x, 0, this.velocity.z).normalize();
        const direction = away.lerp(heading, 0.55).normalize();
        const power = 0.4 + speed * 1.05;
        ball.body.setLinvel({ x: direction.x * power, y: speed * 0.36, z: direction.z * power }, true);
        ball.body.setAngvel({ x: (direction.z * power) / BALL_RADIUS, y: 0, z: (-direction.x * power) / BALL_RADIUS }, true);
        this.sfx.kick(speed / 6);
    }

    checkGoal(deltaTime) {
        this.balls.forEach((ball) => {
            if (ball.returnIn > 0) {
                ball.returnIn -= deltaTime;
                if (ball.returnIn <= 0) {
                    this.physics.reset(ball, new THREE.Vector3(KICK_OFF.x, 1.2, KICK_OFF.z + (ball === this.balls[0] ? 1 : 0)));
                }
                return;
            }
            const local = this.goal.worldToLocal(ball.object.position.clone());
            const isIn = Math.abs(local.x) < GOAL.width / 2 && local.y < GOAL.height && local.z < -BALL_RADIUS * 0.6 && local.z > -GOAL.depth;
            if (!isIn) {
                return;
            }
            ball.returnIn = 2.5;
            this.goals++;
            this.notify(this.goals === 1 ? 'Goal!' : `Goal! That makes ${this.goals}.`);
            this.sfx.finish();
            CONFETTI.forEach((color, i) => {
                const from = this.goal.localToWorld(new THREE.Vector3((i - 2) * 0.6, GOAL.height, 0));
                this.sparks.burst(from, color, 14, 4);
            });
        });
    }

    checkCrates() {
        const down = this.crates.filter(({ object, home }) => object.position.distanceTo(home.position) > 0.35).length;
        if (down > this.lastDown) {
            this.sfx.wood(Math.min(1, (down - this.lastDown) / 3));
        }
        this.lastDown = down;

        if (!this.cratesDown && down >= this.crates.length - 2) {
            this.cratesDown = true;
            this.notify('Crash! Walk away and the crates stack up again.');
        }
        // Rebuild the stack when nobody is looking at it up close
        const distance = Math.hypot(this.player.position.x - CRATES.x, this.player.position.z - CRATES.z);
        if (down > 0 && distance > 15) {
            this.crates.forEach((crate) => this.physics.reset(crate));
            this.cratesDown = false;
            this.lastDown = 0;
        }
    }

    // Nothing should be able to leave the forest, but a toy that does comes back.
    rescueStrays() {
        [...this.balls, ...this.ducks].forEach((item) => {
            const { x, y, z } = item.object.position;
            if (y < -4 || Math.hypot(x, z) > 36) {
                this.physics.reset(item);
            }
        });
    }

    dispose() {
        this.physics.dispose();
        this.sparks.dispose();
        this.group.traverse((child) => {
            if (!child.isSprite) child.geometry?.dispose(); // sprites share one built-in geometry
            child.material?.map?.isCanvasTexture && !child.isSprite && child.material.map.dispose();
            child.material?.dispose();
        });
        this.group.removeFromParent();
    }
}
