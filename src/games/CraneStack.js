import * as THREE from 'three';
import { loadProps, createInstances, disposeInstances } from '../world/props.js';
import { createGlow, Sparks } from './effects.js';

const CRATE_HEIGHT = 0.95;
const START_SIZE = 3;
const MAST_HEIGHT = 120;
const PERFECT_TOLERANCE = 0.16;
const CABLE_LENGTH = 4.6;
const SWING_ANGLE = 0.8;
const HOOK_CLEARANCE = 2.2; // gap between the tower and the hanging crate
const RELEASE_DELAY = 0.25; // an accidental double tap should not waste the next crate
const FALL_GRAVITY = 30;
const POINTS_PER_CRATE = 10;
const MAX_PERFECT_BONUS = 25;
const TREES = ['Pinetree1', 'Pinetree3', 'Pinetree4', 'Thintree1'];
const SKY = '#f0a878';
const COLOR = '#ffb03a';

export default class CraneStack {
    static info = {
        id: 'crane',
        title: 'Crane Stack',
        tagline: 'Time the swing of a tower crane and build the tallest stack you can.',
        goal: 'Drop each container on the one below. Whatever hangs over the edge is cut off. Line it up perfectly and you lose nothing, and from three in a row the container grows back.',
        controls: [
            ['Space or click', 'Tap', 'Release the container']
        ],
        medals: [120, 280, 500],
        color: COLOR,
        touch: 'gesture'
    };

    constructor({ hud, sfx, finish }) {
        Object.assign(this, { hud, sfx, finish });
        this.isDisposed = false;
        this.swing = 0;
        this.score = 0;
        this.streak = 0;
        this.perfects = 0;
        this.stack = [];
        this.debris = [];
        this.forest = [];
        this.load = null;
        this.endTimer = 0;

        this.createScene();
        this.createCrane();
        this.sparks = new Sparks(this.scene);

        this.crateGeometry = new THREE.BoxGeometry(1, 1, 1);
        this.edgeGeometry = new THREE.EdgesGeometry(this.crateGeometry);
        this.edgeMaterial = new THREE.LineBasicMaterial({ color: '#2b1c14', transparent: true, opacity: 0.45 });
        this.crateTexture = this.createCrateTexture();

        const base = this.createCrate(START_SIZE, START_SIZE, '#7d8790');
        base.mesh.position.set(0, CRATE_HEIGHT / 2, 0);
        this.stack.push(base);
        this.placeCrane(0);
        this.hangCrate();
        this.updateCamera(0, true);
        this.showStats();
    }

    createScene() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(SKY);
        this.scene.fog = new THREE.Fog(SKY, 30, 95);
        this.view = { scene: this.scene, camera: new THREE.PerspectiveCamera(45, 1, 0.1, 300), fov: 45 };

