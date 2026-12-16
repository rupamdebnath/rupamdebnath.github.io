import * as THREE from 'three';

// Soft round glow used for fireflies, orbs, portals and the moon.
let glowTexture = null;

export function getGlowTexture() {
    if (!glowTexture) {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d');
        const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        gradient.addColorStop(0, 'rgba(255,255,255,1)');
        gradient.addColorStop(0.18, 'rgba(255,255,255,0.85)');
        gradient.addColorStop(0.45, 'rgba(255,255,255,0.22)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
        glowTexture = new THREE.CanvasTexture(canvas);
        glowTexture.colorSpace = THREE.SRGBColorSpace;
    }
    return glowTexture;
}

export function createGlow(color, size) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowTexture(), color, transparent: true, depthWrite: false, fog: false,
        blending: THREE.AdditiveBlending
    }));
    sprite.scale.setScalar(size);
    return sprite;
}

// A pool of sparks: burst(position, color) throws a handful that fade out.
export class Sparks {
    constructor(scene, count = 120, { size = 0.35, additive = true } = {}) {
        this.scene = scene;
        this.count = count;
        this.next = 0;
        this.life = new Float32Array(count);
        this.velocity = new Float32Array(count * 3);
        this.baseColor = new Float32Array(count * 3);
        this.geometry = new THREE.BufferGeometry();
        this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        this.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        this.points = new THREE.Points(this.geometry, new THREE.PointsMaterial({
            map: getGlowTexture(), size, vertexColors: true, transparent: true, depthWrite: false,
            blending: THREE.AdditiveBlending, opacity: additive ? 1 : 0.6, fog: false
        }));
        this.points.frustumCulled = false;
        scene.add(this.points);
    }

    burst(position, color, amount = 12, speed = 2.5) {
        const tint = new THREE.Color(color);
        const positions = this.geometry.attributes.position.array;
        for (let n = 0; n < amount; n++) {
            const i = this.next;
            this.next = (this.next + 1) % this.count;
            const angle = Math.random() * Math.PI * 2;
            const spread = speed * (0.4 + Math.random() * 0.6);
            this.life[i] = 1;
            this.velocity.set([Math.cos(angle) * spread, 1 + Math.random() * speed, Math.sin(angle) * spread], i * 3);
            this.baseColor.set([tint.r, tint.g, tint.b], i * 3);
            positions.set([position.x, position.y, position.z], i * 3);
        }
    }

    update(deltaTime) {
        const positions = this.geometry.attributes.position.array;
        const colors = this.geometry.attributes.color.array;
        for (let i = 0; i < this.count; i++) {
            this.life[i] = Math.max(0, this.life[i] - deltaTime * 1.6);
            this.velocity[i * 3 + 1] -= 6 * deltaTime;
            for (let axis = 0; axis < 3; axis++) {
                positions[i * 3 + axis] += this.velocity[i * 3 + axis] * deltaTime;
                colors[i * 3 + axis] = this.baseColor[i * 3 + axis] * this.life[i];
            }
        }
        this.geometry.attributes.position.needsUpdate = true;
        this.geometry.attributes.color.needsUpdate = true;
    }

    dispose() {
        this.scene.remove(this.points);
        this.geometry.dispose();
        this.points.material.dispose();
    }
}

export const formatTime = (seconds) => {
    const whole = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
