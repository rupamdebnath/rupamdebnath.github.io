import * as THREE from 'three';

const COUNT = 90;
const LIFETIME = 14;
const WET_STEPS = 24;

function createPawTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    [[32, 42, 13, 10], [14, 27, 5.5, 8], [26, 15, 5.5, 8.5], [39, 15, 5.5, 8.5], [51, 27, 5.5, 8]].forEach(([x, y, width, height]) => {
        context.beginPath();
        context.ellipse(x, y, width, height, 0, 0, Math.PI * 2);
        context.fill();
    });
    return new THREE.CanvasTexture(canvas);
}

// A fading trail behind the player, darker for a few steps after leaving the water.
export default class PawPrints {
    constructor(scene, terrain) {
        this.terrain = terrain;
        this.next = 0;
        this.side = 1;
        this.wetSteps = 0;
        this.ages = new Float32Array(COUNT).fill(LIFETIME);
        this.strengths = new Float32Array(COUNT);
        this.fade = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1);

        const geometry = new THREE.PlaneGeometry(0.17, 0.17).rotateX(-Math.PI / 2);
        geometry.setAttribute('fade', this.fade);
        const material = new THREE.MeshBasicMaterial({
            map: createPawTexture(), color: '#10150c', transparent: true, depthWrite: false
        });
        material.onBeforeCompile = (shader) => {
            shader.vertexShader = `attribute float fade;\nvarying float vFade;\n${shader.vertexShader}`
                .replace('void main() {', 'void main() {\nvFade = fade;');
            shader.fragmentShader = `varying float vFade;\n${shader.fragmentShader}`
                .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFade;');
        };
        this.mesh = new THREE.InstancedMesh(geometry, material, COUNT);
        this.mesh.frustumCulled = false;
        this.matrix = new THREE.Object3D();
        scene.add(this.mesh);
    }

    getWet() {
        this.wetSteps = WET_STEPS;
    }

    step(x, z, heading) {
        this.side *= -1;
        // One front and one back paw per stride
        [0.28, -0.22].forEach((along) => {
            const printX = x + Math.sin(heading) * along + Math.cos(heading) * this.side * 0.09;
            const printZ = z + Math.cos(heading) * along - Math.sin(heading) * this.side * 0.09;
            this.matrix.position.set(printX, this.terrain.heightAt(printX, printZ) + 0.012, printZ);
            this.matrix.rotation.y = heading + Math.PI;
            this.matrix.updateMatrix();
            this.mesh.setMatrixAt(this.next, this.matrix.matrix);
            this.ages[this.next] = 0;
            this.strengths[this.next] = this.wetSteps > 0 ? 0.75 : 0.42;
            this.next = (this.next + 1) % COUNT;
        });
        this.wetSteps--;
        this.mesh.instanceMatrix.needsUpdate = true;
    }

    update(deltaTime) {
        for (let i = 0; i < COUNT; i++) {
            this.ages[i] = Math.min(LIFETIME, this.ages[i] + deltaTime);
            this.fade.array[i] = this.strengths[i] * (1 - this.ages[i] / LIFETIME);
        }
        this.fade.needsUpdate = true;
    }

    dispose() {
        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.material.map.dispose();
        this.mesh.material.dispose();
        this.mesh.dispose();
    }
}