        this.scene.add(new THREE.HemisphereLight('#ffe0c4', '#4b5a3a', 1.9));
        this.sun = new THREE.DirectionalLight('#fff0d8', 2.6);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(1024, 1024);
        Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 });
        this.scene.add(this.sun, this.sun.target);

        this.materials = {
            grass: new THREE.MeshStandardMaterial({ color: '#5f7d45', roughness: 1 }),
            concrete: new THREE.MeshStandardMaterial({ color: '#a39a8e', roughness: 0.95 }),
            steel: new THREE.MeshStandardMaterial({ color: '#f5b021', roughness: 0.5, metalness: 0.2 }),
            cable: new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.6 })
        };
        const ground = new THREE.Mesh(new THREE.CircleGeometry(140, 48), this.materials.grass);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.25;
        const pad = new THREE.Mesh(new THREE.BoxGeometry(13, 0.25, 9), this.materials.concrete);
        pad.position.set(-2.5, -0.125, 0);
        ground.receiveShadow = pad.receiveShadow = true;
        this.scene.add(ground, pad);

        this.halo = createGlow('#fff2c8', 60);
        this.halo.position.set(-70, 18, -70);
        this.halo.material.opacity = 0.7;
        this.scene.add(this.halo);

        loadProps(TREES).then((models) => {
            if (!this.isDisposed) {
                this.plantForest(models);
            }
        });
    }

    plantForest(models) {
        const count = 26;
        TREES.forEach((name, t) => {
            const placements = Array.from({ length: count }, (_, i) => {
                const angle = ((i + t / TREES.length) / count) * Math.PI * 2;
                const distance = 17 + Math.random() * 26;
                return {
                    x: Math.sin(angle) * distance - 2,
                    y: -0.3,
                    z: Math.cos(angle) * distance,
                    rotation: Math.random() * 6,
                    scale: 0.8 + Math.random() * 0.5
                };
            }).filter(({ x, z }) => x < 4 || z < 4); // keep the camera's side open
            const group = createInstances(models[name], placements);
            this.forest.push(group);
            this.scene.add(group);
        });
    }

    createCrane() {
        const { steel, cable } = this.materials;
        const addBox = (parent, material, [width, height, depth], [x, y, z]) => {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
            mesh.position.set(x, y, z);
            mesh.castShadow = true;
            parent.add(mesh);
            return mesh;
        };

        // The boom rides up the mast as the stack grows.
        const mastHeight = MAST_HEIGHT;
        const braceGap = 0.8;
        const braceCount = Math.floor(mastHeight / braceGap);
        this.mast = new THREE.Group();
        this.mast.position.set(-7, 0, 0);
        [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].forEach(([x, z]) => {
            addBox(this.mast, steel, [0.12, mastHeight, 0.12], [x, mastHeight / 2, z]);
        });
        this.braces = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 0.07, 0.07), steel, braceCount * 2);
        const brace = new THREE.Object3D();
        for (let i = 0; i < braceCount; i++) {
            [0.4, -0.4].forEach((z, side) => {
                brace.position.set(0, (i + 0.5) * braceGap, z);
                brace.rotation.z = i % 2 ? 0.78 : -0.78;
                brace.updateMatrix();
                this.braces.setMatrixAt(i * 2 + side, brace.matrix);
            });
        }
        this.mast.add(this.braces);

        this.boom = new THREE.Group();
        addBox(this.boom, steel, [17, 0.22, 0.22], [-2.5, 0.35, 0.35]);
        addBox(this.boom, steel, [17, 0.22, 0.22], [-2.5, 0.35, -0.35]);
        for (let x = -10.5; x <= 5.5; x += 1) {
            addBox(this.boom, steel, [0.1, 0.1, 0.8], [x, 0.35, 0]);
        }
        addBox(this.boom, steel, [1.4, 1.3, 1.3], [-7, 1.1, 0]); // cabin
        addBox(this.boom, cable, [1.8, 1.4, 1.2], [-10.2, -0.3, 0]); // counterweight
        addBox(this.boom, cable, [0.9, 0.3, 1], [0, 0.15, 0]); // trolley
        this.scene.add(this.mast, this.boom);

        this.cable = addBox(this.scene, cable, [0.06, 1, 0.06], [0, 0, 0]);
        this.hook = addBox(this.scene, cable, [0.4, 0.22, 0.4], [0, 0, 0]);
    }

    // Vertical ribs like a shipping container, tinted by each crate's colour
    createCrateTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 32;
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, 128, 32);
        context.fillStyle = '#d2d2d2';
        for (let x = 0; x < 128; x += 8) {
            context.fillRect(x, 0, 3, 32);
        }
        context.fillStyle = '#bdbdbd';
        context.fillRect(0, 0, 128, 2);
        context.fillRect(0, 30, 128, 2);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
    }

    createCrate(width, depth, color) {
        const mesh = new THREE.Mesh(
            this.crateGeometry,
            new THREE.MeshStandardMaterial({ map: this.crateTexture, color, roughness: 0.7 })
        );
        mesh.scale.set(width, CRATE_HEIGHT, depth);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.add(new THREE.LineSegments(this.edgeGeometry, this.edgeMaterial));
        this.scene.add(mesh);
        return { mesh, width, depth, color };
    }

    get top() {
        return this.stack[this.stack.length - 1];
    }

    get towerHeight() {
        return this.stack.length * CRATE_HEIGHT;
    }

    hangCrate() {
        const index = this.stack.length;
        const { width, depth, mesh } = this.top;
        const color = new THREE.Color().setHSL((0.03 + index * 0.035) % 1, 0.62, 0.52);
        this.load = {
            crate: this.createCrate(width, depth, color),
            axis: index % 2 ? 'x' : 'z',
            isFalling: false,
            speed: 0,
            age: 0,
            home: { x: mesh.position.x, z: mesh.position.z }
        };
        this.swing = Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2; // start at the end of the swing
        this.updateLoad(0);
    }

    onAction(action) {
        const { load } = this;
        if ((action === 'action' || action === 'tap') && load && !load.isFalling && load.age > RELEASE_DELAY) {
            load.isFalling = true;
            this.sfx.swish();
        }
    }

    update(deltaTime) {
        this.placeCrane(deltaTime);
        this.updateLoad(deltaTime);
        this.updateDebris(deltaTime);
        this.updateCamera(deltaTime);
        this.sparks.update(deltaTime);
        this.showStats();

        if (this.endTimer > 0) {
            this.endTimer -= deltaTime;
            if (this.endTimer <= 0) {
                this.finish(this.score, [
                    ['Containers stacked', this.stack.length - 1],
                    ['Perfect drops', this.perfects]
                ], 'The stack is finished');
            }
        }
    }

    placeCrane(deltaTime) {
        const target = this.towerHeight + HOOK_CLEARANCE + CRATE_HEIGHT + CABLE_LENGTH;
        this.craneHeight = this.craneHeight === undefined
            ? target
            : THREE.MathUtils.damp(this.craneHeight, target, 5, deltaTime);
        this.boom.position.y = this.craneHeight;
        this.mast.position.y = Math.max(0, this.craneHeight + 2 - MAST_HEIGHT); // only for record towers
    }

    updateLoad(deltaTime) {
        const { load } = this;
        const pivot = new THREE.Vector3(load?.home.x ?? 0, this.craneHeight, load?.home.z ?? 0);
        const hookPoint = pivot.clone();

        if (load && !load.isFalling) {
            const pace = Math.min(3.3, 1.55 + (this.stack.length - 1) * 0.055);
            this.swing += pace * deltaTime;
            load.age += deltaTime;
        }
        const angle = load ? Math.sin(this.swing) * SWING_ANGLE : 0;
        hookPoint[load?.axis ?? 'x'] += Math.sin(angle) * CABLE_LENGTH;
        hookPoint.y -= Math.cos(angle) * CABLE_LENGTH;

        this.cable.position.copy(pivot).add(hookPoint).multiplyScalar(0.5);
        this.cable.scale.y = CABLE_LENGTH;
        this.cable.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            pivot.clone().sub(hookPoint).normalize()
        );
        this.hook.position.copy(hookPoint);

        if (!load) {
            return;
        }
        const { position } = load.crate.mesh;
        if (!load.isFalling) {
            position.set(hookPoint.x, hookPoint.y - CRATE_HEIGHT / 2 - 0.1, hookPoint.z);
            return;
        }
        load.speed += FALL_GRAVITY * deltaTime;
        position.y -= load.speed * deltaTime;
        const landingHeight = this.towerHeight + CRATE_HEIGHT / 2;
        if (position.y <= landingHeight) {
            position.y = landingHeight;
            this.land();
        }
    }

    land() {
        const { crate, axis } = this.load;
        const sizeKey = axis === 'x' ? 'width' : 'depth';
        const below = this.top;
        const offset = crate.mesh.position[axis] - below.mesh.position[axis];
        const overlap = crate[sizeKey] - Math.abs(offset);
        this.load = null;

        if (overlap <= 0.05) {
            this.drop(crate, axis, Math.sign(offset), 5);
            this.sfx.hurt();
            this.hud.pop('Missed', 'bad');
            this.endTimer = 1.6;
            return;
        }

        this.sfx.thud();
        this.score += POINTS_PER_CRATE;
        if (Math.abs(offset) <= PERFECT_TOLERANCE) {
            this.landPerfect(crate, below, axis);
        } else {
            this.slice(crate, below, axis, sizeKey, offset, overlap);
        }
        this.stack.push(crate);
        this.hangCrate();
    }

    landPerfect(crate, below, axis) {
        this.streak++;
        this.perfects++;
        crate.mesh.position[axis] = below.mesh.position[axis];
        const bonus = Math.min(MAX_PERFECT_BONUS, this.streak * 5);
        this.score += bonus;
        this.sfx.collect(this.streak + 2);
        this.hud.pop(this.streak > 1 ? `Perfect x${this.streak}, +${bonus}` : `Perfect, +${bonus}`, 'special');

        const { x, y, z } = crate.mesh.position;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sideX, sideZ]) => {
            this.sparks.burst({
                x: x + (sideX * crate.width) / 2,
                y: y - CRATE_HEIGHT / 2,
                z: z + (sideZ * crate.depth) / 2
            }, COLOR, 6, 2);
        });

        if (this.streak >= 3) {
            crate.width = Math.min(START_SIZE, crate.width + 0.25);
            crate.depth = Math.min(START_SIZE, crate.depth + 0.25);
            crate.mesh.scale.set(crate.width, CRATE_HEIGHT, crate.depth);
        }
    }

    slice(crate, below, axis, sizeKey, offset, overlap) {
        this.streak = 0;
        const side = Math.sign(offset);
        const size = crate[sizeKey];
        const cutSize = size - overlap;

        crate[sizeKey] = overlap;
        crate.mesh.scale.set(crate.width, CRATE_HEIGHT, crate.depth);
        crate.mesh.position[axis] = below.mesh.position[axis] + offset / 2;

        const cut = this.createCrate(
            axis === 'x' ? cutSize : crate.width,
            axis === 'z' ? cutSize : crate.depth,
            crate.color
        );
        cut.mesh.position.copy(crate.mesh.position);
        cut.mesh.position[axis] = below.mesh.position[axis] + side * (size / 2 + cutSize / 2);
        this.drop(cut, axis, side, 0);
    }

    drop(crate, axis, side, speed) {
        this.debris.push({ mesh: crate.mesh, axis, side, speed });
    }

    updateDebris(deltaTime) {
        this.debris = this.debris.filter((piece) => {
            const { mesh, axis, side } = piece;
            piece.speed += FALL_GRAVITY * 0.7 * deltaTime;
            mesh.position.y -= piece.speed * deltaTime;
            mesh.position[axis] += side * 1.5 * deltaTime;
            if (axis === 'z') {
                mesh.rotation.x += side * 3 * deltaTime;
            } else {
                mesh.rotation.z -= side * 3 * deltaTime;
            }
            if (mesh.position.y > -3) {
                return true;
            }
            this.scene.remove(mesh);
            mesh.material.dispose();
            return false;
        });
    }

    updateCamera(deltaTime, snap = false) {
        const { camera } = this.view;
        const height = this.towerHeight;
        // Pull back at the end to show the whole tower
        const isOver = this.endTimer > 0;
        const distance = isOver ? 13 + height * 0.9 : 13;
        const focusY = isOver ? height / 2 : height + 1.4;
        const target = new THREE.Vector3(distance * 0.75, focusY + distance * 0.42, distance * 0.75);

        const follow = snap ? 1 : 1 - Math.exp(-3.5 * deltaTime);
        this.focusY = THREE.MathUtils.lerp(this.focusY ?? focusY, focusY, follow);
        camera.position.lerp(target, follow);
        camera.lookAt(0, this.focusY, 0);

        this.sun.position.set(7, height + 16, -5);
        this.sun.target.position.set(0, height, 0);
    }

    showStats() {
        this.hud.setStats([
            ['Score', this.score],
            ['Height', this.stack.length - 1],
            ['Perfect streak', this.streak]
        ]);
    }

    dispose() {
        this.isDisposed = true;
        this.forest.forEach(disposeInstances);
        this.sparks.dispose();
        this.halo.material.dispose();
        this.sun.dispose();
        this.braces.dispose();
        this.scene.traverse((child) => {
            if (child.isMesh) {
                child.geometry.dispose();
                child.material.dispose();
            }
        });
        this.edgeGeometry.dispose();
        this.edgeMaterial.dispose();
        this.crateTexture.dispose();
    }
}
