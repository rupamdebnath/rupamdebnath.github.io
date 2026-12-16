import * as THREE from 'three';

const LAND_HEIGHT = -0.05;
const POND = { x: 2, z: 27, radius: 6, depth: 1.5 };
const WATER_LEVEL = -0.3;

// The one place that knows how high the ground is. The floor mesh, the player and the physics all ask it.
export default class Terrain {
    constructor(floor) {
        this.landHeight = LAND_HEIGHT;
        this.waterLevel = WATER_LEVEL;
        this.pond = POND;
        this.digPond(floor);
    }

    // The bank is not a perfect circle: its distance from the centre changes with the direction.
    shoreRadius(angle) {
        return POND.radius * (1 + 0.1 * Math.sin(angle * 2 + 1) + 0.07 * Math.sin(angle * 3 + 0.4));
    }

    heightAt(x, z) {
        const dx = x - POND.x;
        const dz = z - POND.z;
        const distance = Math.hypot(dx, dz);
        if (distance > POND.radius * 1.3) {
            return LAND_HEIGHT;
        }
        const fraction = distance / this.shoreRadius(Math.atan2(dx, dz));
        return LAND_HEIGHT - POND.depth * (1 - THREE.MathUtils.smoothstep(fraction, 0.35, 1.08));
    }

    // Zero or less means dry land.
    waterDepthAt(x, z) {
        return WATER_LEVEL - this.heightAt(x, z);
    }

    // The floor lies on its back, so its local z points up and its local y points to -z.
    digPond(floor) {
        const { geometry } = floor;
        const positions = geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
            positions.setZ(i, this.heightAt(positions.getX(i), -positions.getY(i)) - LAND_HEIGHT);
        }
        positions.needsUpdate = true;
        geometry.computeVertexNormals();
    }
}
