// Flat (x/z) collision: everything solid is a circle or a rotated box, inside one circular boundary.
export default class CollisionWorld {
    constructor(boundaryRadius) {
        this.boundaryRadius = boundaryRadius;
        this.colliders = [];
        this.zones = [];
    }

    // Somewhere the player can go but nothing should be placed, like the pond
    addZone({ x, z, radius }) {
        this.zones.push({ x, z, radius });
    }

    // height: something jumping higher than this passes over it. tall: also stops the camera. tag: lets a game remove its own colliders. playerOnly: ignored by sheep.
    addCircle({ x, z, radius, height = 1, tall = false, tag = 'world', playerOnly = false }) {
        this.colliders.push({ type: 'circle', x, z, radius, height: tall ? Infinity : height, tall, tag, playerOnly });
    }

    addBox({ x, z, halfX, halfZ, rotation = 0, height = 1, tall = false, tag = 'world', playerOnly = false }) {
        this.colliders.push({
            type: 'box', x, z, halfX, halfZ, rotation, height: tall ? Infinity : height, tall, tag, playerOnly,
            cos: Math.cos(rotation), sin: Math.sin(rotation)
        });
    }

    removeByTag(tag) {
        this.colliders = this.colliders.filter((collider) => collider.tag !== tag);
    }

    // Pushes position out of everything solid, so movement slides along walls.
    // Returns true when the world boundary stopped it.
    // altitude: how far above the ground it is
    resolve(position, radius, { isPlayer = true, altitude = 0 } = {}) {
        for (let pass = 0; pass < 2; pass++) {
            for (const collider of this.colliders) {
                if ((isPlayer || !collider.playerOnly) && altitude < collider.height) {
                    this.pushOut(collider, position, radius);
                }
            }
        }

        const distance = Math.hypot(position.x, position.z);
        const limit = this.boundaryRadius - radius;
        if (distance <= limit) {
            return false;
        }
        position.x *= limit / distance;
        position.z *= limit / distance;
        return true;
    }

    pushOut(collider, position, radius) {
        const dx = position.x - collider.x;
        const dz = position.z - collider.z;

        if (collider.type === 'circle') {
            const distance = Math.hypot(dx, dz);
            const minimum = collider.radius + radius;
            if (distance >= minimum) {
                return;
            }
            const nx = distance > 1e-5 ? dx / distance : 1;
            const nz = distance > 1e-5 ? dz / distance : 0;
            position.x = collider.x + nx * minimum;
            position.z = collider.z + nz * minimum;
            return;
        }

        const { cos, sin, halfX, halfZ } = collider;
        const localX = dx * cos - dz * sin;
        const localZ = dx * sin + dz * cos;
        const nearX = Math.max(-halfX, Math.min(halfX, localX));
        const nearZ = Math.max(-halfZ, Math.min(halfZ, localZ));
        let outX = localX - nearX;
        let outZ = localZ - nearZ;
        const distance = Math.hypot(outX, outZ);
        if (distance >= radius) {
            return;
        }

        let targetX;
        let targetZ;
        if (distance > 1e-5) {
            targetX = nearX + (outX / distance) * radius;
            targetZ = nearZ + (outZ / distance) * radius;
        } else if (halfX - Math.abs(localX) < halfZ - Math.abs(localZ)) {
            targetX = (localX < 0 ? -1 : 1) * (halfX + radius);
            targetZ = localZ;
        } else {
            targetX = localX;
            targetZ = (localZ < 0 ? -1 : 1) * (halfZ + radius);
        }
        position.x = collider.x + targetX * cos + targetZ * sin;
        position.z = collider.z - targetX * sin + targetZ * cos;
    }

    isFree(x, z, radius, { tallOnly = false } = {}) {
        if (!tallOnly && Math.hypot(x, z) > this.boundaryRadius - radius) {
            return false;
        }
        if (!tallOnly && this.zones.some((zone) => Math.hypot(x - zone.x, z - zone.z) < zone.radius + radius)) {
            return false;
        }
        return this.colliders.every((collider) => {
            if (tallOnly && !collider.tall) {
                return true;
            }
            const probe = { x, z };
            this.pushOut(collider, probe, radius);
            return probe.x === x && probe.z === z;
        });
    }

    // How far (0..1) something can travel from a to b before a tall collider blocks it.
    clearFraction(ax, az, bx, bz, radius = 0.25) {
        const steps = 8;
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            if (!this.isFree(ax + (bx - ax) * t, az + (bz - az) * t, radius, { tallOnly: true })) {
                return (i - 1) / steps;
            }
        }
        return 1;
    }
}
