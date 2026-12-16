import * as THREE from 'three';
import ModelHandler from './ModelHandler.js';
import FireHandler from './FireHandler.js';
import { getFootprint } from './world/props.js';

const GROUND_Y = -0.1;

// position: raw offset of the exported model. at: [x, z] of its base, snapped to the ground.
// tall: trees, which also keep the camera out of their trunk.
const PROPS = [
    { file: 'Fence1', position: [2, -2.2, 2.5] },
    { file: 'Fence2', position: [0, -3.5, 14] },
    { file: 'Campfire1', position: [4.3, -3, 6.5], fire: true },
    { file: 'Thintree1', position: [-20.5, 6, 4.8], tall: true },
    { file: 'Thintree2', position: [20.5, -17, 16], tall: true },
    { file: 'Pinetree1', position: [10.5, 6, 16], tall: true },
    { file: 'Pinetree2', position: [-25.5, 8, -16], tall: true },
    { file: 'Pinetree3', position: [25, 9, -16], tall: true },
    { file: 'Pinetree4', position: [42, 8.8, -20], tall: true },
    { file: 'TreeStump1', position: [5, 6.7, 5] },
    { file: 'TreeStump2', position: [-5, 6.6, 2] },
    { file: 'TreeStump3', position: [20, 9, -30], tall: true },
    { file: 'TreeStump4', position: [0, 12.8, -38], tall: true },
    { file: 'Log1', position: [10, 6.5, 3] },
    { file: 'Log2', at: [-10.8, 11.4] }, // beside the video screen at (-10, 15), not in front of it
    { file: 'Log3', at: [23, -22] },
    { file: 'Log4', at: [10.5, -30] },
    { file: 'Log5', at: [-25, -14] }
];

export default class PropsPlacement {
    constructor(scene, collision) {
        this.scene = scene;
        this.collision = collision;
        this.fireHandler = new FireHandler(scene);
        this.loadProps();
    }

    loadProps() {
        PROPS.forEach((prop) => {
            new ModelHandler(this.scene, `./models/props/${prop.file}.glb`, (model) => this.place(model, prop));
        });
    }

    place(model, { position, at, tall = false, fire = false }) {
        model.scale.setScalar(0.1);

        if (at) {
            const { min, max } = getFootprint(model);
            model.position.set(at[0] - (min.x + max.x) / 2, GROUND_Y - min.y, at[1] - (min.z + max.z) / 2);
        } else {
            model.position.set(...position);
        }

        const { min, max } = getFootprint(model);
        this.collision.addBox({
            x: (min.x + max.x) / 2,
            z: (min.z + max.z) / 2,
            halfX: (max.x - min.x) / 2,
            halfZ: (max.z - min.z) / 2,
            height: new THREE.Box3().setFromObject(model).max.y - GROUND_Y - 0.25,
            tall
        });

        if (fire) {
            this.fireHandler.attachToCampfire(model);
        }
    }

    update(elapsedTimeSeconds) {
        this.fireHandler.update(elapsedTimeSeconds);
    }

    dispose() {
        this.fireHandler.dispose();
    }
}
