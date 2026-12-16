import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { Sparks } from '../games/effects.js';
import { seededRandom } from './props.js';

const MAX_RIPPLES = 16;
const RIPPLE_SECONDS = 2.6;
const ENTRY_HALF_ANGLE = 1; // no rocks or reeds on the side that faces the start

// Seamless wave normals made from a few random sine waves, so there is no texture to download.
function createWaveNormals(size = 256) {
    const random = seededRandom(7);
    const waves = Array.from({ length: 26 }, () => {
        const x = Math.round((random() - 0.5) * 26);
        const y = Math.round((random() - 0.5) * 26);
        return { x, y, phase: random() * Math.PI * 2, height: 1 / (3 + Math.hypot(x, y)) };
    });
    const data = new Uint8Array(size * size * 4);
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            let slopeX = 0;
            let slopeY = 0;
            waves.forEach(({ x, y, phase, height }) => {
                const slope = Math.cos(((x * column + y * row) / size) * Math.PI * 2 + phase) * height;
                slopeX += slope * x;
                slopeY += slope * y;
            });
            const normal = new THREE.Vector3(-slopeX * 0.12, -slopeY * 0.12, 1).normalize();
            data.set([normal.x * 127 + 128, normal.y * 127 + 128, normal.z * 127 + 128, 255], (row * size + column) * 4);
        }
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

