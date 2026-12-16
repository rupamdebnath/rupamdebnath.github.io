import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { colored } from './lowpoly.js';

const COUNT = 14;
const FEAR_DISTANCE = 4.5;
const CRUISE_HEIGHT = 6;
const PERCHES = [
    { x: -3.4, z: 8.6 }, { x: -9, z: 9.5 }, { x: 12.5, z: 0.5 }, { x: -13, z: -2 },
    { x: -4, z: -15 }, { x: 12, z: -17 }, { x: -20, z: 22 }, { x: 17.5, z: 22 }
];
const COLORS = ['#8c9db0', '#a3836a', '#c7b8a0', '#6f7f94'];

// A flock that pecks at the ground until the player comes too close, then flies off to another clearing.
export default class Birds {
    constructor(scene, terrain, { onTakeOff = () => {} } = {}) {
        this.terrain = terrain;
        this.onTakeOff = onTakeOff;
        this.clock = 0;
        this.perch = PERCHES[0];

        const bodyGeometry = mergeGeometries([
            colored(new THREE.SphereGeometry(0.1, 8, 6).scale(0.8, 0.8, 1.5).translate(0, 0.13, 0), '#ffffff'),
            colored(new THREE.SphereGeometry(0.062, 8, 6).translate(0, 0.24, 0.12), '#ffffff'),
            colored(new THREE.ConeGeometry(0.02, 0.07, 5).rotateX(Math.PI / 2).translate(0, 0.235, 0.205), '#e0912f'),
            colored(new THREE.BoxGeometry(0.08, 0.015, 0.16).translate(0, 0.15, -0.2), '#9a9a9a'),
            colored(new THREE.BoxGeometry(0.012, 0.09, 0.012).translate(0.03, 0.045, 0), '#c07a35'),
            colored(new THREE.BoxGeometry(0.012, 0.09, 0.012).translate(-0.03, 0.045, 0), '#c07a35')
        ]);
        // Hinged at x = 0 so it flaps from the shoulder
        const wingGeometry = new THREE.BoxGeometry(0.26, 0.012, 0.13).translate(0.13, 0, 0);
        this.bodies = new THREE.InstancedMesh(bodyGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), COUNT);
        this.wings = new THREE.InstancedMesh(wingGeometry, new THREE.MeshStandardMaterial({ roughness: 1 }), COUNT * 2);
        [this.bodies, this.wings].forEach((mesh) => {
            mesh.castShadow = true;
            mesh.frustumCulled = false; // they roam the whole forest
            scene.add(mesh);
        });

