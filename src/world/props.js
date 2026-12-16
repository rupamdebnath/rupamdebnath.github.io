import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// The prop files keep the position they had in the Unity scene. loadProp() returns them scaled for this
// world, standing on y = 0 and centred on their trunk/base, so they can be placed by plain x/z.
const PROP_SCALE = 0.1;
const BASE_HEIGHT = 0.6;
const loader = new GLTFLoader();
const cache = new Map();

// Bounding box of the lowest part of a model: a tree's trunk rather than its canopy.
export function getFootprint(root, height = BASE_HEIGHT) {
    root.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(root, true);
    const footprint = new THREE.Box3();
    const vertex = new THREE.Vector3();
    root.traverse((child) => {
        if (!child.isMesh) {
            return;
        }
        const positions = child.geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
            vertex.fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld);
            if (vertex.y <= bounds.min.y + height) {
                footprint.expandByPoint(vertex);
            }
        }
    });
    return footprint;
}

export function loadProp(name) {
    if (!cache.has(name)) {
        cache.set(name, loader.loadAsync(`./models/props/${name}.glb`).then((gltf) => {
            const model = gltf.scene;
            model.scale.setScalar(PROP_SCALE);
            const footprint = getFootprint(model);
            const center = footprint.getCenter(new THREE.Vector3());
            model.position.set(-center.x, -footprint.min.y, -center.z);

            const root = new THREE.Group();
            root.name = name;
            root.add(model);
            root.traverse((child) => {
                child.castShadow = child.isMesh;
                child.receiveShadow = child.isMesh;
            });
            root.updateWorldMatrix(true, true);
            return root;
        }));
    }
    return cache.get(name);
}

export async function loadProps(names) {
    const templates = await Promise.all(names.map(loadProp));
    return Object.fromEntries(names.map((name, i) => [name, templates[i]]));
}

// placements: [{ x, y, z, rotation, scale }] -> one draw call per material, however many copies.
export function createInstances(template, placements, { castShadow = false } = {}) {
    const group = new THREE.Group();
    const placement = new THREE.Object3D();
    const matrix = new THREE.Matrix4();
    template.updateWorldMatrix(true, true);

    template.traverse((child) => {
        if (!child.isMesh) {
            return;
        }
        const instances = new THREE.InstancedMesh(child.geometry, child.material, placements.length);
        placements.forEach(({ x, y = 0, z, rotation = 0, scale = 1 }, i) => {
            placement.position.set(x, y, z);
            placement.rotation.set(0, rotation, 0);
            placement.scale.setScalar(scale);
            placement.updateMatrix();
            instances.setMatrixAt(i, matrix.multiplyMatrices(placement.matrix, child.matrixWorld));
        });
        instances.castShadow = castShadow;
        instances.receiveShadow = true;
        group.add(instances);
    });
    return group;
}

export function disposeInstances(group) {
    group.removeFromParent();
    group.traverse((child) => {
        if (child.isInstancedMesh) {
            child.dispose(); // geometry and materials belong to the cached template
        }
    });
}

// Small repeatable random generator so the forest looks the same on every visit.
export function seededRandom(seed) {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return state / 4294967296;
    };
}