/*
The pond: three.js's reflecting Water, extended with
  - rings that spread from anything touching the surface: ripple(x, z, strength)
  - water that turns clear and gets a light rim towards the bank
*/
export default class Pond {
    constructor(scene, terrain, collision) {
        this.scene = scene;
        this.terrain = terrain;
        this.nextRipple = 0;
        this.ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, RIPPLE_SECONDS, 0));
        this.group = new THREE.Group();
        scene.add(this.group);

        this.createWater();
        this.createBank(collision);
        this.createLilyPads();
        this.spray = new Sparks(scene, 160, { size: 0.22, additive: false });
    }

    createWater() {
        const { x, z, radius } = this.terrain.pond;
        const geometry = new THREE.RingGeometry(0.01, radius * 1.22, 72, 28);
        const positions = geometry.attributes.position;
        const depths = new Float32Array(positions.count);
        for (let i = 0; i < positions.count; i++) {
            depths[i] = this.terrain.waterDepthAt(x + positions.getX(i), z - positions.getY(i));
        }
        geometry.setAttribute('depth', new THREE.BufferAttribute(depths, 1));

        this.water = new Water(geometry, {
            textureWidth: 512,
            textureHeight: 512,
            waterNormals: createWaveNormals(),
            sunDirection: new THREE.Vector3(-110, 18, 0).normalize(),
            sunColor: '#ffe2bd',
            waterColor: '#12504f',
            distortionScale: 1.3,
            fog: true
        });
        this.water.rotation.x = -Math.PI / 2;
        this.water.position.set(x, this.terrain.waterLevel, z);

        const { material } = this.water;
        material.transparent = true;
        material.uniforms.size.value = 7;
        material.uniforms.ripples = { value: this.ripples };
        const replace = (key, search, text) => {
            if (!material[key].includes(search)) {
                throw new Error(`three.js changed its Water shader: "${search}" is gone`);
            }
            material[key] = material[key].replace(search, text);
        };
        replace('vertexShader', 'varying vec4 mirrorCoord;', 'attribute float depth;\nvarying float vDepth;\nvarying vec4 mirrorCoord;');
        replace('vertexShader', 'void main() {', 'void main() {\nvDepth = depth;');
        replace('fragmentShader', 'varying vec4 mirrorCoord;', `
            uniform vec4 ripples[${MAX_RIPPLES}]; // x, z, age, strength
            varying float vDepth;
            varying vec4 mirrorCoord;

            vec2 rippleSlope( vec2 point ) {
                vec2 slope = vec2( 0.0 );
                for ( int i = 0; i < ${MAX_RIPPLES}; i ++ ) {
                    vec4 ripple = ripples[ i ];
                    vec2 offset = point - ripple.xy;
                    float range = length( offset );
                    float front = range - ripple.z * 1.7;
                    float fade = 1.0 - ripple.z / ${RIPPLE_SECONDS.toFixed(1)};
                    float ring = sin( front * 11.0 ) * exp( - front * front * 5.0 );
                    slope += ( offset / max( range, 0.05 ) ) * ring * max( fade, 0.0 ) * ripple.w;
                }
                return slope;
            }
        `);
        replace(
            'fragmentShader',
            'vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );',
            `vec2 ringSlope = rippleSlope( worldPosition.xz );
            vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) + vec3( ringSlope.x, 0.0, ringSlope.y ) );`
        );
        replace(
            'fragmentShader',
            'gl_FragColor = vec4( outgoingLight, alpha );',
            `float crest = smoothstep( 0.25, 0.8, length( ringSlope ) );
            float rim = 1.0 - smoothstep( 0.0, 0.1, vDepth + noise.x * 0.04 );
            outgoingLight += vec3( 0.75, 0.85, 0.85 ) * ( crest * 0.22 + rim * 0.2 );
            gl_FragColor = vec4( outgoingLight, mix( 0.45, 0.93, smoothstep( 0.05, 0.8, vDepth ) ) );`
        );
        this.group.add(this.water);
    }

    createBank(collision) {
        const { x, z } = this.terrain.pond;
        const random = seededRandom(19);
        const matrix = new THREE.Object3D();
        const onEntrySide = (angle) => Math.abs(Math.atan2(Math.sin(angle - Math.PI), Math.cos(angle - Math.PI))) < ENTRY_HALF_ANGLE;

        const angles = Array.from({ length: 26 }, (_, i) => ((i + random() * 0.6) / 26) * Math.PI * 2)
            .filter((angle) => !onEntrySide(angle));
        const rocks = new THREE.InstancedMesh(
            new THREE.DodecahedronGeometry(1, 0),
            new THREE.MeshStandardMaterial({ color: '#747c80', flatShading: true, roughness: 1 }),
            angles.length
        );
        angles.forEach((angle, i) => {
            const distance = this.terrain.shoreRadius(angle) * (1.02 + random() * 0.08);
            const size = 0.22 + random() * 0.38;
            matrix.position.set(x + Math.sin(angle) * distance, -0.15, z + Math.cos(angle) * distance);
            matrix.rotation.set(random() * 3, random() * 3, random() * 3);
            matrix.scale.set(size * 1.2, size * 0.85, size);
            matrix.updateMatrix();
            rocks.setMatrixAt(i, matrix.matrix);
            collision.addCircle({ x: matrix.position.x, z: matrix.position.z, radius: size * 0.9, height: size * 0.7 });
        });
        rocks.castShadow = rocks.receiveShadow = true;

        const reedSpots = angles.filter((_, i) => i % 3 === 0).flatMap((angle) => Array.from({ length: 9 }, () => ({
            angle: angle + (random() - 0.5) * 0.34,
            reach: 0.86 + random() * 0.1,
            height: 0.8 + random() * 0.9,
            lean: (random() - 0.5) * 0.25
        })));
        const reeds = new THREE.InstancedMesh(
            new THREE.ConeGeometry(0.035, 1, 4).translate(0, 0.5, 0),
            new THREE.MeshStandardMaterial({ color: '#6f9a45', flatShading: true, roughness: 1 }),
            reedSpots.length
        );
        reedSpots.forEach(({ angle, reach, height, lean }, i) => {
            const distance = this.terrain.shoreRadius(angle) * reach;
            matrix.position.set(x + Math.sin(angle) * distance, 0, z + Math.cos(angle) * distance);
            matrix.position.y = this.terrain.heightAt(matrix.position.x, matrix.position.z);
            matrix.rotation.set(lean, random() * 3, lean);
            matrix.scale.set(1, height, 1);
            matrix.updateMatrix();
            reeds.setMatrixAt(i, matrix.matrix);
        });
        reeds.castShadow = true;
        this.group.add(rocks, reeds);
    }

    createLilyPads() {
        const random = seededRandom(5);
        const { x, z } = this.terrain.pond;
        this.pads = Array.from({ length: 11 }, (_, i) => {
            const angle = -0.9 + (i % 4) * 0.62 + random() * 0.3;
            const distance = this.terrain.shoreRadius(angle) * (0.5 + random() * 0.28);
            return {
                x: x + Math.sin(angle) * distance,
                z: z + Math.cos(angle) * distance,
                size: 0.25 + random() * 0.25,
                turn: random() * 6,
                pushX: 0,
                pushZ: 0
            };
        });
        this.padMesh = new THREE.InstancedMesh(
            new THREE.CircleGeometry(1, 18, 0.25, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2),
            new THREE.MeshStandardMaterial({ color: '#4f8a3c', roughness: 0.8, side: THREE.DoubleSide }),
            this.pads.length
        );
        this.padMesh.renderOrder = 2; // after the water it floats on
        this.padMatrix = new THREE.Object3D();
        this.group.add(this.padMesh);
    }

    contains(x, z) {
        return this.terrain.waterDepthAt(x, z) > 0;
    }

    ripple(x, z, strength = 0.6) {
        this.ripples[this.nextRipple].set(x, z, 0, strength);
        this.nextRipple = (this.nextRipple + 1) % MAX_RIPPLES;
    }

    splash(x, z, strength = 1) {
        this.ripple(x, z, 0.6 + strength * 0.5);
        this.spray.burst({ x, y: this.terrain.waterLevel + 0.05, z }, '#d9f2f5', Math.round(10 + strength * 22), 1.4 + strength * 1.6);
    }

    update(deltaTime, player) {
        this.water.material.uniforms.time.value += deltaTime * 0.6;
        this.ripples.forEach((ripple) => {
            ripple.z = Math.min(RIPPLE_SECONDS, ripple.z + deltaTime);
        });
        this.spray.update(deltaTime);

        // Lily pads drift out of the player's way and back again
        this.pads.forEach((pad, i) => {
            const dx = pad.x + pad.pushX - player.x;
            const dz = pad.z + pad.pushZ - player.z;
            const distance = Math.hypot(dx, dz) || 1;
            const push = Math.max(0, 0.75 + pad.size - distance);
            pad.pushX = THREE.MathUtils.damp(pad.pushX + (dx / distance) * push * deltaTime * 8, 0, 0.5, deltaTime);
            pad.pushZ = THREE.MathUtils.damp(pad.pushZ + (dz / distance) * push * deltaTime * 8, 0, 0.5, deltaTime);
            const bob = Math.sin(this.water.material.uniforms.time.value * 2.4 + pad.turn);
            this.padMatrix.position.set(pad.x + pad.pushX, this.terrain.waterLevel + 0.025 + bob * 0.008, pad.z + pad.pushZ);
            this.padMatrix.rotation.set(bob * 0.03, pad.turn, 0);
            this.padMatrix.scale.setScalar(pad.size);
            this.padMatrix.updateMatrix();
            this.padMesh.setMatrixAt(i, this.padMatrix.matrix);
        });
        this.padMesh.instanceMatrix.needsUpdate = true;
    }

    dispose() {
        this.water.material.uniforms.normalSampler.value.dispose();
        this.water.material.uniforms.mirrorSampler.value.dispose();
        this.group.traverse((child) => {
            child.geometry?.dispose();
            child.material?.dispose();
        });
        this.group.removeFromParent();
        this.spray.dispose();
    }
}
