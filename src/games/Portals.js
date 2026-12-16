import * as THREE from 'three';
import { createGlow } from './effects.js';

const PLACES = {
    fireflies: { x: -6.2, z: 8, rotation: 0.5 },
    trail: { x: 7.4, z: 7.2, rotation: -0.6 },
    crane: { x: -6.5, z: 21, rotation: 2.6 },
    shepherd: { x: 0, z: -9, rotation: Math.PI }
};

function createLabel(text, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    context.font = '600 56px system-ui, "Segoe UI", sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 10;
    context.lineJoin = 'round';
    context.strokeStyle = 'rgba(6, 12, 18, 0.9)';
    context.strokeText(text, 256, 48);
    context.fillStyle = color;
    context.fillText(text, 256, 48);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }));
    label.scale.set(3.2, 0.6, 1);
    return label;
}

// One glowing ring per game, standing in the forest.
export default class Portals {
    constructor(scene, games) {
        this.group = new THREE.Group();
        scene.add(this.group);

        const ringGeometry = new THREE.TorusGeometry(1, 0.09, 10, 48);
        const stoneGeometry = new THREE.DodecahedronGeometry(0.26, 0);
        const stoneMaterial = new THREE.MeshStandardMaterial({ color: '#66707a', flatShading: true, roughness: 1 });

        this.portals = games.map(({ info }, index) => {
            const { x, z, rotation } = PLACES[info.id];
            const portal = new THREE.Group();
            portal.position.set(x, -0.1, z);
            portal.rotation.y = rotation;

            const ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({ color: info.color }));
            ring.position.y = 1.2;
            const glow = createGlow(info.color, 3.4);
            glow.position.y = 1.2;
            glow.material.opacity = 0.4;
            const label = createLabel(info.title, '#ffffff');
            label.position.y = 2.65;
            portal.add(ring, glow, label);

            [-0.75, -0.35, 0.1, 0.5, 0.85].forEach((offset, i) => {
                const stone = new THREE.Mesh(stoneGeometry, stoneMaterial);
                stone.position.set(offset, 0.08, i % 2 ? 0.16 : -0.14);
                stone.rotation.set(i, i * 2, 0);
                stone.castShadow = stone.receiveShadow = true;
                portal.add(stone);
            });

            this.group.add(portal);
            return { info, x, z, ring, glow, phase: index * 1.7 };
        });
    }

    set visible(value) {
        this.group.visible = value;
    }

    update(seconds) {
        this.portals.forEach(({ ring, glow, phase }) => {
            const pulse = Math.sin(seconds * 2 + phase);
            ring.scale.setScalar(1 + pulse * 0.03);
            glow.material.opacity = 0.38 + pulse * 0.1;
        });
    }
}