        this.birds = Array.from({ length: COUNT }, (_, i) => {
            const color = new THREE.Color(COLORS[i % COLORS.length]);
            this.bodies.setColorAt(i, color);
            this.wings.setColorAt(i * 2, color);
            this.wings.setColorAt(i * 2 + 1, color);
            const bird = {
                position: new THREE.Vector3(), heading: Math.random() * 6, seed: Math.random() * 100,
                flight: null, delay: 0, bank: 0
            };
            bird.position.copy(this.findSpot(this.perch));
            return bird;
        });
        this.matrix = new THREE.Object3D();
        this.matrix.rotation.order = 'YXZ';
        this.wingMatrix = new THREE.Object3D();
        this.worldMatrix = new THREE.Matrix4();
    }

    findSpot({ x, z }) {
        const angle = Math.random() * Math.PI * 2;
        const distance = Math.sqrt(Math.random()) * 1.7;
        return new THREE.Vector3(x + Math.sin(angle) * distance, this.terrain.landHeight, z + Math.cos(angle) * distance);
    }

    takeOff(player) {
        const choices = PERCHES.filter((perch) => perch !== this.perch && Math.hypot(perch.x - player.x, perch.z - player.z) > 12);
        this.perch = choices[Math.floor(Math.random() * choices.length)];
        this.birds.forEach((bird) => {
            const end = this.findSpot(this.perch);
            const away = bird.position.clone().sub(player).setY(0).normalize().multiplyScalar(5);
            const sideways = new THREE.Vector3((Math.random() - 0.5) * 9, 0, (Math.random() - 0.5) * 9);
            const height = CRUISE_HEIGHT + Math.random() * 2.5;
            const path = new THREE.CatmullRomCurve3([
                bird.position.clone(),
                bird.position.clone().add(away).setY(height * 0.65),
                bird.position.clone().lerp(end, 0.5).add(sideways).setY(height),
                end.clone().lerp(bird.position, 0.12).setY(height * 0.4),
                end
            ]);
            bird.delay = Math.random() * 0.35;
            bird.flight = { path, progress: 0, speed: (7.5 + Math.random() * 2) / path.getLength() };
        });
        this.onTakeOff();
    }

    update(deltaTime, player) {
        this.clock += deltaTime;
        const areResting = this.birds.every(({ flight }) => !flight);
        if (areResting && Math.hypot(player.x - this.perch.x, player.z - this.perch.z) < FEAR_DISTANCE) {
            this.takeOff(player);
        }

        this.birds.forEach((bird, i) => {
            let flap = -1.45; // folded along the body
            let pitch = 0;
            bird.delay -= deltaTime;
            if (bird.flight && bird.delay <= 0) {
                [flap, pitch] = this.fly(bird, deltaTime);
            } else {
                pitch = this.forage(bird, deltaTime);
            }
            this.place(bird, i, flap, pitch);
        });
        this.bodies.instanceMatrix.needsUpdate = true;
        this.wings.instanceMatrix.needsUpdate = true;
    }

    fly(bird, deltaTime) {
        const { flight } = bird;
        flight.progress = Math.min(1, flight.progress + flight.speed * deltaTime);
        flight.path.getPointAt(flight.progress, bird.position);
        const direction = flight.path.getTangentAt(flight.progress);
        const heading = Math.atan2(direction.x, direction.z);
        const turn = Math.atan2(Math.sin(heading - bird.heading), Math.cos(heading - bird.heading));
        bird.heading += turn * Math.min(1, deltaTime * 8);
        bird.bank = THREE.MathUtils.damp(bird.bank, THREE.MathUtils.clamp(-turn * 1.6, -0.8, 0.8), 6, deltaTime);
        if (flight.progress >= 1) {
            bird.flight = null;
            bird.bank = 0;
            return [-1.45, 0];
        }
        const isGliding = flight.progress > 0.55 && flight.progress < 0.9;
        const beat = Math.sin(this.clock * 26 + bird.seed);
        return [isGliding ? 0.15 + beat * 0.12 : beat * 0.9, -direction.y * 0.6];
    }

    // Short hops with a peck now and then
    forage(bird, deltaTime) {
        const cycle = (this.clock * 0.55 + bird.seed) % 3;
        bird.position.y = this.terrain.landHeight;
        if (cycle < 0.25) {
            bird.heading += deltaTime * (bird.seed % 2 < 1 ? 1.5 : -1.5);
            const gapX = bird.position.x + Math.sin(bird.heading) * 0.35 * deltaTime - this.perch.x;
            const gapZ = bird.position.z + Math.cos(bird.heading) * 0.35 * deltaTime - this.perch.z;
            if (Math.hypot(gapX, gapZ) < 2.2) {
                bird.position.x += Math.sin(bird.heading) * 0.35 * deltaTime;
                bird.position.z += Math.cos(bird.heading) * 0.35 * deltaTime;
            }
            bird.position.y += Math.abs(Math.sin(cycle * Math.PI * 8)) * 0.05;
            return 0;
        }
        return cycle > 1.4 && cycle < 2.3 ? Math.max(0, Math.sin(this.clock * 9 + bird.seed)) * 0.8 : 0;
    }

    place(bird, i, flap, pitch) {
        this.matrix.position.copy(bird.position);
        this.matrix.rotation.set(pitch, bird.heading, bird.bank);
        this.matrix.updateMatrix();
        this.bodies.setMatrixAt(i, this.matrix.matrix);
        [1, -1].forEach((side, n) => {
            this.wingMatrix.position.set(side * 0.06, 0.17, 0);
            this.wingMatrix.rotation.set(0, side > 0 ? 0 : Math.PI, flap);
            this.wingMatrix.updateMatrix();
            this.wings.setMatrixAt(i * 2 + n, this.worldMatrix.multiplyMatrices(this.matrix.matrix, this.wingMatrix.matrix));
        });
    }

    dispose() {
        [this.bodies, this.wings].forEach((mesh) => {
            mesh.removeFromParent();
            mesh.geometry.dispose();
            mesh.material.dispose();
            mesh.dispose();
        });
    }
}
