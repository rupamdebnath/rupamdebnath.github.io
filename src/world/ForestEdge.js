import * as THREE from 'three';
import { loadProps, createInstances, disposeInstances, seededRandom } from './props.js';

const TREES = ['Pinetree1', 'Pinetree2', 'Pinetree3', 'Pinetree4', 'Thintree1', 'Thintree2'];
const FENCE_LENGTH = 1.9;
const GROUND_Y = -0.1;

// The visible edge of the world: a fence at the boundary and thick forest behind it.
export default class ForestEdge {
    constructor(scene, boundaryRadius, floor, pond) {
        this.scene = scene;
        this.radius = boundaryRadius;
        this.groups = [];
        this.createOuterGround(floor, pond);
        this.ready = this.plant();
    }

    // Continues the grass past the faded rim of the floor so there is no hole in the world.
    createOuterGround(floor, pond) {
        const shape = new THREE.Shape().absarc(0, 0, 110, 0, Math.PI * 2);
        // It lies just under the floor, so it needs a hole where the pond goes deeper.
        shape.holes.push(new THREE.Path().absarc(pond.x, -pond.z, pond.radius * 1.3, 0, Math.PI * 2));
        const geometry = new THREE.ShapeGeometry(shape, 48);
        const { position, uv } = geometry.attributes;
        const { width } = floor.geometry.parameters;
        for (let i = 0; i < uv.count; i++) {
            uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / width + 0.5);
        }

        // Lambert, because the low sun would put a bright glare on a shiny material out here.
        this.ground = new THREE.Mesh(
            geometry,
            new THREE.MeshLambertMaterial({ map: floor.material.map, color: '#8fa083' })
        );
        this.ground.rotation.x = -Math.PI / 2;
        this.ground.position.y = -0.3;
        this.scene.add(this.ground);
    }

    async plant() {
        const models = await loadProps([...TREES, 'Fence1']);
        const random = seededRandom(42);

        const fenceRadius = this.radius + 0.6;
        const fenceCount = Math.floor((Math.PI * 2 * fenceRadius) / FENCE_LENGTH);
        const fences = Array.from({ length: fenceCount }, (_, i) => {
            const angle = (i / fenceCount) * Math.PI * 2;
            return {
                x: Math.sin(angle) * fenceRadius,
                y: GROUND_Y - random() * 0.12,
                z: Math.cos(angle) * fenceRadius,
                rotation: angle + (random() - 0.5) * 0.08
            };
        });
        this.add(createInstances(models.Fence1, fences));

        const placements = Object.fromEntries(TREES.map((name) => [name, []]));
        [[7, 42], [12, 48], [20, 54]].forEach(([offset, count]) => {
            for (let i = 0; i < count; i++) {
                const angle = ((i + random() * 0.7) / count) * Math.PI * 2;
                const distance = this.radius + offset + random() * 3;
                const name = TREES[Math.floor(random() * TREES.length)];
                placements[name].push({
                    x: Math.sin(angle) * distance,
                    y: -0.3,
                    z: Math.cos(angle) * distance,
                    rotation: random() * Math.PI * 2,
                    scale: 0.85 + random() * 0.5
                });
            }
        });
        TREES.forEach((name) => this.add(createInstances(models[name], placements[name])));
    }

    add(group) {
        this.groups.push(group);
        this.scene.add(group);
    }

    dispose() {
        this.groups.forEach(disposeInstances);
        this.ground.removeFromParent();
        this.ground.geometry.dispose();
        this.ground.material.dispose();
    }
}
