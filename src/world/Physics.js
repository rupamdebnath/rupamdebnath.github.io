import * as THREE from 'three';

const STEP = 1 / 60;
const MAX_STEPS = 4; // after a slow frame the toys fall behind instead of the page freezing
const GROUND_SIZE = 80;
const GROUND_CELLS = 100;
const FOX = { radius: 0.3, halfLength: 0.28, centerY: 0.42 };
const BUOYANCY = 1.9; // floats with about half of it under water
const WATER_DRAG = 1.6;

/*
A small wrapper around Rapier, the engine behind three.js's own RapierPhysics addon. The addon downloads Rapier
from a CDN and runs on its own timer; this ships with the site and pauses together with the game.
Rapier is about 1.6 MB, so it is only loaded once the forest is already on screen.
*/
export default class Physics {
    static async create(options) {
        const RAPIER = await import('@dimforge/rapier3d-compat');
        await RAPIER.init();
        return new Physics(RAPIER, options);
    }

    constructor(RAPIER, { terrain, collision, pond }) {
        this.RAPIER = RAPIER;
        this.terrain = terrain;
        this.pond = pond;
        this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
        this.world.timestep = STEP;
        this.fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
        this.items = [];
        this.time = 0;

        this.createGround();
        this.createWalls(collision);
        this.createFox();
    }

    createGround() {
        const points = GROUND_CELLS + 1;
        const heights = new Float32Array(points * points);
        for (let column = 0; column < points; column++) {
            for (let row = 0; row < points; row++) {
                const x = (column / GROUND_CELLS - 0.5) * GROUND_SIZE;
                const z = (row / GROUND_CELLS - 0.5) * GROUND_SIZE;
                heights[column * points + row] = this.terrain.heightAt(x, z);
            }
        }
        const scale = { x: GROUND_SIZE, y: 1, z: GROUND_SIZE };
        this.world.createCollider(
            this.RAPIER.ColliderDesc.heightfield(GROUND_CELLS, GROUND_CELLS, heights, scale).setFriction(0.9),
            this.fixed
        );
    }

    // Everything that stops the fox also stops the toys.
    createWalls({ colliders, boundaryRadius }) {
        colliders.forEach((collider) => {
            const half = Math.min(collider.height, 5) / 2;
            const shape = collider.type === 'circle'
                ? this.RAPIER.ColliderDesc.cylinder(half, collider.radius)
                : this.RAPIER.ColliderDesc.cuboid(collider.halfX, half, collider.halfZ);
            this.addFixed(shape, collider.x, half - 0.1, collider.z, collider.rotation || 0);
        });

        const sides = 64;
        const halfWidth = Math.tan(Math.PI / sides) * (boundaryRadius + 0.5) + 0.1;
        for (let i = 0; i < sides; i++) {
            const angle = (i / sides) * Math.PI * 2;
            const distance = boundaryRadius + 0.5;
            this.addFixed(
                this.RAPIER.ColliderDesc.cuboid(halfWidth, 6, 0.3),
                Math.sin(angle) * distance, 5, Math.cos(angle) * distance, angle
            );
        }
    }

