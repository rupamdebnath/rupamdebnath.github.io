import * as THREE from 'three';

// Gives a geometry one colour per vertex, so parts of different colours can be merged into a single mesh.
export function colored(geometry, color) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const { count } = flat.attributes.position;
    const { r, g, b } = new THREE.Color(color);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        colors.set([r, g, b], i * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return flat;
}
