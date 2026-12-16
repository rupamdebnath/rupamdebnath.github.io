import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { colored } from './lowpoly.js';

const PLACES = [
    { x: -4.6, z: 16.2, size: 1 }, { x: -6.3, z: 17.8, size: 1.25 }, { x: -4.3, z: 18.6, size: 0.85 }
];
const CAP_RADIUS = 0.72;
const CAP_TOP = 0.78;
const BOUNCE_SPEED = 9.5;

function createMushroomGeometry() {
    const cap = new THREE.SphereGeometry(CAP_RADIUS, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.58, 1).translate(0, 0.36, 0);
    const parts = [
        colored(new THREE.CylinderGeometry(0.2, 0.28, 0.42, 10).translate(0, 0.21, 0), '#efe3cc'),
        colored(new THREE.CylinderGeometry(CAP_RADIUS, CAP_RADIUS * 0.4, 0.08, 18).translate(0, 0.33, 0), '#e4d2b4'),
        colored(cap, '#d8402f')
    ];
    [[0, 0], [0.75, 0.4], [0.75, 1.9], [0.75, 3.2], [0.75, 4.6], [1.2, 1.1], [1.2, 2.6], [1.2, 4], [1.2, 5.5]].forEach(([lean, turn]) => {
        const spot = new THREE.SphereGeometry(0.1, 7, 5).translate(
            Math.sin(lean) * Math.sin(turn) * CAP_RADIUS * 0.97,
            0.36 + Math.cos(lean) * CAP_RADIUS * 0.58 - 0.035,
            Math.sin(lean) * Math.cos(turn) * CAP_RADIUS * 0.97
        );
        parts.push(colored(spot, '#fff6e8'));
    });
    return mergeGeometries(parts);
}

// Trampolines: walk into one or land on it.
export default class Mushrooms {
    constructor(scene, terrain, { onBounce = () => {} } = {}) {
        this.onBounce = onBounce;
        this.geometry = createMushroomGeometry();
        this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
        this.mushrooms = PLACES.map(({ x, z, size }) => {
            const mesh = new THREE.Mesh(this.geometry, this.material);
            mesh.position.set(x, terrain.landHeight - 0.02, z);
            mesh.rotation.y = x;
            mesh.scale.setScalar(size);
            mesh.castShadow = mesh.receiveShadow = true;
            scene.add(mesh);
            return { mesh, x, z, size, squash: 0, squashSpeed: 0 };
        });
    }

    update(deltaTime, player) {
        const { x, y, z } = player.position;
        this.mushrooms.forEach((mushroom) => {
            const { mesh, size } = mushroom;
            const isOver = Math.hypot(mushroom.x - x, mushroom.z - z) < CAP_RADIUS * size + 0.1;
            if (isOver && y < CAP_TOP * size && player.verticalSpeed <= 0 && player.jump(BOUNCE_SPEED * Math.sqrt(size))) {
                player.position.y = Math.max(y, CAP_TOP * size * 0.8);
                mushroom.squashSpeed = -7;
                this.onBounce();
            }
            // A damped spring makes the cap wobble
            mushroom.squashSpeed += (-mushroom.squash * 180 - mushroom.squashSpeed * 7) * deltaTime;
            mushroom.squash += mushroom.squashSpeed * deltaTime;
            mesh.scale.set(size * (1 - mushroom.squash * 0.5), size * (1 + mushroom.squash), size * (1 - mushroom.squash * 0.5));
        });
    }

    dispose() {
        this.mushrooms.forEach(({ mesh }) => mesh.removeFromParent());
        this.geometry.dispose();
        this.material.dispose();
    }
}