    addFixed(shape, x, y, z, rotationY = 0) {
        const { x: qx, y: qy, z: qz, w } = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY);
        shape.setTranslation(x, y, z).setRotation({ x: qx, y: qy, z: qz, w });
        return this.world.createCollider(shape, this.fixed);
    }

    createFox() {
        this.fox = this.world.createRigidBody(this.RAPIER.RigidBodyDesc.kinematicPositionBased());
        // Rapier capsules stand upright; this one lies along the body.
        const lying = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
        this.world.createCollider(
            this.RAPIER.ColliderDesc.capsule(FOX.halfLength, FOX.radius).setRotation(lying).setFriction(0.4),
            this.fox
        );
        this.foxAt = null;
    }

    moveFox(model) {
        const { x, y, z } = model.position;
        const target = { x, y: y + FOX.centerY, z };
        const jump = this.foxAt ? Math.hypot(x - this.foxAt.x, z - this.foxAt.z) : Infinity;
        this.foxAt = { x, z };
        if (jump > 1.5) {
            this.fox.setTranslation(target, true); // a teleport must not hit like a cannonball
        } else {
            this.fox.setNextKinematicTranslation(target);
        }
        this.fox.setNextKinematicRotation(model.quaternion);
    }

    /*
    object: the mesh or group that follows the body, starting where it stands now.
    floatRadius: half its height in water; leave it out for things that never get wet.
    */
    add(object, shape, {
        mass = 1, bounce = 0.2, friction = 0.6, drag = 0.1, spinDrag = 0.4, floatRadius = 0, isFast = false
    } = {}) {
        const { x, y, z } = object.position;
        const body = this.world.createRigidBody(
            this.RAPIER.RigidBodyDesc.dynamic()
                .setTranslation(x, y, z)
                .setRotation(object.quaternion)
                .setLinearDamping(drag)
                .setAngularDamping(spinDrag)
                .setCcdEnabled(isFast)
        );
        this.world.createCollider(shape.setMass(mass).setRestitution(bounce).setFriction(friction), body);
        const item = {
            object, body, floatRadius, isWet: false, rippleTimer: 0,
            home: { position: object.position.clone(), rotation: object.quaternion.clone() },
            from: object.position.clone(),
            fromRotation: object.quaternion.clone()
        };
        this.items.push(item);
        return item;
    }

    reset(item, position = item.home.position) {
        item.body.setTranslation(position, true);
        item.body.setRotation(item.home.rotation, true);
        item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        item.from.copy(position);
        item.fromRotation.copy(item.home.rotation);
        item.isWet = false;
    }

    update(deltaTime, foxModel) {
        this.time = Math.min(this.time + deltaTime, STEP * MAX_STEPS);
        while (this.time >= STEP) {
            this.time -= STEP;
            this.items.forEach((item) => {
                item.from.copy(item.body.translation());
                item.fromRotation.copy(item.body.rotation());
                if (item.floatRadius) {
                    this.float(item);
                }
            });
            this.moveFox(foxModel);
            this.world.step();
        }

        // Screens rarely refresh at exactly 60 Hz, so draw between the last two steps.
        const blend = this.time / STEP;
        this.items.forEach(({ object, body, from, fromRotation }) => {
            object.position.copy(from).lerp(body.translation(), blend);
            object.quaternion.copy(fromRotation).slerp(new THREE.Quaternion().copy(body.rotation()), blend);
        });
    }

    float(item) {
        const { body, floatRadius } = item;
        const { x, y, z } = body.translation();
        const level = this.terrain.waterLevel;
        const isOverWater = y - floatRadius < level && this.pond.contains(x, z);
        if (!isOverWater) {
            item.isWet = false;
            return;
        }

        const submerged = THREE.MathUtils.clamp((level - (y - floatRadius)) / (floatRadius * 2), 0, 1);
        const velocity = body.linvel();
        const speed = Math.hypot(velocity.x, velocity.z);
        const drag = 1 - WATER_DRAG * submerged * STEP;
        const lift = 9.81 * BUOYANCY * submerged * STEP;
        body.setLinvel({
            x: velocity.x * drag,
            y: (velocity.y + lift) * (1 - 4 * submerged * STEP),
            z: velocity.z * drag
        }, true);
        const spin = body.angvel();
        body.setAngvel({ x: spin.x * drag, y: spin.y * drag, z: spin.z * drag }, true);

        if (!item.isWet && velocity.y < -1) {
            this.pond.splash(x, z, Math.min(1, -velocity.y / 6));
            this.onSplash?.(Math.min(1, -velocity.y / 6));
        }
        item.isWet = true;
        item.rippleTimer -= STEP;
        if (speed > 0.35 && item.rippleTimer <= 0) {
            item.rippleTimer = 0.4;
            this.pond.ripple(x, z, Math.min(0.5, speed * 0.2));
        }
    }

    dispose() {
        this.world.free();
        this.items = [];
    }
}
